// Runs the tests that need neither a browser nor a server. The balance takes minutes and has its own command:
//   npm run test:rules
//   npx playwright test tests/balance
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const found = [];
for (const file of readdirSync('tests').filter((f) => f.endsWith('.spec.ts') && f !== 'balance.spec.ts')) {
  const source = readFileSync('tests/' + file, 'utf8');
  const starts = [...source.matchAll(/^.*\btest\(/gm)].map((m) => m.index);
  starts.forEach((start, i) => {
    // A test that opens the game asks for its page. One missed here fails loudly, because there is no browser.
    if (/\(\s*\{[^}]*\b(page|browser|context)\b[^}]*\}/.test(source.slice(start, starts[i + 1]))) return;
    found.push(`tests/${file}:${source.slice(0, start).split('\n').length}`);
  });
}
const cli = 'node_modules/@playwright/test/cli.js';
const run = spawnSync(process.execPath, [cli, 'test', ...found, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(run.status ?? 1);
