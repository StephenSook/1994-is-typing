// The room in 3D. This file and three.js are loaded only after the page is quiet, and only on
// windows with room for both screens. It draws when it is told to, never by itself.
import {
  BufferGeometry, Color, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, PerspectiveCamera, Quaternion,
  Scene as Three, Texture, Vector3, WebGLRenderTarget, WebGLRenderer, type ShaderMaterial, type Vector4,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { lens, viewAt, type View } from './camera.ts';
import type { Dials, Stage } from './moves.ts';
import { LINES, REST, drawReceipt } from './paper.ts';
import { PICTURE, PLACES, type Box, type Frame } from './places.ts';
import { CAT_HEAD, CAT_TAIL, MOST_KEYS, bitUniforms, cells, roomMaterial, sharedUniforms, whoMaterial, type Small } from './shader.ts';
import { BITS, spikeBit, type Pictures } from './still.ts';

export interface SceneStage extends Stage {
  resize(frame: Frame, dots: number): void;
  receipt(lines: readonly string[]): void;
  pictures(p: Pictures): void;
  /** Which part of the still picture it holds. */
  part(): Box | null;
  stats(): { triangles: number; calls: number; pictures: number };
  /** Draws one picture and gives the milliseconds until the graphics have really finished it. Infinity after `most`. */
  cost(d: Dials, most: number): Promise<number>;
  dispose(): void;
}

const T = PLACES.things;
/** From the directions of art/view.py to those of three.js. */
const at = (x: number, y: number, z: number) => new Vector3(x, z, -y);
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const HEAD = at(T.catHead[0]!, T.catHead[1]!, T.catHead[2]!);
const NECK = HEAD.clone().add(at(0.3, 0.12, -0.2).multiplyScalar(T.catSize));
const CHAIN = at(T.chainTop[0]!, T.chainTop[1]!, T.chainTop[2]!);
/** Things that move as one. Their own parts never hide each other's picture. */
const GROUP: Record<string, string> = { cat_lines: 'cat', cat_lids: 'cat', cat_eyes: 'cat' };
/** Not on the still picture, so they are drawn with their own light only. */
const hiddenAtFirst = (name: string) => name === 'cat_eyes' || name.startsWith('slip_');

interface Part { mesh: Mesh; paint: ShaderMaterial; who: ShaderMaterial; group: number; middle: Vector3 }

function picture(image: TexImageSource, smooth = true): Texture {
  const t = new Texture(image as HTMLImageElement);
  t.flipY = false;
  t.generateMipmaps = smooth;
  t.minFilter = smooth ? LinearMipmapLinearFilter : LinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Turns around a point. */
function around(point: Vector3, axis: Vector3, angle: number, into: Matrix4): Matrix4 {
  const q = new Quaternion().setFromAxisAngle(axis, angle);
  const p = point.clone().sub(point.clone().applyQuaternion(q));
  return into.compose(p, q, new Vector3(1, 1, 1));
}

/** The cat's head, from asleep (0) to awake (1). wake() in art/room.py makes the same turn. */
function lift(up: number, into: Matrix4): Matrix4 {
  const turn = new Matrix4();
  return around(NECK, Z, -0.20 * up, into).premultiply(around(NECK, Y, 0.34 * up, turn)).premultiply(around(NECK, X, -0.10 * up, turn)).premultiply(turn.makeTranslation(-0.02 * up, 0.15 * up, 0.04 * up));
}

/** The spike with n papers on it. A paper wears the picture of the whole pile, so it has the shadow of the one above. */
const pile = (n: number): Small => ({ at: BITS.spike.at, day: spikeBit(n, 0).sheet, night: spikeBit(n, 1).sheet });
const CAT_AWAKE = { at: BITS.cat.at, day: BITS.catDay.sheet, night: BITS.cat.sheet };
const NOTE_DOWN = { at: BITS.note.at, day: BITS.note.sheet, night: BITS.note.sheet };
const SWITCH_OFF = { at: BITS.rocker.at, day: BITS.rocker.sheet, night: BITS.rocker.sheet };

function aim(camera: PerspectiveCamera, v: View, near: number, far: number): void {
  const e = lens(v);
  camera.position.copy(at(...(v.eye as [number, number, number])));
  camera.updateMatrixWorld(true);
  camera.projectionMatrix.makePerspective(e.left * near, e.right * near, e.top * near, e.bottom * near, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export async function openScene(canvas: HTMLCanvasElement, file: string, pictures: Pictures, evenIfSlow = false): Promise<SceneStage> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !evenIfSlow });
  renderer.info.autoReset = false;
  renderer.setClearColor(new Color(0x000000), 1);
  try {
    return await build(renderer, file, pictures);
  } catch (e) {
    renderer.dispose();
    throw e;
  }
}

async function build(renderer: WebGLRenderer, file: string, pictures: Pictures): Promise<SceneStage> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(file);
  const light = await Promise.all([0, 1, 2].map((i) => gltf.parser.getDependency('texture', i) as Promise<Texture>));
  const shared = sharedUniforms();
  for (const t of light) {
    t.colorSpace = '';
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  shared.uLightOn.value = light[0]!;
  shared.uLightOff.value = light[1]!;
  shared.uLightGlow.value = light[2]!;
  let part: Box | null = null;
  const hold = (p: Pictures) => {
    for (const [slot, image] of [[shared.uStillOn, p.day], [shared.uStillOff, p.night], [shared.uStillGlow, p.glow]] as const) {
      slot.value?.dispose();
      slot.value = picture(image);
    }
    shared.uBits.value?.dispose();
    shared.uBits.value = picture(p.bits, false);
    part = p.part;
    shared.uPart.value.set(part.x, part.y, part.width, part.height);
  };
  hold(pictures);

  const world = new Three();
  const parts = new Map<string, Part>();
  const groups: string[] = ['', 'static'];
  const print = { value: null as Texture | null };
  const paper = new Vector3(REST, REST, 1);
  const head = new Matrix4();
  const headUp = lift(1, new Matrix4());
  const awake = { value: 0 };
  const cat = new Vector3();
  const keys = new Float32Array(MOST_KEYS);
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const name = o.name || o.parent?.name || '';
    const g = GROUP[name] ?? name;
    if (!groups.includes(g)) groups.push(g);
    const group = groups.indexOf(g);
    const base = o.matrixWorld.clone();
    const geometry = o.geometry as BufferGeometry;
    const kind = name === 'paper' ? 'paper' : name === 'keys' ? 'keys' : name.startsWith('slip_') ? 'slip' : g === 'cat' ? 'cat' : 'plain';
    const paint = roomMaterial(shared, kind, base, group, {
      ...(kind === 'paper' ? { uPrint: print, uPaper: { value: paper } } : {}),
      ...(kind === 'keys' ? { uKeys: { value: keys } } : {}),
      ...(kind === 'cat' ? { uHead: { value: head }, uHeadUp: { value: headUp }, uCat: { value: cat }, uAwake: awake, ...bitUniforms(CAT_AWAKE) } : {}),
      ...(kind === 'plain' ? bitUniforms(CAT_AWAKE, NOTE_DOWN, SWITCH_OFF) : {}),
      ...(kind === 'slip' ? { ...bitUniforms(pile(1), pile(1)), uUnder: { value: 0 } } : {}),
    });
    const face = kind === 'cat' && !geometry.getAttribute('_cat');
    if (face) paint.defines.FACE = '';      // the face goes with the head, all of it
    if (hiddenAtFirst(name)) paint.uniforms.uOwn!.value = 1;
    const mesh = new Mesh(geometry, paint);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    geometry.computeBoundingBox();
    const middle = geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(base);
    parts.set(name, { mesh, paint, group, middle, who: whoMaterial(base, group, kind === 'paper' ? REST : undefined, face ? 'face' : kind === 'cat' ? 'skin' : undefined) });
    world.add(mesh);
  });
  const find = (name: string): Part => {
    const p = parts.get(name);
    if (!p) throw new Error(`room.glb has no part called ${name}`);
    return p;
  };

  shared.uNote.value = find('note').group;

  // Who stands where on the still picture. Drawn once from the first eye.
  const whole: Frame = { scale: 1, left: PICTURE.x, top: PICTURE.y, width: PICTURE.width, height: PICTURE.height };
  const first = new PerspectiveCamera();
  aim(first, viewAt(whole, 0), 5, 40);
  shared.uRest.value.multiplyMatrices(first.projectionMatrix, first.matrixWorldInverse);
  const who = new WebGLRenderTarget(PICTURE.width, PICTURE.height, { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
  for (const [name, p] of parts) {
    p.mesh.material = p.who;
    p.mesh.visible = !hiddenAtFirst(name);
  }
  // The browser may build the shaders beside the page. Without this it would stand still until they are there.
  await renderer.compileAsync(world, first);
  renderer.setRenderTarget(who);
  renderer.setClearColor(new Color(0x000000), 0);
  renderer.clear();
  renderer.render(world, first);
  renderer.setRenderTarget(null);
  renderer.setClearColor(new Color(0x000000), 1);
  shared.uWho.value = who.texture;
  for (const p of parts.values()) {
    p.mesh.material = p.paint;
    p.who.dispose();
  }

  const camera = new PerspectiveCamera();
  let frame = whole;
  let drawn = 0;
  const slips = [...parts.keys()].filter((n) => n.startsWith('slip_')).sort().map(find);
  const disks = [...parts.keys()].filter((n) => n.startsWith('disk_')).sort().map(find);
  const spin = new Matrix4();
  /** The foot of the spike, under the middle of its first paper. The pile leans over from here. */
  const foot = slips[0]!.middle.clone();
  const lean = new Matrix4();
  const piles = slips.map((_, i) => cells(pile(i + 1)));

  /** Marks a thing as away from its place, from 0 to 1. The change-over is soft, so nothing pops. */
  const moved = (p: Part | number, much: number) => { shared.uMoved.value[typeof p === 'number' ? p : p.group] = Math.min(1, Math.abs(much) * 12); };

  function pose(d: Dials): void {
    shared.uLamp.value = d.lamp;
    shared.uAway.value = d.view > 0 ? 1 : 0;
    shared.uGlow.value = d.light;
    let down = 0;
    for (let i = 0; i < keys.length; i++) down = Math.max(down, (keys[i] = d.keys[i] ?? 0));
    find('keys').paint.uniforms.uLook!.value = down;

    // The small pictures of the cut hold only for the first eye, so they go when the eye moves.
    const home = 1 - Math.min(1, d.view * 5);
    const dark = (1 - d.lamp) * home;
    const show = shared.uShow.value;
    show[1] = Math.max(0, d.note * 6 - 5) * dark;
    show[2] = (1 - d.rocker) * dark;

    const rocker = find('rocker');
    const own = (1 - d.rocker) * (1 - show[2]);      // how much of the dark comes from here, and not from its picture
    (rocker.paint.uniforms.uTint!.value as Vector3).set(1 - 0.74 * own, 1 - 0.9 * own, 1 - 0.88 * own);
    around(rocker.middle, X, (1 - d.rocker) * -0.14, rocker.mesh.matrix);

    const drawer = find('drawer');
    drawer.mesh.matrix.makeTranslation(0, 0, T.drawerOut * d.drawer);
    moved(drawer, d.drawer);

    const chain = find('chain');
    around(CHAIN, Z, d.swing * 0.16, chain.mesh.matrix).premultiply(spin.makeTranslation(0, -0.07 * d.pull, 0));
    moved(chain, Math.max(Math.abs(d.swing), d.pull));

    find('bell_pin').mesh.matrix.makeTranslation(0, -0.045 * d.bell, 0);
    moved(find('bell_pin'), d.bell);

    // the glue gives up: the note slides down the case and comes to rest behind the keys
    const note = find('note');
    around(note.middle, Z, -0.24 * d.note, note.mesh.matrix).premultiply(spin.makeTranslation(0.05 * d.note, -0.25 * d.note, 0.05 * d.note));
    moved(note, d.note);

    disks.forEach((p, i) => {
      p.mesh.matrix.makeTranslation(0, 0.12 * (d.disks[i] ?? 0), 0);
      moved(p, d.disks[i] ?? 0);
    });

    const top = d.papers.reduce((n, down, i) => (down > 0 ? i : n), 0);
    const landed = Math.min(1, Math.max(0, (d.papers[top] ?? 0) * 2.5 - 1.5));
    around(foot, Z, 0.09 * d.lean, lean);
    slips.forEach((p, i) => {
      const down = d.papers[i] ?? 0;
      const [before, after] = p.paint.uniforms.uCells!.value as [Vector4, Vector4];
      before.copy(piles[Math.max(i, top - 1)]!);
      after.copy(piles[Math.max(i, top)]!);
      p.paint.uniforms.uUnder!.value = landed;
      p.mesh.visible = down > 0;
      p.mesh.matrix.makeTranslation(0.12 * (1 - down), 1.5 * (1 - down), 0).premultiply(lean);
    });

    // paper: a blank piece hangs out at rest, and each line pushes it further
    const out = REST + d.printed * LINES.step;
    paper.set(Math.min(1, out), out, LINES.held);
    find('paper').paint.uniforms.uOwn!.value = d.printed > 0 ? 1 : 0;
    moved(find('paper'), d.printed);

    const up = d.head;
    lift(up, head);
    awake.value = Math.min(1, Math.max(0, (up - 0.15) / 0.5));
    show[0] = Math.max(0, up * 4 - 3) * home;
    cat.set(d.breath, d.tail, 0);
    find('cat_eyes').mesh.visible = d.eyes > 0.5;
    find('cat_lids').mesh.visible = d.eyes <= 0.5;
    moved(CAT_HEAD, up);
    moved(CAT_TAIL, d.tail);
  }

  const stage: SceneStage = {
    draw(d) {
      pose(d);
      for (const p of parts.values()) p.mesh.matrixWorldNeedsUpdate = true;
      aim(camera, viewAt(frame, d.view), 0.4, 40);
      renderer.info.reset();
      renderer.render(world, camera);
      drawn += 1;
    },
    cost(d, most) {
      const start = performance.now();
      stage.draw(d);
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const end = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      return new Promise((done) => {
        const look = () => {
          const took = performance.now() - start;
          const ready = !end || gl.getSyncParameter(end, gl.SYNC_STATUS) === gl.SIGNALED;
          if (!ready && took < most) return void setTimeout(look, 4);
          gl.deleteSync(end);
          done(ready ? took : Infinity);
        };
        look();
      });
    },
    resize(f, dots) {
      frame = f;
      renderer.setPixelRatio(dots);
      renderer.setSize(f.width, f.height, false);
    },
    receipt(lines) {
      const old = print.value;
      print.value = picture(drawReceipt(lines));
      old?.dispose();
    },
    pictures: hold,
    part: () => part,
    stats: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, pictures: drawn }),
    dispose() {
      for (const p of parts.values()) {
        p.mesh.geometry.dispose();
        p.paint.dispose();
      }
      for (const t of [...light, shared.uStillOn.value, shared.uStillOff.value, shared.uStillGlow.value, shared.uBits.value, print.value]) t?.dispose();
      who.dispose();
      renderer.dispose();
    },
  };
  return stage;
}
