#!/usr/bin/env node
/**
 * Bundle content check: rebuilds the bundle into a temporary folder and compares
 * its bytes with the committed file. Exit 0 when equal, 1 when they differ or the
 * committed file is missing. The committed file is never written.
 *
 * Usage: node scripts/check-bundle-content.mjs [committed-file]
 * Default committed file: DEFAULT_OUTFILE in scripts/bundle.mjs.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildBundle, DEFAULT_OUTFILE } from "./bundle.mjs";

const committedPath = path.resolve(process.argv[2] ?? DEFAULT_OUTFILE);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

function firstDifference(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return i;
  }
  return n;
}

let committed;
try {
  committed = readFileSync(committedPath);
} catch (err) {
  console.error(`FAIL: cannot read committed bundle ${committedPath}: ${err.message}`);
  process.exit(1);
}

const workDir = mkdtempSync(path.join(tmpdir(), "bundle-content-"));
let exitCode = 0;
try {
  const freshPath = path.join(workDir, path.basename(committedPath));
  await buildBundle(freshPath);
  const fresh = readFileSync(freshPath);

  if (fresh.equals(committed)) {
    console.log(`PASS: ${committedPath} equals a fresh build (${committed.length} bytes, sha256 ${sha256(committed)})`);
  } else {
    const offset = firstDifference(committed, fresh);
    const lo = Math.max(0, offset - 16);
    console.error(`FAIL: ${committedPath} differs from a fresh build`);
    console.error(`  first difference at byte offset ${offset}`);
    console.error(`  committed: ${committed.length} bytes, sha256 ${sha256(committed)}`);
    console.error(`  fresh:     ${fresh.length} bytes, sha256 ${sha256(fresh)}`);
    console.error(`  committed context: ${JSON.stringify(committed.subarray(lo, offset + 16).toString("utf8"))}`);
    console.error(`  fresh context:     ${JSON.stringify(fresh.subarray(lo, offset + 16).toString("utf8"))}`);
    console.error("  fix: run `bun run bundle` and commit the regenerated file");
    exitCode = 1;
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
process.exit(exitCode);
