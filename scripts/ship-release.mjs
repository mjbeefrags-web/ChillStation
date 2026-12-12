#!/usr/bin/env node
/**
 * Ship a release: bump the version everywhere, commit, tag and push.
 *
 * Publishing is tag-driven. Pushing a `vX.Y.Z` tag runs .github/workflows/release.yml,
 * which builds the Windows/macOS/Linux desktop apps + the Docker image and creates one
 * GitHub release. The installed desktop app checks that release feed, downloads the new
 * version in the background, and shows the "Restart to update" prompt.
 *
 * Usage (from the repo root):
 *   node scripts/ship-release.mjs            # bump the patch: 2.0.3 -> 2.0.4
 *   node scripts/ship-release.mjs minor      # 2.0.3 -> 2.1.0
 *   node scripts/ship-release.mjs major      # 2.0.3 -> 3.0.0
 *   node scripts/ship-release.mjs 2.5.0      # an exact version
 *   node scripts/ship-release.mjs patch --dry-run   # show what it would do
 *
 * Or: npm run release [-- <patch|minor|major|x.y.z>] [--dry-run]
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const bump = args.find((a) => !a.startsWith("--")) ?? "patch";

// The files that must all carry the same version as the tag.
const JSON_FILES = ["package.json", "apps/web/package.json", "apps/site/package.json", "apps/desktop/package.json"];
const INIT_PY = "backend/chillstation/__init__.py";

function run(cmd, opts = {}) {
  const out = execSync(cmd, { cwd: root, stdio: "pipe", encoding: "utf8", ...opts });
  return typeof out === "string" ? out.trim() : ""; // stdio:"inherit" returns null
}

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function nextVersion(current, how) {
  if (/^\d+\.\d+\.\d+$/.test(how)) return how;
  const [major, minor, patch] = current.split(".").map(Number);
  if (how === "major") return `${major + 1}.0.0`;
  if (how === "minor") return `${major}.${minor + 1}.0`;
  if (how === "patch") return `${major}.${minor}.${patch + 1}`;
  fail(`Unknown bump "${how}". Use patch | minor | major | x.y.z`);
  return current;
}

// 1. Preconditions: clean tree, on the default branch.
const status = run("git status --porcelain");
if (status) fail("Working tree isn't clean. Commit or stash first, then ship.");
const branch = run("git rev-parse --abbrev-ref HEAD");

// 2. Work out the new version from the root package.json.
const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const current = rootPkg.version;
const version = nextVersion(current, bump);
const tag = `v${version}`;
console.log(`\nChillStation release: ${current} → ${version}  (branch ${branch})`);

if (run(`git tag -l ${tag}`)) fail(`Tag ${tag} already exists.`);

// 3. Rewrite the version in every package file + the Python package.
for (const file of JSON_FILES) {
  const path = join(root, file);
  const text = readFileSync(path, "utf8");
  const updated = text.replace(/("version":\s*")\d+\.\d+\.\d+(")/, `$1${version}$2`);
  if (updated === text) fail(`Couldn't find a version to bump in ${file}`);
  if (!dryRun) writeFileSync(path, updated);
  console.log(`  ${file}`);
}
{
  const path = join(root, INIT_PY);
  const text = readFileSync(path, "utf8");
  const updated = text.replace(/(__version__\s*=\s*")\d+\.\d+\.\d+(")/, `$1${version}$2`);
  if (updated === text) fail(`Couldn't find __version__ in ${INIT_PY}`);
  if (!dryRun) writeFileSync(path, updated);
  console.log(`  ${INIT_PY}`);
}

if (dryRun) {
  console.log(`\n(dry run) Would commit, tag ${tag} and push to origin/${branch}.\n`);
  process.exit(0);
}

// 4. Commit, tag, and push the branch + tag. The tag push triggers the release build.
//    The tag is annotated and pushed explicitly: a lightweight tag is skipped by
//    `--follow-tags`, which would silently build nothing.
run("git add -A");
run(`git commit -m "Release ${tag}"`);
run(`git tag -a ${tag} -m "ChillStation ${tag}"`);
console.log(`\nPushing ${branch}…`);
run(`git push origin ${branch}`, { stdio: "inherit" });
console.log(`Pushing ${tag}…`);
run(`git push origin ${tag}`, { stdio: "inherit" });

console.log(`\n✓ Shipped ${tag}.`);
console.log("  → Release build: https://github.com/mjbeefrags-web/ChillStation/actions/workflows/release.yml");
console.log("  → Installed apps will download it and prompt to restart.\n");
