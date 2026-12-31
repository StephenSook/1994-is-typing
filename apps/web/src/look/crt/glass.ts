// The glass of the tube: a few light passes over the painted letters, only when something changed.
// The letters are read dot by dot (texelFetch), so no pass can blur them while the glass is flat.
import type { Painted, Painter } from './paint.ts';
import type { Tube } from './tube.ts';

const CORNERS = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;

/** Small copy of the picture: the light that spreads around bright letters. */
const SHRINK = `#version 300 es
precision highp float;
uniform sampler2D pic; uniform vec2 step1; uniform int taps;
out vec4 color;
void main() {
  vec3 sum = vec3(0.);
  vec2 from = (gl_FragCoord.xy - .5) * step1;
  for (int y = 0; y < taps; y++) for (int x = 0; x < taps; x++)
    sum += texture(pic, (from + (vec2(x, y) + .5) * step1 / float(taps)) / vec2(textureSize(pic, 0))).rgb;
  color = vec4(sum / float(taps * taps), 1.);
}`;

const BLUR = `#version 300 es
precision highp float;
uniform sampler2D pic; uniform vec2 way;
out vec4 color;
void main() {
  vec2 at = gl_FragCoord.xy, size = vec2(textureSize(pic, 0));
  vec3 sum = texture(pic, at / size).rgb; float all = 1.;
  for (int i = 1; i <= 7; i++) {
    float w = exp(-float(i * i) / 14.);
    sum += (texture(pic, (at + way * float(i)) / size).rgb + texture(pic, (at - way * float(i)) / size).rgb) * w;
    all += 2. * w;
  }
  color = vec4(sum / all, 1.);
}`;

const TUBE = `#version 300 es
precision highp float;
uniform sampler2D pic, haze;
uniform vec2 size;    // the picture, in display pixels
uniform float edge;   // dark border around it
uniform float px;     // display pixels in one screen unit
uniform float line;   // display pixels in one scan line
uniform float bend;   // 0 = flat glass
uniform vec4 tube;    // open, wide, beam, blur
uniform vec2 dim;     // brightness and colour left in an old picture
out vec4 color;

vec3 letters(vec2 t) {
  if (bend == 0.) return texelFetch(pic, ivec2(t), 0).rgb;
  // between two dots only the last pixel is mixed, so bent letters keep hard sides
  vec2 near = floor(t - .5) + .5, part = clamp((t - near - .5) * 1.3 + .5, 0., 1.);
  return texture(pic, (near + part) / size).rgb;
}

float shine(vec2 u) {
  // a window with blinds, far away and out of focus, in the upper corner of the glass
  vec2 v = vec2(u.x - .52, u.y + .60);
  v = vec2(v.x + v.y * .28, v.y - v.x * .16);
  float pane = smoothstep(.46, .20, abs(v.x)) * smoothstep(.40, .16, abs(v.y));
  float slats = .62 + .38 * sin(v.y * 34.);
  float sky = exp(-dot(u - vec2(-.75, -1.15), u - vec2(-.75, -1.15)) * 1.1);
  return pane * slats * .8 + sky * .55;
}

void main() {
  vec2 full = size + 2. * edge;
  vec2 p = vec2(gl_FragCoord.x, full.y - gl_FragCoord.y);
  vec2 u = p / full * 2. - 1.;
  vec2 q = bend == 0. ? p : (u * (1. + bend * u.yx * u.yx) * .5 + .5) * full;
  vec2 mid = full * .5, off = q - mid;

  vec2 t = mid + off / vec2(max(tube.y, .001), max(tube.x, .001)) - edge;
  vec2 rim = min(t, size - t);
  // a bent side runs between the display pixels, so its last pixel is mixed
  float inside = bend == 0. ? step(0., min(rim.x, rim.y)) * step(.001, min(rim.x, rim.y)) : clamp(min(rim.x, rim.y) + .5, 0., 1.);
  float hot = 1. - tube.x;
  vec3 c = vec3(0.);
  vec3 near = texture(haze, clamp(t / size, 0., 1.)).rgb;
  if (inside > 0.) {
    c = letters(clamp(t, vec2(.5), size - .5));
    c = mix(c, near * 1.15, tube.w * .85);
    c = mix(c, vec3(.90, .96, 1.), hot * hot * hot) * inside;
  }
  if (tube.x == 1.) {
    // outside the picture the light falls off, so the border is not a hard black frame
    vec2 out2 = max(max(-t, t - size), 0.);
    c += near * .15 * (1. - c) * exp(-length(out2) / (7. * px)) * (.4 + .6 * tube.z);
  } else {
    // the bright line, and the light around it
    vec2 d = max(abs(off) - vec2(tube.y, tube.x) * size * .5, 0.);
    float lit = max(smoothstep(.7, 1., hot), step(.001, length(d)));
    c += vec3(.50, .70, 1.) * hot * lit * (.9 * exp(-length(d) / (2.2 * px)) + .28 * exp(-length(d) / (16. * px)));
  }

  // scan lines sit on whole display pixels, so they cannot make ripples. Bright letters fill them, as on a real tube.
  float at = mod(floor(gl_FragCoord.y), line);
  float gap = line < 3.5 ? step(line - 1.5, at) : .5 - .5 * cos(6.28318 * (at + .5) / line);
  float light = max(c.r, max(c.g, c.b));
  c *= 1. - gap * mix(.16, .07, light);

  c *= tube.z;
  c = mix(vec3(dot(c, vec3(.30, .59, .11))), c, dim.y) * dim.x;
  c *= 1. - .10 * smoothstep(.5, 2., dot(u, u)) * (bend == 0. ? .6 : 1.6);

  // the glass itself: never quite black, and a faint window in it that stays off the letters
  float words = smoothstep(-6. * px, 14. * px, min(min(p.x - edge, full.x - edge - p.x), min(p.y - edge, full.y - edge - p.y)));
  float dark = 1. - min(1., tube.z * tube.x);
  float glare = shine(u) * mix(.10, .018 + .10 * dark, words);
  c += mix(vec3(.0105, .012, .013), vec3(.066, .074, .070) * (1. - .28 * dot(u, u)), dark * dark) + vec3(.80, .92, 1.) * glare;
  // half a step of grain, always the same, so that dark light has no bands
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255. * step(.001, dot(c, c)) * (1. - step(.12, dot(c, c)));

  float a = 1.;
  if (bend > 0.) {
    float r = 16. * px;
    vec2 k = abs(p - mid) - (mid - r);
    float d = length(max(k, 0.)) + min(max(k.x, k.y), 0.) - r;
    a = clamp(.5 - d, 0., 1.);
    c *= 1. - .75 * smoothstep(-9. * px, 0., d);
  }
  color = vec4(min(c, 1.) * a, a);
}`;

export interface Light { px: number; edge: number; line: number; bend: number; tube: Tube; dim: number }

export class Glass {
  private readonly gl: WebGL2RenderingContext;
  private readonly shrink: Program;
  private readonly blur: Program;
  private readonly tube: Program;
  private pic: WebGLTexture | null = null;
  private small: { tex: WebGLTexture; into: WebGLFramebuffer }[] = [];
  private size = { w: 0, h: 0, sw: 0, sh: 0 };
  private stale = true;

  /** null when this browser cannot do it. The flat picture is then the whole picture. */
  static on(canvas: HTMLCanvasElement): Glass | null {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      return new Glass(gl);
    } catch (e) {
      console.warn('The glass of the old screen is off:', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.shrink = new Program(gl, SHRINK);
    this.blur = new Program(gl, BLUR);
    this.tube = new Program(gl, TUBE);
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }

  resize(p: Painter): void {
    const { gl } = this;
    gl.deleteTexture(this.pic);
    for (const s of this.small) { gl.deleteTexture(s.tex); gl.deleteFramebuffer(s.into); }
    this.pic = this.texture(p.width, p.height);
    this.size = { w: p.width, h: p.height, sw: p.cols * 4, sh: p.rows * 8 };
    this.small = [0, 1].map(() => {
      const tex = this.texture(this.size.sw, this.size.sh);
      const into = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, into);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, into };
    });
    this.load(p, { top: 0, bottom: p.height, cells: 0 });
  }

  /** Takes over the painted rows that changed. */
  load(p: Painter, rows: Painted): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pic);
    const from = rows.top * p.width * 4, bytes = new Uint8Array(p.bytes.buffer, from, (rows.bottom - rows.top) * p.width * 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, rows.top, p.width, rows.bottom - rows.top, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this.stale = true;
  }

  draw(l: Light): void {
    const { gl, size } = this;
    if (gl.isContextLost()) return;
    if (this.stale) {
      this.stale = false;
      this.pass(this.shrink, this.pic, 0, (p) => {
        gl.uniform2f(p.at('step1'), size.w / size.sw, size.h / size.sh);
        gl.uniform1i(p.at('taps'), Math.max(1, Math.ceil(size.w / size.sw / 2)));
      });
      this.pass(this.blur, this.small[0]!.tex, 1, (p) => gl.uniform2f(p.at('way'), 1, 0));
      this.pass(this.blur, this.small[1]!.tex, 0, (p) => gl.uniform2f(p.at('way'), 0, 1));
    }
    const { canvas } = gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const p = this.tube;
    gl.useProgram(p.id);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pic);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.small[0]!.tex);
    gl.uniform1i(p.at('pic'), 0);
    gl.uniform1i(p.at('haze'), 1);
    gl.uniform2f(p.at('size'), size.w, size.h);
    gl.uniform1f(p.at('edge'), l.edge);
    gl.uniform1f(p.at('px'), l.px);
    gl.uniform1f(p.at('line'), l.line);
    gl.uniform1f(p.at('bend'), l.bend);
    gl.uniform4f(p.at('tube'), l.tube.open, l.tube.wide, l.tube.beam, l.tube.blur);
    gl.uniform2f(p.at('dim'), l.dim, l.dim === 1 ? 1 : 0.35 + 0.5 * l.dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Waits until the card is done. Only for measuring. */
  finish(): void {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  end(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private pass(p: Program, from: WebGLTexture | null, into: number, set: (p: Program) => void): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small[into]!.into);
    gl.viewport(0, 0, this.size.sw, this.size.sh);
    gl.useProgram(p.id);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    gl.uniform1i(p.at('pic'), 0);
    set(p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private texture(w: number, h: number): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR);
    return tex;
  }
}

class Program {
  readonly id: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(private readonly gl: WebGL2RenderingContext, colour: string) {
    const id = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, CORNERS], [gl.FRAGMENT_SHADER, colour]] as const) {
      const s = gl.createShader(kind);
      if (!s) throw new Error('no shader');
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(id, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error((gl.getAttachedShaders(id) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(id) || 'no program');
    this.id = id;
  }

  at(name: string): WebGLUniformLocation | null {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.id, name));
    return this.places.get(name) ?? null;
  }
}
