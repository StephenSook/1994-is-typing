// What a person typed waits here when the page breaks while it is drawn. React takes the whole page away then, so it stays in this tab until the page is loaded again.
// One store for each page that holds typed things. All of them are emptied together when somebody else comes.
function store(name: string) {
  const nothing = (): unknown => undefined;
  let last: (() => unknown) | undefined;
  const put = (it: unknown, again: boolean) => {
    const text = JSON.stringify({ it, again });
    sessionStorage.setItem(name, text);
    return sessionStorage.getItem(name) === text;
  };
  const read = () => JSON.parse(sessionStorage.getItem(name)!) as { it: unknown; again: boolean };
  /** It stands on the page again, so there is nothing to keep. */
  const drop = () => { try { sessionStorage.removeItem(name); } catch { /* nothing was kept */ } };
  return {
    drop,
    /** Called each time the page was drawn, with how to get what stands there. So it is without the one thing that the page broke on. */
    drawn(now: () => unknown) { last = now; },
    /** The page broke. False: it is not kept. */
    keep(): boolean {
      try {
        if (last) { const it = last(); return it === undefined || put(it, false); }
        // This page broke before it was drawn once. Perhaps on what was kept, so that gets one more try and not more: else no load would bring a page.
        if (!sessionStorage.getItem(name)) return true;
        const { it, again } = read();
        if (!again) return put(it, true);
      } catch { /* closed, full, or nothing of ours */ }
      drop();
      return false;
    },
    before(): unknown { try { return read().it; } catch { return undefined; } },
    /** Somebody else comes now. Called before their page is drawn, because that one can break too. */
    forget() { last = nothing; drop(); },
  };
}
export const typed = store('1994:typed');
export const told = store('1994:setup');
export function forgetTyped() { typed.forget(); told.forget(); }
