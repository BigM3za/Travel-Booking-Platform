// Owner: Member 1. Seed List row BUILD (REN-S05): runs the production build and saves its full output, with the
// commit it was built from, to docs/evaluation/next-build-output.txt. Run it again on the version you evaluate:
//   cd frontend && npm run build:record
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(frontend, '..', 'docs', 'evaluation', 'next-build-output.txt');

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: frontend, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

const header = [
  '# next build output (Seed List row BUILD)',
  `# Built: ${new Date().toISOString()}`,
  `# Commit: ${git('rev-parse', 'HEAD')} on ${git('rev-parse', '--abbrev-ref', 'HEAD')}${git('status', '--porcelain') ? ' (with uncommitted changes)' : ''}`,
  '# Command: npm run build (next build) in frontend/',
  '',
].join('\n');

let output = '';
// shell: true so "npm" resolves on Windows too; the command is fixed, nothing from outside goes into it.
const child = spawn('npm', ['run', 'build'], { cwd: frontend, shell: true, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } });
for (const stream of [child.stdout, child.stderr]) {
  stream.on('data', (chunk) => {
    output += chunk;
    process.stdout.write(chunk);
  });
}
child.on('close', (code) => {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${header}${output}${code === 0 ? '' : `\n# BUILD FAILED (exit code ${code})\n`}`);
  console.log(`\nSaved the build output to ${target}${code === 0 ? '' : ' (the build failed)'}.`);
  process.exit(code ?? 1);
});
