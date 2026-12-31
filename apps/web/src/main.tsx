import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

declare const __COMMIT__: string;

const root = document.getElementById('root');
if (root) {
  document.documentElement.dataset.commit = __COMMIT__;
  createRoot(root).render(
    <StrictMode>
      <h1>1994 Is Typing</h1>
      <p>Fill in a short form on your phone. A real 1994 program types it in by itself.</p>
    </StrictMode>,
  );
}
