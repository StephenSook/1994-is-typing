// Builds the workshop page on its own. The product build never knows about it.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  define: { __COMMIT__: JSON.stringify('workshop') },
  build: { target: 'es2022', outDir: 'dist-draft', assetsInlineLimit: 0, rolldownOptions: { input: 'draft.html' } },
});
