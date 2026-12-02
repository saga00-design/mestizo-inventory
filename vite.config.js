import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'firestore', test: /node_modules[\\/]@firebase[\\/]firestore[\\/]/ }],
        },
      },
    },
  },
  plugins: [{
    name: 'mestizo-service-worker',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const worker = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
      const assets = ['/', '/manifest.json', '/icon-192.webp', '/icon-512.webp',
        ...Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => '/' + name)];
      const digest = createHash('sha256').update(worker).update(assets.join('\n'));
      for (const name of assets.slice(1, 4)) {
        digest.update(readFileSync(new URL('./public' + name, import.meta.url)));
      }
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker
        .replace('__BUILD__', digest.digest('hex').slice(0, 16))
        .replace('/* __PRECACHE__ */ []', JSON.stringify(assets)) });
    },
  }],
});
