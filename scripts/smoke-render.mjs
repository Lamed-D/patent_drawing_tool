// End-to-end smoke test of the built app: renders drawings headlessly (`--render`) and checks the
// output files. Needs `npm run build` first. Usage: node scripts/smoke-render.mjs [--keep]
//
// On Linux CI without a display, run it under xvfb-run.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const keep = process.argv.includes('--keep');
const electron = createRequire(import.meta.url)('electron'); // path to the Electron binary
if (!existsSync(path.join(root, 'out', 'main', 'index.js'))) {
  console.error('out/ is missing: run `npm run build` first');
  process.exit(1);
}

const out = mkdtempSync(path.join(tmpdir(), 'pdt-smoke-'));
const jobs = [
  ['examples/simple_blockdiagram.pbd', 'simple.png', 2],
  ['examples/system_architecture.pbd', 'system.png', 3],
  ['examples/system_architecture.pbd', 'system.svg', 1],
  ['tests/fixtures/math-hatch.pbd', 'math-hatch.png', 2],
  ['tests/fixtures/math-hatch.pbd', 'math-hatch.svg', 1],
  ['examples/signal_processing.pbd', 'signal.png', 2],
  ['examples/signal_processing.pbd', 'math-signal.svg', 1],
  ['examples/free_drawing.pbd', 'free.png', 2],
  ['examples/free_drawing.pbd', 'free-rotated.png', 1, ['--rotate', '270']],
  ['examples/free_drawing.pbd', 'math-free.svg', 1]
];

let failed = 0;
for (const [input, name, scale, extra = []] of jobs) {
  const target = path.join(out, name);
  const args = ['.', '--render', input, target, '--scale', String(scale), ...extra];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  const r = spawnSync(electron, args, { cwd: root, encoding: 'utf8', timeout: 60000 });
  const problems = [];
  if (r.status !== 0) problems.push(`exit ${r.status} ${r.stderr ?? ''}`.trim());
  if (!existsSync(target)) problems.push('no output file');
  else if (name.endsWith('.png')) {
    const buf = readFileSync(target);
    const sig = buf.subarray(1, 4).toString('latin1');
    const w = buf.readUInt32BE(16),
      h = buf.readUInt32BE(20);
    if (sig !== 'PNG') problems.push('not a PNG');
    if (w < 200 || h < 100) problems.push(`too small ${w}x${h}`);
    else if (name.includes('rotated') && w > h) problems.push(`page not turned: ${w}x${h}`);
    else console.log(`  ${name}: ${w}x${h}, ${statSync(target).size} bytes`);
  } else {
    const svg = readFileSync(target, 'utf8');
    if (!svg.startsWith('<svg')) problems.push('not an SVG');
    if (!svg.includes('data-type="box"')) problems.push('no boxes in SVG');
    if (name.startsWith('math') && !svg.includes('<path')) problems.push('math not typeset');
    if (name.startsWith('math') && svg.includes('>E = mc^2<')) problems.push('math fell back to plain text');
    else console.log(`  ${name}: ${svg.length} chars`);
  }
  if (problems.length) {
    failed++;
    console.error(`FAIL ${input} -> ${name}: ${problems.join('; ')}`);
  } else console.log(`ok   ${input} -> ${name}`);
}

if (keep) console.log(`output kept in ${out}`);
else rmSync(out, { recursive: true, force: true });
if (failed) {
  console.error(`${failed} render(s) failed`);
  process.exit(1);
}
console.log('smoke render: all passed');
