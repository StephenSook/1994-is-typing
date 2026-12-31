import { rowsOf, type PictureName } from './pixels.ts';

const COLOURS: Record<string, string> = {
  '#': 'var(--pic-ink, #12263f)', w: 'var(--pic-paper, #fdfdfa)', g: '#a9adab', b: '#0000aa', r: '#aa0000', y: '#ffe23d', k: 'var(--cat-light, #3a3d42)', p: '#c9807d', d: '#12263f',
};

/** One path for each colour, so a whole icon is only a few shapes. */
function paths(name: PictureName) {
  const out = new Map<string, string>();
  rowsOf(name).forEach((row, y) => {
    for (const run of row.matchAll(/([^.])\1*/g)) out.set(run[1]!, `${out.get(run[1]!) ?? ''}M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`);
  });
  return [...out];
}

export function PixelPicture({ name, size = 2, className }: { name: PictureName; size?: number; className?: string }) {
  const rows = rowsOf(name);
  const width = rows[0]!.length;
  const cat = name.startsWith('cat');
  return (
    <svg className={className} width={width * size} height={rows.length * size} viewBox={`0 0 ${width} ${rows.length}`} shapeRendering="crispEdges" aria-hidden="true">
      {paths(name).map(([letter, d]) => <path key={letter} d={d} fill={cat && letter === '#' ? 'var(--cat, #15171a)' : COLOURS[letter]} />)}
    </svg>
  );
}
