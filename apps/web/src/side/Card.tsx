import type { ReactNode } from 'react';
import { PixelPicture } from '../look/desktop/PixelPicture.tsx';
import { brand } from '../words/brand.ts';
import type { Said } from '../words/use';

/** The one window of a small page: a wrong address, or an invitation. */
export function Card({ words, title, children, action }: { words: Said; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <main className="side">
      <PixelPicture name="cat" size={3} className="side-cat" />
      <section className="side-win">
        <p className="side-bar"><span dir="ltr">{brand}</span></p>
        <div className="side-body" role="status">
          {title && <h1>{title}</h1>}
          {children}
          {words.draftLabel && <p className="side-draft">{words.draftLabel}</p>}
        </div>
        {action && <div className="side-acts">{action}</div>}
      </section>
    </main>
  );
}

export const HomeLink = ({ children, quiet }: { children: string; quiet?: boolean }) => <a className={quiet ? 'side-quiet' : 'side-main'} href={import.meta.env?.BASE_URL ?? '/'}>{children}</a>;
