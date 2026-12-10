// Walks every game module through the JavaScript parser, so a syntax error
// (a bad edit, a duplicate declaration) fails here instead of in the browser.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  'QUESTS', 'UNLOCK', 'RESEARCH', 'BARN_CAP', 'WORK_ROLES', 'SEASONS', 'SEASON_WEATHER',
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

// The project's skills are found by their folder's name, and listed by their
// description, so a skill misfiled or unnamed would simply never be used.
let skillCount = 0;
const skillsDir = '.claude/skills';
if (existsSync(skillsDir)) {
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(skillsDir, entry.name);
    const file = join(dir, 'SKILL.md');
    if (!existsSync(file)) {
      console.error(`FAIL ${dir} holds no SKILL.md`);
      process.exit(1);
    }
    const head = readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!head) {
      console.error(`FAIL ${file} opens with no --- front matter`);
      process.exit(1);
    }
    const name = (head[1].match(/^name:\s*(.+)$/m) || [])[1];
    const description = (head[1].match(/^description:\s*(.+)$/m) || [])[1];
    if (name !== entry.name) {
      console.error(`FAIL ${file} is named "${name}", its folder is "${entry.name}"`);
      process.exit(1);
    }
    if (!description || !description.trim()) {
      console.error(`FAIL ${file} says not when to use it`);
      process.exit(1);
    }
    skillCount++;
  }
}
console.log(`${skillCount} skills are named after their folders, each with a description`);
