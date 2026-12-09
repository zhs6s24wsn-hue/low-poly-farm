// Walks every game module through the JavaScript parser, so a syntax error
// (a bad edit, a duplicate declaration) fails here instead of in the browser.
import { readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';

const roots = ['js'];
const skip = new Set(['lib']);
const files = [];
for (const root of roots) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && skip.has(entry.name)) continue;
    if (entry.isDirectory()) {
      for (const inner of readdirSync(join(root, entry.name))) {
        if (extname(inner) === '.js') files.push(join(root, entry.name, inner));
      }
    } else if (extname(entry.name) === '.js') {
      files.push(join(root, entry.name));
    }
  }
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

// A quick sanity pass over the data tables the game relies on.
const config = readFileSync('js/config.js', 'utf8');
const expect = ['RES', 'CROPS', 'CATS', 'BUILD', 'ANIMALS', 'CRAFT', 'ITEM_VALUE', 'QUESTS', 'UNLOCK', 'RESEARCH'];
const missing = expect.filter((name) => !new RegExp(`export const ${name}\\b`).test(config));
if (missing.length) {
  console.error(`config.js is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log('config.js exports every table the game imports');
