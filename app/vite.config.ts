import { defineConfig } from 'vite';
// Relative base: the same build runs on GitHub Pages, any static host, or from a sub-folder.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, worker: { format: 'es' } });
