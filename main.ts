// Turkey Escape — the hand-in.
//
// The game itself is game/: plain static files a desktop browser loads offline (game/index.html and
// its ES modules, with three.js vendored under game/vendor/ and no network request at run time).
// This program copies that folder and the screenshots beside it to /output, then writes
// /output/dossier.json with the vendored make.fun library, which is the summary the judge reads.
//
// Serve it locally with `node serve.ts` and open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the bytes; the rest refuse
// an entry the scorer would refuse anyway, which is better to learn here than at submission.
const CAPS = {
  text_max_bytes: 163840,          // 160 KiB of source text in the dossier
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,        // 48 MiB of game files
  game_path_max_bytes: 1000,
};

/** Every file under a directory, as paths relative to it. */
function walk(dir, base = dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, acc);
    else if (entry.isFile()) acc.push(relative(base, full));
  }
  return acc;
}

/** Fail loudly, before the upload, on anything the gate would refuse. */
function auditGameFolder(gameDir) {
  const files = walk(gameDir);
  const problems = [];

  if (files.length > CAPS.game_max_files) {
    problems.push(`game/ holds ${files.length} files, over the ${CAPS.game_max_files} cap`);
  }

  let bytes = 0;
  for (const rel of files) {
    bytes += statSync(join(gameDir, rel)).size;
    if (Buffer.byteLength(rel, 'utf8') > CAPS.game_path_max_bytes) {
      problems.push(`path too long: ${rel}`);
    }
  }
  if (bytes > CAPS.game_max_bytes) {
    problems.push(`game/ is ${(bytes / 1048576).toFixed(1)} MiB, over the ${CAPS.game_max_bytes / 1048576} MiB cap`);
  }

  const index = join(gameDir, 'index.html');
  if (!existsSync(index)) problems.push('game/index.html is missing');
  else if (statSync(index).size > 1048576) problems.push('game/index.html is over 1 MiB');

  return { files: files.length, bytes, problems };
}

/** The screenshots must be 3 or 4 whole images inside the size and dimension caps. */
function auditScreenshots(shotsDir) {
  if (!existsSync(shotsDir)) return { count: 0, problems: ['screenshots/ is missing'] };
  const names = readdirSync(shotsDir)
    .filter((name) => !name.startsWith('.') && /\.(png|jpe?g)$/i.test(name))
    .sort();
  const problems = [];
  if (names.length < 3 || names.length > CAPS.screenshots.max) {
    problems.push(`screenshots/ holds ${names.length} images, needs 3 or 4`);
  }
  for (const name of names) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > CAPS.screenshots.max_bytes) {
      problems.push(`${name} is ${(size / 1024).toFixed(0)} KiB, over the 256 KiB cap`);
    }
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name) || name.startsWith('-')) {
      problems.push(`${name}: name uses characters the gate refuses`);
    }
  }
  return { count: names.length, problems };
}

mkdirSync(out, { recursive: true });

// 1. The game.
const gameAudit = auditGameFolder(join(here, 'game'));
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

// 2. The screenshots.
mkdirSync(join(out, 'screenshots'), { recursive: true });
const shotsAudit = auditScreenshots(join(here, 'screenshots'));
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// 3. The dossier, built by the kit's own library so the gate's rebuild matches byte for byte.
const dossier = buildDossier(out, CAPS);
writeFileSync(join(out, 'dossier.json'), dossier);

// 4. Report. A problem is printed, never silently swallowed: an entry that fails the gate is worth
// knowing about here, not after the upload.
const problems = [...gameAudit.problems, ...shotsAudit.problems];
console.log(`game/        ${gameAudit.files} files, ${(gameAudit.bytes / 1024).toFixed(0)} KiB`);
console.log(`screenshots/ ${shotsAudit.count} images`);
console.log(`dossier.json ${(Buffer.byteLength(dossier) / 1024).toFixed(0)} KiB`);
if (problems.length > 0) {
  console.error('\nthe gate would refuse this entry:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  console.log('all local caps satisfied');
}
