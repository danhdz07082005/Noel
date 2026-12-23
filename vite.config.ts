import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const isGift = mode === 'gift';

  return {
    base: './',
    publicDir: isGift ? false : 'public',
    plugins: isGift ? [viteSingleFile()] : [],
    build: {
      outDir: isGift ? 'dist-gift' : 'dist',
      emptyOutDir: true,
      target: 'es2022',
      assetsInlineLimit: isGift ? 100000000 : 4096,
      chunkSizeWarningLimit: 900,
    },
  };
});
