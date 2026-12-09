// Walks every game module through the JavaScript parser, so a syntax error
// (a bad edit, a duplicate declaration) fails here instead of in the browser.
import { readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';

const files = [];
for (const entry of readdirSync('src', { withFileTypes: true })) {
  if (extname(entry.name) === '.js') files.push(join('src', entry.name));
}

let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    console.log(`ok   ${file}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${file}`);
    console.error(String(error.stderr || error.message).trim());
  }
}

if (failed) {
  console.error(`\n${failed} file(s) failed the syntax check`);
  process.exit(1);
}
console.log(`\n${files.length} files checked, no syntax errors`);

// A quick sanity pass over the data tables the game imports.
const config = readFileSync('src/config.js', 'utf8');
const expect = [
  'RES', 'CROPS', 'CATS', 'BUILD', 'ANIMALS', 'CRAFT', 'ITEM_VALUE',
  'QUESTS', 'UNLOCK', 'RESEARCH', 'BARN_CAP', 'WORK_ROLES',
];
const missing = expect.filter((name) => !new RegExp(`export const ${name}\\b`).test(config));
if (missing.length) {
  console.error(`config.js is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log('config.js exports every table the game imports');

// The page must load our game module and the vendored three.js.
const page = readFileSync('index.html', 'utf8');
for (const need of ['src/game.js', './vendor/three/three.module.min.js', 'styles/main.css']) {
  if (!page.includes(need)) {
    console.error(`index.html does not reference ${need}`);
    process.exit(1);
  }
}
console.log('index.html loads the game, the styles and the vendored three.js');
