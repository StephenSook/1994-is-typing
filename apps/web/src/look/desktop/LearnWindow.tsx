import type { Form } from '@1994/contract';
import { useState } from 'react';
import { OldScreen } from '../../desk/OldScreen';
import type { OldPicture } from '../../desk/types';

/** What was learned about this program: each box of its screen, and the word the phone uses for it. */
export function LearnWindow({ form, screen, program }: { form: Form; screen?: OldPicture; program: string }) {
  const [on, setOn] = useState<string>();
  const cell = 4;
  return (
    <div className="learn">
      <div className="learn-map">
        <OldScreen picture={screen} zoom={0.5}>{screen ? undefined : <p className="win-empty">This program has not been read yet.</p>}</OldScreen>
        {screen && form.fields.map((f) => <i key={f.key} data-on={on === f.key || undefined} style={{ left: f.box.at[1] * cell, top: f.box.at[0] * cell * 2, width: f.box.at[2] * cell, height: cell * 2 }} />)}
      </div>
      <div>
        <p>{program} calls it this. Your phone calls it that.</p>
        <ul className="learn-words">
          {form.fields.map((f) => (
            <li key={f.key}>
              <button type="button" aria-pressed={on === f.key} onClick={() => setOn(on === f.key ? undefined : f.key)} onPointerEnter={() => setOn(f.key)} onPointerLeave={() => setOn(undefined)}>
                <span lang={form.oldLanguage}>{f.oldLabel}</span><span>{f.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
