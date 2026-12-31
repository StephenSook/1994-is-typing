// Small marks for the phone, drawn here.
export function Tick({ label, size = 22 }: { label?: string; size?: number }) {
  return (
    <svg className="tick" width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M4 11.8 8.9 16.6 18 6" pathLength="1" />
    </svg>
  );
}
export function Cross({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M5.5 5.5 16.5 16.5M16.5 5.5 5.5 16.5" /></svg>
  );
}
export function NoSignal({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">
      <path d="M2 15h3.4v4.5H2zM7 11.4h3.4v8.1H7zM12 7.6h3.4v11.9H12zM17 3.8h3.4v15.7H17z" opacity=".45" /><path d="M3 1.4 21 19.4l-1.8 1.8L1.2 3.2z" />
    </svg>
  );
}
/** Paper slips on a pile, one for each entry ahead, and the person's own on top. */
export function Slips({ ahead }: { ahead: number }) {
  const under = Math.min(ahead, 5);
  const height = 14 + under * 7;
  return (
    <svg className="slips" width="56" height={height} viewBox={`0 0 56 ${height}`} aria-hidden="true">
      {Array.from({ length: under }, (_, i) => <rect key={i} x={i % 2 ? 1 : 5} y={height - 8 - i * 7} width="50" height="7" className="slip" />)}
      <rect x="2" y={height - 13 - under * 7} width="50" height="12" className="slip-mine" />
    </svg>
  );
}
