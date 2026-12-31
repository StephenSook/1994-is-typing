// One material for the whole room. It has two sources of colour.
//   1. The still picture itself, thrown onto the shapes from the very eye it was made with.
//      At rest that gives back the picture, point for point, so nobody sees the change to 3D.
//   2. The light baked by art/room.py, for whatever that eye could not see: the wall behind the
//      cat's head, the inside of the drawer.
// Papers on the spike, the cat awake, the fallen note and the dark switch have small pictures of
// their own, made with the same eye.
// All of them are finished colours, so nothing here is lit again.
import { GLSL3, Matrix4, NoBlending, ShaderMaterial, Vector3, Vector4, type Texture, type IUniform } from 'three';
import { PICTURE } from './places.ts';
import { BITS } from './still.ts';

export const MOST_MOVERS = 40;
export const MOST_KEYS = 100;
/** The cat's head and tail move, her body stays. So the first picture knows them apart. */
export const CAT_HEAD = MOST_MOVERS - 2;
export const CAT_TAIL = MOST_MOVERS - 1;
/** Small pictures that lie on the room while the power is cut: the cat awake, the fallen note, the dark switch. */
export const BOXES = 3;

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
  uBits: IUniform<Texture | null>;
  uWho: IUniform<Texture | null>;
  uMoved: IUniform<Float32Array>;
  uShow: IUniform<Float32Array>;
  uNote: IUniform<number>;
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
  uBits: { value: null },
  uWho: { value: null },
  uMoved: { value: new Float32Array(MOST_MOVERS) },
  uShow: { value: new Float32Array(BOXES) },
  uNote: { value: 0 },
  uLamp: { value: 1 },
  uAway: { value: 0 },
});

const vertex = /* glsl */ `
uniform mat4 uRest;
uniform mat4 uBase;
out vec2 vLight;
out vec4 vRest;
out vec4 vNow; // where the first eye would see this point now, after it moved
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
uniform mat4 uHead, uHeadUp;
uniform vec3 uCat; // breath, tail
out vec4 vAwake;
#endif
void main() {
  vec3 p = (uBase * vec4(position, 1.0)).xyz;
  vRest = uRest * vec4(p, 1.0);
  vLight = uv;
#ifdef PAPER
  vPath = vec2(uv1.x, 1.0 - uv1.y); // counted from the slot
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
  vAwake = uRest * vec4(mix(p, (uHeadUp * vec4(p, 1.0)).xyz, w.x), 1.0);
  p = mix(p, (uHead * vec4(p, 1.0)).xyz, w.x);
  p.y += w.y * uCat.x * 0.050;
  p.z += w.y * uCat.x * 0.045;
  p.y += w.z * w.z * uCat.y * 0.12;
  p.x += w.z * w.z * uCat.y * 0.05;
#endif
  vNow = uRest * modelMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uStillOn, uStillOff, uStillGlow, uLightOn, uLightOff, uLightGlow, uWho;
uniform vec4 uPart; // the part of the whole picture that uStillOn and uStillOff hold
uniform float uMoved[${MOST_MOVERS}];
uniform float uLamp, uGlow, uAway, uOwn, uMe, uLook, uNote;
uniform vec3 uTint;
in vec2 vLight;
in vec4 vRest;
in vec4 vNow;
#ifdef PAPER
in vec2 vPath;
uniform sampler2D uPrint;
uniform vec3 uPaper; // how much of the way is covered, how much has come out, how much the printed picture holds
#endif
#ifdef BITS
uniform sampler2D uBits;
uniform vec4 uCells[BITS]; // moves a place in the room to its place on the sheet: by day, by night
uniform vec4 uAt[BITS];    // the part of the room it shows
uniform float uShow[${BOXES}];
uniform float uUnder; // 1 when a newer paper lies on this one
const vec2 SHEET = vec2(${BITS.width}.0, ${BITS.height}.0);
vec3 bit(int n, vec2 t, out float within) {
  vec4 at = uAt[n], cells = uCells[n];
  vec2 p = t * vec2(${PICTURE.width}.0, ${PICTURE.height}.0) + vec2(${PICTURE.x}.0, ${PICTURE.y}.0);
  vec2 e = min(p - at.xy, at.xy + at.zw - p);
  within = clamp(min(e.x, e.y) / 8.0, 0.0, 1.0);
  p = clamp(p, at.xy + 0.5, at.xy + at.zw - 0.5);
  return mix(texture(uBits, (p + cells.zw) / SHEET).rgb, texture(uBits, (p + cells.xy) / SHEET).rgb, uLamp);
}
#endif
#ifdef CAT
in vec4 vAwake;
uniform float uAwake;
#endif
out vec4 colour;

vec4 who(vec2 s) { return texture(uWho, s); }
float depthOf(vec4 w) { return w.g + w.b / 255.0; }

// Did the first picture see this very point? r is the point as that eye saw it.
float seen(vec3 r, vec2 s) {
  vec2 px = vec2(1.0 / ${PICTURE.width}.0, 1.0 / ${PICTURE.height}.0);
  float here = 1.0;
  float d = r.z * 0.5 + 0.5;
  // with the eye and the thing both in place, the picture is right by definition
  bool look = uAway > 0.0 || uLook > 0.0 || uMoved[int(uMe)] > 0.0;
  for (int i = 0; i < 9; i++) {
    float a = float(i) * 0.785398;
    vec4 w = who(s + (i == 8 ? vec2(0.0) : vec2(cos(a), sin(a)) * px * (i % 2 == 0 ? 5.0 : 2.0)));
    int id = int(w.r * 255.0 + 0.5);
    // something else stood here and has gone away
#ifdef CAT
    if (id == int(uMe) || id >= ${CAT_HEAD}) continue; // one paw before another is still fur
#endif
    if (id != int(uMe)) here = min(here, 1.0 - uMoved[id]);
    // only trust points that nothing nearer covered
    if (look && i % 2 == 1 && depthOf(w) < d - 0.0035) here = 0.0;
    if (look && i == 8 && depthOf(w) < d - 0.0020) here = 0.0;
  }
#ifndef CAT
  // fur stands out further than the shape under it, and the note has a shadow
  if (uMoved[${CAT_HEAD}] + uMoved[${CAT_TAIL}] + uMoved[int(uNote)] > 0.0) for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5236;
    int id = int(who(s + vec2(cos(a), sin(a)) * px * (i % 3 == 0 ? 14.0 : i % 3 == 1 ? 11.0 : 8.0)).r * 255.0 + 0.5);
    if (id != int(uMe) && (id >= ${CAT_HEAD} || id == int(uNote))) here = min(here, 1.0 - uMoved[id]);
  }
#endif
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
  // Pictures are always read, never inside an if: a graphics chip picks the size of a picture by
  // looking at the neighbours, and at the edge of an if there are none. That drew grey dashes.
  vec3 first = mix(texture(uStillOff, cut).rgb, texture(uStillOn, cut).rgb, uLamp);
  vec3 firstGlow = texture(uStillGlow, t).rgb;
  vec3 ownGlow = texture(uLightGlow, vLight).rgb;
  float still = inside * (1.0 - uOwn);
  if (still > 0.0) still *= seen(r, s);
  vec3 c = mix(own, first, still);
#ifdef BITS
  float within;
#ifdef CAT
  vec2 up = vAwake.xy / vAwake.w * 0.5 + 0.5;
  vec3 awake = bit(0, vec2(up.x, 1.0 - up.y), within);
  c = mix(c, awake, uAwake * within);
#elif defined(SLIP)
  c = mix(bit(0, t, within), bit(1, t, within), uUnder);
  still = inside;
#else
  vec2 now = vNow.xy / vNow.w * 0.5 + 0.5;
  for (int i = 0; i < BITS; i++) if (uShow[i] > 0.0) {
    vec3 b = bit(i, vec2(now.x, 1.0 - now.y), within);
    c = mix(c, b, uShow[i] * within);
  }
#endif
#endif
  c = 1.0 - (1.0 - c) * (1.0 - mix(ownGlow, firstGlow, still) * uGlow);
  colour = vec4(c * uTint, 1.0);
}`;

export type Kind = 'plain' | 'cat' | 'paper' | 'keys' | 'slip';

const DEFINES: Record<Kind, Record<string, unknown>> = { plain: { BITS: BOXES }, cat: { CAT: '', BITS: 1 }, paper: { PAPER: '' }, keys: { KEYS: MOST_KEYS }, slip: { SLIP: '', BITS: 2 } };

/** A small picture: the part of the room it shows, and where it lies on the sheet by day and by night. */
export interface Small { at: readonly number[]; day: readonly number[]; night: readonly number[] }

export const cells = ({ at, day, night }: Small): Vector4 => new Vector4(day[0]! - at[0]!, day[1]! - at[1]!, night[0]! - at[0]!, night[1]! - at[1]!);

export function bitUniforms(...all: Small[]): Record<string, IUniform> {
  return {
    uAt: { value: all.map(({ at }) => new Vector4(at[0], at[1], at[2], at[3])) },
    uCells: { value: all.map(cells) },
  };
}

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
    defines: { ...DEFINES[kind] },
    uniforms: { ...shared, ...own, ...more },
    blending: NoBlending,
    toneMapped: false,
  });
}

/** Draws who stands where, and how far, as the first eye saw it. Used once, after loading. */
export function whoMaterial(base: Matrix4, me: number, paperLength?: number, cat?: 'skin' | 'face'): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: /* glsl */ `
uniform mat4 uBase;
uniform float uMe;
${paperLength === undefined ? '' : 'in vec2 uv1;'}
${cat === 'skin' ? 'in vec3 _cat;' : ''}
out float vAlong;
flat out float vMe;
void main() {
  vMe = ${cat === 'face' ? `${CAT_HEAD}.0` : cat === 'skin' ? `_cat.x > 0.01 ? ${CAT_HEAD}.0 : _cat.z > 0.05 ? ${CAT_TAIL}.0 : uMe` : 'uMe'};
  vAlong = ${paperLength === undefined ? '0.0' : '1.0 - uv1.y'};
  gl_Position = projectionMatrix * viewMatrix * uBase * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
in float vAlong;
flat in float vMe;
out vec4 who;
void main() {
  if (vAlong > ${(paperLength ?? 1).toFixed(4)}) discard;
  float d = gl_FragCoord.z * 255.0;
  who = vec4(vMe / 255.0, floor(d) / 255.0, fract(d), 1.0);
}`,
    uniforms: { uBase: { value: base }, uMe: { value: me } },
    blending: NoBlending,
    toneMapped: false,
  });
}
