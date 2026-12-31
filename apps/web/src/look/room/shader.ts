// One material for the whole room. It has two sources of colour.
//   1. The still picture itself, thrown onto the shapes from the very eye it was made with.
//      At rest that gives back the picture, point for point, so nobody sees the change to 3D.
//   2. The light baked by art/room.py, for whatever that eye could not see: the wall behind the
//      cat's head, the inside of the drawer, a slip that was not there when the picture was made.
// Both are finished colours, so nothing here is lit again.
import { GLSL3, Matrix4, NoBlending, ShaderMaterial, Vector3, Vector4, type Texture, type IUniform } from 'three';

export const MOST_MOVERS = 40;
export const MOST_KEYS = 100;

export interface SharedUniforms {
  [name: string]: IUniform;
  uRest: IUniform<Matrix4>;
  uStillOn: IUniform<Texture | null>;
  uStillOff: IUniform<Texture | null>;
  uLightOn: IUniform<Texture | null>;
  uLightOff: IUniform<Texture | null>;
  uStillGlow: IUniform<Texture | null>;
  uLightGlow: IUniform<Texture | null>;
  uPart: IUniform<Vector4>;
  uGlow: IUniform<number>;
  uWho: IUniform<Texture | null>;
  uMoved: IUniform<Float32Array>;
  uLamp: IUniform<number>;
  uAway: IUniform<number>;
}

export const sharedUniforms = (): SharedUniforms => ({
  uRest: { value: new Matrix4() },
  uStillOn: { value: null },
  uStillOff: { value: null },
  uLightOn: { value: null },
  uLightOff: { value: null },
  uStillGlow: { value: null },
  uLightGlow: { value: null },
  uPart: { value: new Vector4(0, 0, 1, 1) },
  uGlow: { value: 0 },
  uWho: { value: null },
  uMoved: { value: new Float32Array(MOST_MOVERS) },
  uLamp: { value: 1 },
  uAway: { value: 0 },
});

const vertex = /* glsl */ `
uniform mat4 uRest;
uniform mat4 uBase;
out vec2 vLight;
out vec4 vRest;
#ifdef PAPER
out vec2 vPath;
in vec2 uv1;
#endif
#ifdef KEYS
in float _key;
uniform float uKeys[KEYS];
#endif
#ifdef CAT
#ifndef FACE
in vec3 _cat;
#endif
uniform mat4 uHead;
uniform vec3 uCat; // breath, tail
#endif
void main() {
  vec3 p = (uBase * vec4(position, 1.0)).xyz;
  vRest = uRest * vec4(p, 1.0);
  vLight = uv;
#ifdef PAPER
  vPath = uv1;
#endif
#ifdef KEYS
  p.y -= 0.05 * uKeys[int(_key * 128.0 + 0.5)];
#endif
#ifdef CAT
#ifdef FACE
  vec3 w = vec3(1.0, 0.0, 0.0);
#else
  vec3 w = _cat;
#endif
  p = mix(p, (uHead * vec4(p, 1.0)).xyz, w.x);
  p.y += w.y * uCat.x * 0.050;
  p.z += w.y * uCat.x * 0.045;
  p.y += w.z * w.z * uCat.y * 0.12;
  p.x += w.z * w.z * uCat.y * 0.05;
#endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uStillOn, uStillOff, uStillGlow, uLightOn, uLightOff, uLightGlow, uWho;
uniform vec4 uPart; // the part of the whole picture that uStillOn and uStillOff hold
uniform float uMoved[${MOST_MOVERS}];
uniform float uLamp, uGlow, uAway, uOwn, uMe, uLook;
uniform vec3 uTint;
in vec2 vLight;
in vec4 vRest;
#ifdef PAPER
in vec2 vPath;
uniform sampler2D uPrint;
uniform vec3 uPaper; // how much of the way is covered, how much has come out, how much the printed picture holds
#endif
out vec4 colour;

vec4 who(vec2 s) { return texture(uWho, s); }
float depthOf(vec4 w) { return w.g + w.b / 255.0; }

// Did the first picture see this very point? r is the point as that eye saw it.
float seen(vec3 r, vec2 s) {
  vec2 px = vec2(1.0 / 2240.0, 1.0 / 1260.0);
  float here = 1.0;
  float d = r.z * 0.5 + 0.5;
  // with the eye and the thing both in place, the picture is right by definition
  bool look = uAway > 0.0 || uLook > 0.0 || uMoved[int(uMe)] > 0.0;
  for (int i = 0; i < 9; i++) {
    float a = float(i) * 0.785398;
    vec4 w = who(s + (i == 8 ? vec2(0.0) : vec2(cos(a), sin(a)) * px * (i % 2 == 0 ? 5.0 : 2.0)));
    int id = int(w.r * 255.0 + 0.5);
    // something else stood here and has gone away
    if (id != int(uMe)) here = min(here, 1.0 - uMoved[id]);
    // only trust points that nothing nearer covered
    if (look && i % 2 == 1 && depthOf(w) < d - 0.0035) here = 0.0;
    if (look && i == 8 && depthOf(w) < d - 0.0020) here = 0.0;
  }
  return here;
}

void main() {
  vec3 r = vRest.xyz / vRest.w;
  vec2 s = r.xy * 0.5 + 0.5;
  vec3 own = mix(texture(uLightOff, vLight).rgb, texture(uLightOn, vLight).rgb, uLamp);
#ifdef PAPER
  if (vPath.y > uPaper.x) discard;
  vec2 q = vec2(vPath.x, (uPaper.y - vPath.y) / uPaper.z);
  own *= texture(uPrint, q).rgb;
#endif
  vec2 t = vec2(s.x, 1.0 - s.y); // pictures start at the top
  vec2 cut = (t - uPart.xy) / uPart.zw;
  float inside = step(0.0, cut.x) * step(cut.x, 1.0) * step(0.0, cut.y) * step(cut.y, 1.0);
  float still = inside * (1.0 - uOwn);
  if (still > 0.0) still *= seen(r, s);
  vec3 c = own;
  if (still > 0.0) c = mix(own, mix(texture(uStillOff, cut).rgb, texture(uStillOn, cut).rgb, uLamp), still);
  if (uGlow > 0.0) {
    vec3 g = texture(uLightGlow, vLight).rgb;
    if (still > 0.0) g = mix(g, texture(uStillGlow, t).rgb, still);
    c = 1.0 - (1.0 - c) * (1.0 - g * uGlow);
  }
  colour = vec4(c * uTint, 1.0);
}`;

export type Kind = 'plain' | 'cat' | 'paper' | 'keys';

export interface OwnUniforms {
  [name: string]: IUniform;
  uBase: IUniform<Matrix4>;
  uOwn: IUniform<number>;
  uMe: IUniform<number>;
  uTint: IUniform<Vector3>;
  uLook: IUniform<number>;
}

export function roomMaterial(shared: SharedUniforms, kind: Kind, base: Matrix4, me: number, more: Record<string, IUniform> = {}): ShaderMaterial {
  const own: OwnUniforms = {
    uBase: { value: base },
    uOwn: { value: 0 },
    uMe: { value: me },
    uTint: { value: new Vector3(1, 1, 1) },
    uLook: { value: 0 },
  };
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertex,
    fragmentShader: fragment,
    defines: kind === 'cat' ? { CAT: '' } : kind === 'paper' ? { PAPER: '' } : kind === 'keys' ? { KEYS: MOST_KEYS } : {},
    uniforms: { ...shared, ...own, ...more },
    blending: NoBlending,
    toneMapped: false,
  });
}

/** Draws who stands where, and how far, as the first eye saw it. Used once, after loading. */
export function whoMaterial(base: Matrix4, me: number, paperLength?: number): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: /* glsl */ `
uniform mat4 uBase;
${paperLength === undefined ? '' : 'in vec2 uv1;'}
out float vAlong;
void main() {
  vAlong = ${paperLength === undefined ? '0.0' : 'uv1.y'};
  gl_Position = projectionMatrix * viewMatrix * uBase * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform float uMe;
in float vAlong;
out vec4 who;
void main() {
  if (vAlong > ${(paperLength ?? 1).toFixed(4)}) discard;
  float d = gl_FragCoord.z * 255.0;
  who = vec4(uMe / 255.0, floor(d) / 255.0, fract(d), 1.0);
}`,
    uniforms: { uBase: { value: base }, uMe: { value: me } },
    blending: NoBlending,
    toneMapped: false,
  });
}
