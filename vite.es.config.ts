import { parse, type Node } from 'acorn';
import fs from 'fs';
import path from 'path';
import { rollup, watch, type RollupOptions, type OutputOptions } from 'rollup';
import nodeResolve from '@rollup/plugin-node-resolve';
import babel from '@rollup/plugin-babel';
import json from '@rollup/plugin-json';
import { jsxInclude, jsxPonyfill, jsxBin, type CEP_Config } from 'vite-cep-plugin';

const extensions = ['.js', '.ts'];

// ExtendScript evaluates a || b && c as (a || b) && c, and a ? b : c ? d : e as (a ? b : c) ? d : e. The source writes the parentheses
// and nests no ternaries, and Babel keeps the parentheses; this fails the build if either bare form still reaches the output. It runs
// before the includes are prepended: json2's nested ternaries still produce valid JSON there.
function extendscriptPrecedence() {
  return {
    name: 'extendscript-precedence',
    generateBundle(_options: unknown, bundle: Record<string, { type: string; code?: string }>) {
      for (const [file, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'chunk' || !chunk.code) continue;
        const lines: number[] = [];
        const walk = (node: Node | null | undefined): void => {
          if (!node || typeof node.type !== 'string') return;
          const n = node as Node & { operator?: string; right?: Node & { operator?: string }; loc?: { start: { line: number } } };
          const c = node as Node & { test?: Node; consequent?: Node; alternate?: Node };
          const mixedLogic =
            n.type === 'LogicalExpression' && n.operator === '||' && n.right?.type === 'LogicalExpression' && n.right.operator === '&&';
          const nestedTernary =
            c.type === 'ConditionalExpression' && [c.test, c.consequent, c.alternate].some((part) => part?.type === 'ConditionalExpression');
          if (mixedLogic || nestedTernary) lines.push(n.loc!.start.line);
          for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach((v) => walk(v as Node));
            else if (value && typeof (value as Node).type === 'string') walk(value as Node);
          }
        };
        walk(parse(chunk.code, { ecmaVersion: 5, preserveParens: true, locations: true, allowReturnOutsideFunction: true }));
        if (lines.length) throw new Error(`${file}: an operator mix ExtendScript misreads at line ${lines.join(', ')}`);
      }
    },
  };
}

// The After Effects side is ExtendScript (ES3): written in TypeScript, bundled by Rollup into one file and compiled down by Babel.
export function extendscriptConfig(opts: { entry: string; outPath: string; cepConfig: CEP_Config; isProduction: boolean }) {
  const { entry, outPath, cepConfig, isProduction } = opts;
  const config: RollupOptions = {
    input: entry,
    treeshake: true,
    output: { file: outPath, sourcemap: cepConfig.build?.sourceMap },
    plugins: [
      {
        name: 'blitframe-extension-id',
        transform: (code: string) => code.split('__BLITFRAME_EXTENSION_ID__').join(JSON.stringify(cepConfig.id)),
      },
      json(),
      nodeResolve({ extensions }),
      babel({
        extensions,
        exclude: /node_modules/,
        babelrc: false,
        babelHelpers: 'inline',
        // ExtendScript reads a || b && c as (a || b) && c, so the source's parentheses must reach the output.
        parserOpts: { createParenthesizedExpressions: true },
        presets: [['@babel/preset-env', { targets: { ie: '6' } }], '@babel/preset-typescript'],
      }),
      extendscriptPrecedence(),
      jsxPonyfill(),
      jsxInclude({ iife: true, globalThis: 'thisObj' }),
      jsxBin(cepConfig.build?.jsxBin),
    ],
  };

  const panelHtml = cepConfig.panels.map((panel) => path.join(process.cwd(), 'src', panel.mainPath));

  if (isProduction) {
    rollup(config)
      .then(async (bundle) => {
        await bundle.write(config.output as OutputOptions);
        await bundle.close();
      })
      .catch((err) => {
        console.error(err);
        process.exitCode = 1;
      });
    return;
  }

  const watcher = watch(config);
  let built = false;
  watcher.on('event', (event) => {
    if (event.code === 'BUNDLE_END') {
      event.result.close();
      // Vite cannot be told to reload from outside its root, so touching each panel's page triggers it. The first build only
      // starts the server; touching then reloads pages that opened in the meantime, mid-test.
      if (!built) {
        built = true;
        return;
      }
      for (const html of panelHtml) {
        if (fs.existsSync(html)) fs.writeFileSync(html, fs.readFileSync(html, 'utf8'));
      }
    } else if (event.code === 'ERROR') {
      console.error(event.error);
    }
  });
}
