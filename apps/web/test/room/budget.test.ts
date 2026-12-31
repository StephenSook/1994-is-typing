import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KEY_COUNT } from '../../src/look/room/keys.ts';

const room = join(import.meta.dirname, '../../public/room');
const size = (name: string) => statSync(join(room, name)).size;

interface Glb { accessors: { count: number }[]; meshes: { name: string; primitives: { indices: number; attributes: Record<string, number> }[] }[]; images: { mimeType: string }[]; textures: unknown[]; extensionsUsed: string[] }
const file = readFileSync(join(room, 'room.glb'));
const glb = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as Glb;

describe('room.glb', () => {
  it('is a real packed model', () => {
    expect(file.toString('latin1', 0, 4)).toBe('glTF');
    expect(glb.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(glb.images.map((i) => i.mimeType)).toEqual(['image/webp', 'image/webp', 'image/webp']);
    expect(glb.textures.length).toBe(3);       // day, night and the old screen's light. The packer drops one that nothing names
  });

  it('has fewer than 80,000 triangles in 60 pieces or less', () => {
    const triangles = glb.meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + glb.accessors[p.indices]!.count / 3, 0);
    expect(triangles).toBeGreaterThan(5000);
    expect(triangles).toBeLessThan(80_000);
    expect(glb.meshes.flatMap((m) => m.primitives).length).toBeLessThanOrEqual(60);
  });

  it('is smaller than 1.2 MB with its textures', () => { expect(file.length).toBeLessThan(1_200_000); });

  it('has every part that moves, and the number of each key', () => {
    const names = glb.meshes.map((m) => m.name);
    for (const part of ['static', 'cat', 'cat_eyes', 'cat_lids', 'cat_lines', 'chain', 'rocker', 'drawer', 'bell_pin', 'note', 'spike', 'paper', 'keys', ...Array.from({ length: 8 }, (_, i) => `slip_${i}`)]) expect(names).toContain(part);
    expect(glb.meshes.find((m) => m.name === 'keys')!.primitives[0]!.attributes).toHaveProperty('_KEY');
    expect(KEY_COUNT).toBeGreaterThan(70);
    expect(KEY_COUNT).toBeLessThan(100);      // the shader has room for this many
  });
});

describe('the pictures', () => {
  it('come in three widths and one for phones, by day and by night, in two kinds', () => {
    const want = ['day', 'night'].flatMap((l) => ['2240', '3360', '4480', 'phone'].flatMap((w) => ['avif', 'webp'].map((k) => `room-${l}-${w}.${k}`)));
    expect(readdirSync(room)).toEqual(expect.arrayContaining([...want, 'room-glow.avif', 'room-glow.webp', 'room-bits.webp', 'places.json']));
  });

  it('are light: the first one under 180 KB, the one for phones under 60 KB', () => {
    for (const light of ['day', 'night']) {
      expect(size(`room-${light}-2240.avif`)).toBeLessThan(180_000);
      expect(size(`room-${light}-phone.avif`)).toBeLessThan(60_000);
    }
    expect(size('room-glow.avif')).toBeLessThan(40_000);
    expect(size('room-bits.webp')).toBeLessThan(120_000);
  });
});
