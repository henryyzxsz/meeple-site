import { defineConfig } from 'vite';
import { resolve } from 'node:path';
const pages = ['index', 'play', 'how-to-play', 'about', 'disclosures'];
export default defineConfig({
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020', rollupOptions: { input: Object.fromEntries(pages.map(p => [p, resolve(process.cwd(), p + '.html')])) } },
});
