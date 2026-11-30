import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cep, type CepOptions, runAction } from 'vite-cep-plugin';
import cepConfig from './cep.config';
import { extendscriptConfig } from './vite.es.config';

const root = path.resolve(__dirname, 'src');
const distRoot = path.resolve(__dirname, 'dist');
const cepDist = 'cep';
const isProduction = process.env.NODE_ENV === 'production';
const action = process.env.BOLT_ACTION;

const input: Record<string, string> = {};
for (const panel of cepConfig.panels) {
  input[panel.name] = path.resolve(root, panel.mainPath);
  // The dev server writes each panel's page into dist before anything is built, and fails on a fresh clone without the folder.
  fs.mkdirSync(path.dirname(path.join(distRoot, cepDist, panel.mainPath)), { recursive: true });
}

const options: CepOptions = {
  cepConfig,
  isProduction,
  isPackage: false,
  isMetaPackage: false,
  isServe: process.env.SERVE_PANEL === 'true',
  debugReact: false,
  dir: distRoot,
  cepDist,
  zxpOutput: path.join(distRoot, 'zxp', cepConfig.id),
  zipOutput: path.join(distRoot, 'zip', `${cepConfig.displayName}_${cepConfig.version}`),
  packages: cepConfig.installModules ?? [],
};

if (action) runAction(options, action);

export default defineConfig({
  plugins: [react(), cep(options)],
  root,
  clearScreen: false,
  define: {
    __BLITFRAME_EXTENSION_ID__: JSON.stringify(cepConfig.id),
    __BLITFRAME_RELEASE__: JSON.stringify(process.env.BLITFRAME_RELEASE === 'true'),
  },
  server: { port: cepConfig.port, strictPort: true },
  preview: { port: cepConfig.servePort },
  build: {
    sourcemap: cepConfig.build?.sourceMap,
    watch: { include: 'src/host/**' },
    rollupOptions: {
      input,
      output: {
        // One file: a split chunk loads its parent through Node's require, which runs the whole panel a second time.
        inlineDynamicImports: true,
        preserveModules: false,
        format: 'cjs',
        entryFileNames: 'assets/[name]-[hash].cjs',
        chunkFileNames: 'assets/[name]-[hash].cjs',
      },
    },
    // After Effects 2024 runs CEP 11: Chromium 88 and Node.js 15.
    target: 'chrome88',
    outDir: path.join(distRoot, cepDist),
    emptyOutDir: false,
  },
});

extendscriptConfig({
  entry: 'src/host/index.ts',
  outPath: path.join('dist', cepDist, 'jsx', 'index.js'),
  cepConfig,
  isProduction,
});
