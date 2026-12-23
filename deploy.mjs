// node deploy.mjs   -> builds the game and pushes dist/ to the gh-pages branch, which is what the public link shows.
// It works on a list of files of its own, so your checkout and whatever you have staged stay as they are.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from './build.mjs';

const dist = await build(), root = path.dirname(dist);
const run = (args, env = {}) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } }).trim();
const ask = (args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

const index = path.resolve(root, ask(['rev-parse', '--git-path', 'pages-index'])), own = { GIT_INDEX_FILE: index };
fs.rmSync(index, { force: true });
run(['--work-tree', dist, 'add', '--all', '--force', '.'], own);
const tree = run(['write-tree'], own);
fs.rmSync(index, { force: true });

const parent = ask(['ls-remote', 'origin', 'refs/heads/gh-pages']).split(/\s/)[0];
if (parent) run(['fetch', '--quiet', 'origin', 'refs/heads/gh-pages']);
if (parent && ask(['rev-parse', `${parent}^{tree}`]) === tree) console.log('The site is already up to date.');
else {
  const from = ask(['rev-parse', '--short', 'HEAD']), commit = run(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Site built from ${from}`]);
  run(['push', '--quiet', 'origin', `${commit}:refs/heads/gh-pages`]);
  console.log(`Pushed ${commit.slice(0, 7)} to gh-pages. The link follows in a minute or two.`);
}
