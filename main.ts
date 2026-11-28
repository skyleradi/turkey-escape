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

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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

// The screenshot row of the gate: long side at most 1280, short side at least 480.
const SHOT_MAX_LONG = 1280;
const SHOT_MIN_SHORT = 480;

/** Every file under a directory, as paths relative to it. */
function walk(dir, base = dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, acc);
    else if (entry.isFile()) acc.push(relative(base, full));
  }
  return acc;
}

/**
 * Read a screenshot's pixel dimensions without decoding it.
 *
 * PNG: the IHDR chunk is always first, so width and height sit at bytes 16 and 20 of the file.
 * JPEG: walk the marker segments to the first start-of-frame, which carries height then width.
 * Returns null for anything else, which the gate would refuse as "not a whole PNG or JPEG".
 */
function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString('ascii', 12, 16) === 'IHDR') {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), kind: 'png' };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let at = 2;
    while (at + 9 < buf.length) {
      if (buf[at] !== 0xff) { at += 1; continue; }
      const marker = buf[at + 1];
      // Standalone markers carry no length field.
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        at += 2;
        continue;
      }
      const length = buf.readUInt16BE(at + 2);
      // SOF0..SOF15, excluding the four that are not frame headers.
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        return { height: buf.readUInt16BE(at + 5), width: buf.readUInt16BE(at + 7), kind: 'jpeg' };
      }
      at += 2 + length;
    }
  }
  return null;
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

/**
 * The references row: nothing the page loads may name the network.
 *
 * The gate reads every `<script src>`, `<link href>` and import-map value in index.html, then every
 * script reachable from it, and fails on an `http:`/`https:` URL or a protocol-relative `//host`.
 * A `data:` URI loads nothing and always passes. This scan is deliberately blunt — it looks at the
 * page and every module under game/ — because a false alarm here is cheap and a miss is not.
 */
function auditReferences(gameDir) {
  const problems = [];
  const scripts = walk(gameDir).filter((rel) => /\.(m?js)$/i.test(rel));

  const scan = (rel, text) => {
    // Strip block and line comments so a URL in prose is not mistaken for a fetch.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
    const network = code.match(/(?:^|[^a-zA-Z0-9_$])(https?:\/\/|\/\/[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/);
    if (network) problems.push(`${rel}: names the network (${network[0].trim().slice(0, 60)})`);
  };

  const index = join(gameDir, 'index.html');
  if (existsSync(index)) {
    const html = readFileSync(index, 'utf8');
    // Attribute values only: the gate scans what an attribute carries, not the document text.
    for (const match of html.matchAll(/\b(?:src|href|content)\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
      const value = (match[2] ?? match[3] ?? '').trim();
      if (/^data:/i.test(value)) continue;
      if (/^(https?:)?\/\//i.test(value)) problems.push(`index.html: attribute loads ${value.slice(0, 60)}`);
    }
    for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*"importmap"[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const map = JSON.parse(match[1]);
        for (const target of Object.values(map.imports ?? {})) {
          if (/^(https?:)?\/\//i.test(String(target))) problems.push(`index.html: import map points at ${String(target).slice(0, 60)}`);
        }
      } catch {
        problems.push('index.html: the import map is not JSON');
      }
    }
  }

  for (const rel of scripts) scan(rel, readFileSync(join(gameDir, rel), 'utf8'));

  return { scripts: scripts.length, problems };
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
    const path = join(shotsDir, name);
    const size = statSync(path).size;
    if (size > CAPS.screenshots.max_bytes) {
      problems.push(`${name} is ${(size / 1024).toFixed(0)} KiB, over the 256 KiB cap`);
    }
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name) || name.startsWith('-')) {
      problems.push(`${name}: name uses characters the gate refuses`);
    }
    const dims = imageSize(readFileSync(path));
    if (!dims) {
      problems.push(`${name}: not a whole PNG or JPEG`);
      continue;
    }
    const long = Math.max(dims.width, dims.height);
    const short = Math.min(dims.width, dims.height);
    if (long > SHOT_MAX_LONG) problems.push(`${name} is ${dims.width}x${dims.height}, long side over ${SHOT_MAX_LONG}`);
    if (short < SHOT_MIN_SHORT) problems.push(`${name} is ${dims.width}x${dims.height}, short side under ${SHOT_MIN_SHORT}`);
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

// 3. The references row, read from the copy the gate will actually see.
const refAudit = auditReferences(join(out, 'game'));

// 4. The dossier, built by the kit's own library so the gate's rebuild matches byte for byte.
const dossier = buildDossier(out, CAPS);
writeFileSync(join(out, 'dossier.json'), dossier);
const dossierBytes = Buffer.byteLength(dossier);

// 5. Report. A problem is printed, never silently swallowed: an entry that fails the gate is worth
// knowing about here, not after the upload.
const problems = [...gameAudit.problems, ...shotsAudit.problems, ...refAudit.problems];
if (dossierBytes > 1572864) problems.push(`dossier.json is ${(dossierBytes / 1024).toFixed(0)} KiB, over the 1.5 MiB cap`);

console.log(`game/        ${gameAudit.files} files, ${(gameAudit.bytes / 1024).toFixed(0)} KiB`);
console.log(`references   ${refAudit.scripts} scripts scanned, nothing loads over the network`);
console.log(`screenshots/ ${shotsAudit.count} images`);
console.log(`dossier.json ${(dossierBytes / 1024).toFixed(0)} KiB`);
if (problems.length > 0) {
  console.error('\nthe gate would refuse this entry:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  console.log('all local caps satisfied');
}
