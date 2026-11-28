// Turkey Escape — the hand-in program.
//
// The game lives in game/ as plain static files: game/index.html plus its ES modules, with three.js
// vendored under game/vendor/ so nothing is fetched at run time. This program does not build the
// game; it stages it. It copies game/ and screenshots/ into the output directory and then writes
// dossier.json with the kit's own library, which is the summary an AI judge reads.
//
// Run it locally with MAKEFUN_OUTPUT_DIR standing in for the grader's /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Play the game itself with `node serve.ts`, which serves game/ on http://localhost:8080.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('./', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, mirroring reference/gate.json. Only text_max_bytes changes the dossier's bytes;
// the others are here so a file the gate would refuse is refused on this machine first, where the
// message is cheap.
const DOSSIER_TEXT_CAP = 163840;
const SHOT_LIMIT = 4;
const SHOT_BYTE_CAP = 262144;
const SHOT_LONG_EDGE = 1280;
const SHOT_SHORT_EDGE = 480;
const GAME_FILE_CAP = 993;
const GAME_BYTE_CAP = 50331648;
const PATH_BYTE_CAP = 1000;
const DOSSIER_BYTE_CAP = 1572864;

const CAPS = {
  text_max_bytes: DOSSIER_TEXT_CAP,
  screenshots: { max: SHOT_LIMIT, max_bytes: SHOT_BYTE_CAP },
  game_max_files: GAME_FILE_CAP,
  game_max_bytes: GAME_BYTE_CAP,
  game_path_max_bytes: PATH_BYTE_CAP,
};

/**
 * Every regular file under `dir`, as paths relative to it, with '/' separators.
 *
 * A directory entry that is neither a file nor a directory (a symlink, a socket) is reported by name
 * instead of followed: the gate refuses game/ that is not plain files and directories, so following
 * one here would hide the very thing that fails the entry.
 */
function listFiles(dir, base = dir, found = [], odd = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      listFiles(full, base, found, odd);
    } else if (entry.isFile()) {
      found.push(relative(base, full).split(sep).join('/'));
    } else {
      odd.push(relative(base, full).split(sep).join('/'));
    }
  }
  return { found, odd };
}

/**
 * A screenshot's pixel size, read from the file's own header rather than by decoding it.
 *
 * PNG puts an IHDR chunk first, so the width and height are the two big-endian 32-bit words at byte
 * 16. JPEG has no fixed offset: the segments are walked until a start-of-frame marker, which carries
 * the height then the width as 16-bit words. Anything else returns null, which is the gate's own
 * verdict, "not a whole PNG or JPEG".
 */
function readImageSize(bytes) {
  const isPng = bytes.length >= 24
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes.toString('latin1', 12, 16) === 'IHDR';
  if (isPng) {
    return { kind: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }

  const isJpeg = bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!isJpeg) return null;

  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) { at += 1; continue; }
    const marker = bytes[at + 1];
    // Markers that stand alone carry no length field, so they cannot be skipped by arithmetic.
    const standalone = marker === 0x01 || marker === 0xd8 || marker === 0xd9
      || (marker >= 0xd0 && marker <= 0xd7);
    if (standalone) { at += 2; continue; }
    if (at + 4 > bytes.length) break;
    const segmentLength = bytes.readUInt16BE(at + 2);
    // SOF0 through SOF15 are frame headers, except the four that carry something else.
    const frameHeader = marker >= 0xc0 && marker <= 0xcf
      && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (frameHeader) {
      if (at + 9 > bytes.length) break;
      return { kind: 'jpeg', height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + segmentLength;
  }
  return null;
}

/** Comments removed, so a URL written in prose is not read as a fetch. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ');
}

/**
 * The references row, checked before the upload instead of at it.
 *
 * The gate fails an entry when anything the page loads names the network: an `http:`/`https:` URL, a
 * protocol-relative `//host`. It reads every `src`, `href` and import-map value in index.html, then
 * every module reachable from it. This scan is deliberately wider than the gate's — every script
 * under game/, reachable or not — because a false alarm costs a minute and a miss costs the entry.
 */
function checkReferences(gameDir) {
  const problems = [];
  const { found } = listFiles(gameDir);
  const scripts = found.filter((rel) => /\.m?js$/i.test(rel));

  const networkIn = (text) => stripComments(text).match(
    /(?:^|[^A-Za-z0-9_$])(https?:\/\/|\/\/[A-Za-z0-9-]+\.[A-Za-z]{2,})/,
  );

  const indexPath = join(gameDir, 'index.html');
  if (existsSync(indexPath)) {
    const html = readFileSync(indexPath, 'utf8');
    // Attribute values only: the gate scans what an attribute carries, never the document's prose.
    for (const match of html.matchAll(/\b(?:src|href|content)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const value = (match[1] ?? match[2] ?? '').trim();
      if (value === '' || /^data:/i.test(value)) continue;
      if (/^(?:https?:)?\/\//i.test(value)) {
        problems.push(`index.html: an attribute loads ${value.slice(0, 64)}`);
      }
    }
    // One import map at most, and it must parse: the gate refuses a page with two or with one that
    // is not JSON, so both are caught here rather than at the upload.
    const maps = [...html.matchAll(/<script\b[^>]*\btype\s*=\s*["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi)];
    if (maps.length > 1) problems.push(`index.html: ${maps.length} import maps, the gate allows one`);
    for (const match of maps) {
      let map;
      try {
        map = JSON.parse(match[1]);
      } catch {
        problems.push('index.html: the import map is not JSON');
        continue;
      }
      for (const target of Object.values(map.imports ?? {})) {
        if (/^(?:https?:)?\/\//i.test(String(target))) {
          problems.push(`index.html: the import map points at ${String(target).slice(0, 64)}`);
        }
      }
    }
  } else {
    problems.push('game/index.html is missing');
  }

  for (const rel of scripts) {
    const hit = networkIn(readFileSync(join(gameDir, rel), 'utf8'));
    if (hit) problems.push(`${rel}: names the network (${hit[0].trim().slice(0, 64)})`);
  }

  return { scanned: scripts.length, problems };
}

/** The game folder's own row: plain files, inside the count, byte and path caps. */
function checkGameFolder(gameDir) {
  const problems = [];
  if (!existsSync(gameDir)) return { files: 0, bytes: 0, problems: ['game/ is missing'] };

  const { found, odd } = listFiles(gameDir);
  for (const rel of odd) problems.push(`${rel}: not a plain file or directory`);

  if (found.length > GAME_FILE_CAP) {
    problems.push(`game/ holds ${found.length} files, over the ${GAME_FILE_CAP} cap`);
  }

  let bytes = 0;
  for (const rel of found) {
    bytes += statSync(join(gameDir, rel)).size;
    if (Buffer.byteLength(rel, 'utf8') > PATH_BYTE_CAP) problems.push(`path over ${PATH_BYTE_CAP} bytes: ${rel}`);
  }
  if (bytes > GAME_BYTE_CAP) {
    problems.push(`game/ is ${(bytes / 1048576).toFixed(1)} MiB, over the ${GAME_BYTE_CAP / 1048576} MiB cap`);
  }

  const indexPath = join(gameDir, 'index.html');
  if (existsSync(indexPath) && statSync(indexPath).size > 1048576) {
    problems.push('game/index.html is over 1 MiB');
  }

  return { files: found.length, bytes, problems };
}

/** The screenshots row: 3 or 4 whole images, each inside the byte and edge caps. */
function checkScreenshots(shotsDir) {
  if (!existsSync(shotsDir)) return { names: [], problems: ['screenshots/ is missing'] };

  const names = readdirSync(shotsDir)
    .filter((name) => !name.startsWith('.') && /\.(?:png|jpe?g)$/i.test(name))
    .sort();
  const problems = [];

  if (names.length < 3 || names.length > SHOT_LIMIT) {
    problems.push(`screenshots/ holds ${names.length} images, needs 3 or 4`);
  }

  for (const name of names) {
    const path = join(shotsDir, name);
    const size = statSync(path).size;
    if (size > SHOT_BYTE_CAP) problems.push(`${name} is ${Math.round(size / 1024)} KiB, over 256 KiB`);
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name) || name.startsWith('-')) {
      problems.push(`${name}: a name the gate refuses`);
    }
    const size_ = readImageSize(readFileSync(path));
    if (!size_) {
      problems.push(`${name}: not a whole PNG or JPEG`);
      continue;
    }
    const longEdge = Math.max(size_.width, size_.height);
    const shortEdge = Math.min(size_.width, size_.height);
    if (longEdge > SHOT_LONG_EDGE) problems.push(`${name} is ${size_.width}x${size_.height}, long edge over ${SHOT_LONG_EDGE}`);
    if (shortEdge < SHOT_SHORT_EDGE) problems.push(`${name} is ${size_.width}x${size_.height}, short edge under ${SHOT_SHORT_EDGE}`);
  }

  return { names, problems };
}

// ---- Stage the entry -------------------------------------------------------------------------

mkdirSync(outputDir, { recursive: true });

const gameSource = join(root, 'game');
const gameReport = checkGameFolder(gameSource);
if (existsSync(gameSource)) {
  // Copy file by file so the output holds exactly what was counted, nothing a walk skipped.
  const { found } = listFiles(gameSource);
  for (const rel of found) {
    const target = join(outputDir, 'game', rel);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(gameSource, rel), target);
  }

  // A copy that silently dropped a file would still produce a dossier the gate accepts, so the
  // staged tree is walked back and compared against what was counted. A mismatch is a bug in this
  // program, not in the game, and it must not reach the upload.
  const staged = listFiles(join(outputDir, 'game'));
  if (staged.found.length !== found.length) {
    gameReport.problems.push(
      `staged game/ holds ${staged.found.length} files but ${found.length} were counted`,
    );
  }
  let stagedBytes = 0;
  for (const rel of staged.found) stagedBytes += statSync(join(outputDir, 'game', rel)).size;
  if (stagedBytes !== gameReport.bytes) {
    gameReport.problems.push(
      `staged game/ is ${stagedBytes} bytes but ${gameReport.bytes} were counted`,
    );
  }
}

const shotsSource = join(root, 'screenshots');
const shotReport = checkScreenshots(shotsSource);
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
for (const name of shotReport.names) {
  copyFileSync(join(shotsSource, name), join(outputDir, 'screenshots', name));
}

// The references row is read from the copy the gate will see, not from the repository.
const referenceReport = checkReferences(join(outputDir, 'game'));

// The dossier, built by the kit's library so the gate's own rebuild matches it byte for byte.
const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);
const dossierBytes = Buffer.byteLength(dossier);

// ---- Report ----------------------------------------------------------------------------------

const problems = [...gameReport.problems, ...shotReport.problems, ...referenceReport.problems];
if (dossierBytes > DOSSIER_BYTE_CAP) {
  problems.push(`dossier.json is ${Math.round(dossierBytes / 1024)} KiB, over the 1.5 MiB cap`);
}

const kib = (n) => `${Math.round(n / 1024)} KiB`;
console.log(`game/        ${gameReport.files} files, ${kib(gameReport.bytes)}`);
console.log(`references   ${referenceReport.scanned} scripts scanned`);
console.log(`screenshots/ ${shotReport.names.length} images`);
console.log(`dossier.json ${kib(dossierBytes)}`);

if (problems.length === 0) {
  console.log('all local caps satisfied');
} else {
  console.error('\nthe gate would refuse this entry:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
}
