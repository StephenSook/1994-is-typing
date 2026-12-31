import '@fontsource/jersey-20/400.css';
import './banner.css';

/** The name of the place, on the folded paper that every shop printer had in 1994. */
export function Banner({ small }: { small?: boolean }) {
  return (
    <div className="banner" data-small={small || undefined}>
      <h1>1994 Is Typing</h1>
      <p>You fill in the form. That old program types it in.</p>
    </div>
  );
}
