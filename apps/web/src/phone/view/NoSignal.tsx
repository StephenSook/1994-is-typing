/** A line through the bars of a signal. The first screen can need this mark, and no other. */
export function NoSignal({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">
      <path d="M2 15h3.4v4.5H2zM7 11.4h3.4v8.1H7zM12 7.6h3.4v11.9H12zM17 3.8h3.4v15.7H17z" opacity=".45" /><path d="M3 1.4 21 19.4l-1.8 1.8L1.2 3.2z" />
    </svg>
  );
}
