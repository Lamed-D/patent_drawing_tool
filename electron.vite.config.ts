import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import type { Plugin } from 'vite';

const APP_VERSION = (JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string })
  .version;

/**
 * MathJax 3 `tex-svg.js` is a single self-contained file (TeX input + SVG output + fonts), so the
 * app typesets fully offline. It is a classic script, not an ES module: it is served as-is under
 * `vendor/mathjax/` in dev and copied next to `index.html` on build, then loaded by `main.ts`.
 */
const MATHJAX_FILE = resolve(__dirname, 'node_modules/mathjax/es5/tex-svg.js');
const MATHJAX_URL = 'vendor/mathjax/tex-svg.js';

function mathjaxVendorPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'mathjax-vendor',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url !== `/${MATHJAX_URL}` || !existsSync(MATHJAX_FILE)) return next();
        res.setHeader('Content-Type', 'text/javascript');
        createReadStream(MATHJAX_FILE).pipe(res);
      });
    },
    closeBundle() {
      if (!outDir || !existsSync(MATHJAX_FILE)) return;
      const target = resolve(outDir, MATHJAX_URL);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(MATHJAX_FILE, target);
    }
  };
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION)
    },
    plugins: [mathjaxVendorPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    }
  }
});
