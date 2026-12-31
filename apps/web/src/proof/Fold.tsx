import type { ReactNode } from 'react';

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="how fold">
      <summary>{title}</summary>
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </details>
  );
}
