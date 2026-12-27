// Build only the Three.js API used here. Run from fox-two with a scratch npm install (see tools/README).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] || '.', 'node_modules');
const deps = createRequire(resolve(dir, 'local.cjs'));
const source = [...readdirSync('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f), 'tools/menu/art.cjs']
  .map(f => readFileSync(f, 'utf8')).join('\n');
const names = [...new Set([...source.matchAll(/\bTHREE\.(\w+)/g)].map(m => m[1]))].sort();
const { outputFiles } = await deps('esbuild').build({
  stdin: { contents: `export { ${names.join(', ')} } from 'three';`, resolveDir: dir },
  write: false, bundle: true, minify: true, target: 'es2022', format: 'esm', legalComments: 'eof'
});
const file = 'vendor/three.module.js', code = outputFiles[0].text.replace(/[ \t]+$/gm, '').replace(/^ +(?=\t)/gm, '');
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== code) throw Error('Rebuild the Three.js module with tools/build-three.mjs');
} else writeFileSync(file, code);
