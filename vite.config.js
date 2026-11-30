import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` makes every asset URL relative, so the build works on
// https://<user>.github.io/<repo>/ without knowing the repo name in advance.
export default defineConfig({
  plugins: [react()],
  base: './',
});
