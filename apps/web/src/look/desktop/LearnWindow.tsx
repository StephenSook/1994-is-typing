import type { Form } from '@1994/contract';
import { useState } from 'react';
import { useWords } from '../../words/use';

/** What was learned about this program: each box of its screen, and the word the phone uses for it. */
export function LearnWindow({ form, old }: { form: Form; old: string }) {
  const { t } = useWords();
  const [on, setOn] = useState<string>();
  return (
    <div className="learn">
      {/* A plan of the old screen, 80 by 25 cells. The boxes are the learned ones, so it needs no picture. */}
      <svg className="learn-map" viewBox="0 0 80 50" aria-hidden="true">
        {form.fields.map(({ key, oldLabel, box: { at: [row, col, length] } }) => (
          <g key={key} data-on={on === key || undefined}>
            <text x={col - 1.5} y={row * 2 + 1.6} textAnchor="end">{oldLabel}</text>
            <rect x={col} y={row * 2 + 0.2} width={length} height={1.6} />
          </g>
        ))}
      </svg>
      <div className="learn-words">
        <p><span>{old}</span><span>{t('phone')}</span></p>
        <ul>
          {form.fields.map((f) => (
            <li key={f.key}>
              <button type="button" aria-pressed={on === f.key} onClick={() => setOn(on === f.key ? undefined : f.key)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOn(f.key); }}>
                <span lang={form.oldLanguage}>{f.oldLabel}</span><span>{f.label}</span>
              </button>
            </li>
          ))}
        </ul>
        <a href={import.meta.env.BASE_URL + 'learn/'} target="_blank" rel="noopener" style={{ display: 'inline-block', padding: '12px 6px' }}>{t('windowLearn')}</a>
      </div>
    </div>
  );
}
