# upmath-mcp — Changelog

All notable changes to the UpMath MCP server. Format follows
[Keep a Changelog](https://keepachangelog.com/); reverse chronological (latest first).

---

## 2026-09-03 - CI now exercises the NODE runtime, not just Bun

- Every CI step ran through `bun run` while `setup-node` was installed and never invoked,
  so the production runtime was never exercised. Measured across the workspace: 13 of 14
  sampled repos had this shape.
- Added a Node smoke step that imports the shipped entry (`./server.js`) under Node and fails on a
  throw, a syntax error, or an unresolvable import. A server that self-starts on import
  passes after 5s, because starting without crashing is the signal.
- **Proven failure-capable before adoption**, on librarian-mcp: corrupt artifact -> exit 1;
  missing dependency -> exit 1; good artifact -> exit 0. The missing-dependency case is the
  class that forced six repos to revert during the Bun migration.
- Smoke verified locally against this repo's built artifact before the step was added.

## [Unreleased]

### Security

- Lockfile refresh clears the high and critical advisories reported by `bun audit` (10 packages incl. cross-spawn, fast-uri, proxy-addr, zod). No dependency range and no source file changed; the committed plugin bundle is rebuilt from the updated lockfile.

### Changed

- **The bundle content check runs on every CI OS.** The `Bundle content check` step in `.github/workflows/ci.yml` no longer gates on `windows-latest`, so the Ubuntu leg also compares the committed `bundle/index.mjs` with a fresh build.

### Added

- **`renovate.json`: self-hosted Renovate config for dev dependencies only.** Renovate opens dependency-update pull requests for the bun-managed root, which Dependabot cannot update. This repository commits a build bundle that Renovate cannot rebuild, so runtime, optional and peer dependencies, the `overrides` and `resolutions` pins, and the lock file stay with a human: those dependency types are disabled and lock file maintenance is off. The bundler and the dev dependencies that the source imports (`esbuild`) are also left to a human. A security alert on a runtime dependency opens no pull request. The config sets no day or hour limit: the start time of the Renovate run is the only schedule. At most one pull request is open, and at most one new pull request opens per hour. Non-major `devDependencies` updates form one group. The `github-actions` manager is off (Dependabot owns it), and `engines` and `packageManager` are never bumped.
- **CI now proves the committed `bundle/index.mjs` equals a fresh build.** `scripts/check-bundle-content.mjs`
  (`bun run check:bundle-content`) rebuilds into a temp folder and compares bytes; `bundle/index.mjs -text`
  in `.gitattributes` stops Windows line-ending conversion; the Windows CI leg runs the check.

### Fixed

- **Removed the dead root `bun` Dependabot entry.** No dependency-update ecosystem works on a
  Bun-managed root right now: `bun` fails with "Unsupported bun.lock 'lockfileVersion' 2" and `npm`
  aborts during file fetching with "npm_and_yarn ecosystem cannot update bun.lock". Each error
  recommends the other. Measured fleet-wide 2026-10-01: 19 dead updater jobs. The entry was failing
  weekly and proposing nothing, so it was removed and the reason recorded in `dependabot.yml`.
  Security alerts are unaffected; automated remediation is what stops. `github-actions` updates
  continue.

### Changed

- **Migrated to TypeScript on Bun.** The 1373-line `server.js` becomes `src/index.ts`,
  compiled by `tsc` to `dist/`. TypeScript 7.0.2, Bun 1.4.2, Node >= 24 runtime.
  `bin` and `main` move to `dist/index.js`, and `prepublishOnly` builds it.

  The conversion was driven by `tsc --strict` rather than a rewrite: 58 type errors,
  fixed one class at a time, so behaviour is preserved by construction. What the type
  checker actually found, beyond missing annotations: `parseInt(process.env[name])`
  where the value can be `undefined`; a `renderCache.delete(keys().next().value)` that
  is `undefined` on an empty map; `ydata.split(",")[i]` indexed without a bounds
  check; and eleven `catch (err)` sites reading `.message` off an `unknown` throw,
  which renders as "undefined" for anything that is not an `Error`.

- **`scripts/bundle.mjs` now bundles `src/index.ts` directly.** esbuild compiles the
  TypeScript itself, so bundling does not depend on `bun run build` having run first
  -- one less ordering rule to get wrong.

- **The smoke test moved to `scripts/smoke.mjs` and now drives the BUILT artifact**
  (`dist/index.js`) instead of the source, so a packaging fault has somewhere to fail.
  `bun run test` builds first, then runs it.

- **CI no longer uses `--if-present` on every stage.** That flag succeeds silently
  when a script is missing, so a renamed script yields a green run that checked
  nothing. Bun also moves to 1.4.2 there, and the Node runtime smoke now imports
  `./dist/index.js`.

### Security (2026-08-03)

- `@hono/node-server` 1.19.x -> 2.0.12 (medium, needs 2.0.5), via
  `@modelcontextprotocol/sdk` 1.29.0 -> 1.30.0.

The hono fix required an indirection: the MCP SDK pinned `@hono/node-server`
to `^1.19.9`, so no in-range update could reach 2.x. SDK 1.30.0 widened that
to `^1.19.9 || ^2.0.5` and is itself inside the existing SDK range, so the
fix is lock-only — no manifest change.


### Fixed

- **The `upmath` skill's YAML frontmatter did not parse, so Claude Code logged a load error for
  this plugin on every startup.** `description:` was an *unquoted* YAML scalar containing `": "`
  (`… Triggers: "render this equation/TikZ/circuit" …`) plus embedded double quotes. YAML reads an
  unquoted scalar with `": "` in it as a nested mapping, so the entire frontmatter block failed:
  `Failed to parse YAML frontmatter in skills/upmath/SKILL.md: YAML Parse error: Unexpected token`.
  The description is now a single-quoted scalar (single quotes, because the value itself contains
  double quotes). Verified against Claude Code's own loader (`claude --debug-file`): the warning is
  gone. **Lesson for any future SKILL.md: a description containing a colon-space must be quoted.**

### Added

- **Windows CI leg.** CI ran on `ubuntu-latest` only — but Windows is the *production*
  platform for this MCP server (it runs on the user's Windows box), so CI had never once
  tested the OS the server actually ships on. The `build` job now runs a
  `[ubuntu-latest, windows-latest]` matrix.

---

## [2.1.0] - 2026-07-11

### Added
- **Retry with exponential backoff** for 429/5xx and network errors (`UPMATH_RETRIES`, default 3; `UPMATH_RETRY_BASE_MS`, default 1000), plus a **politeness throttle** between API requests (`UPMATH_MIN_INTERVAL_MS`, default 100ms) — closes the TODO about rate limiting on the public i.upmath.me.
- **Session-wide render cache** (bounded, 500 entries): identical LaTeX+format is fetched once per server session, so every tool benefits — re-running `render_paper` on an edited document only re-renders changed equations. `render_batch_cached` now uses the shared cache.
- **URL size guard**: expressions whose encoded GET URL exceeds ~8k chars fail fast with a clear message instead of a cryptic server error.
- **`.claude-plugin/marketplace.json`** — the repo is now its own plugin marketplace: `/plugin marketplace add danielsimonjr/upmath-mcp` + `/plugin install upmath-mcp@upmath`.
- **Portable network-free smoke test** (`npm test`, wired into CI): MCP handshake, tools/list count, and every tool that works offline, using a temp-dir fixture. Set `UPMATH_TEST_NETWORK=1` to also hit the live API. Replaces the old test script that was hardcoded to local Windows paths.
- README: plugin install instructions, configuration/env-var table, and a full tool-parameter reference for all 16 tools (closes the "document the 10 undocumented tools" TODO).

### Fixed
- **Hanging requests**: the HTTP timeout was configured but never handled, so a stalled UpMath request hung the tool forever. Timeouts now destroy the request and surface a clear error; non-200 responses include the response body's text in the error message.
- **HTML injection in generated pages**: `title`, `author`, `render_diff` labels, and `render_parameter_grid` param names/values are now HTML-escaped.
- `render_diagram_template` accepts `params` as a real object (or a JSON string) and reports JSON parse errors instead of silently falling back to defaults.
- `render_batch` reports the actual success count (`N/M`) instead of claiming all equations rendered when some failed.

### Changed
- Plugin manifest (`plugin.json`) now carries author, homepage, repository, license, and keywords.

---

## [2.0.x plugin packaging] - 2026-07-09

### Added
- **Packaged as a Claude Code plugin** (`e784c0b`, 2026-07-09): `.claude-plugin/plugin.json`, `.mcp.json` (`${CLAUDE_PLUGIN_ROOT}/bundle/index.mjs`), and a committed self-contained `bundle/index.mjs` (esbuild-bundled `server.js` + `@modelcontextprotocol/sdk` + `zod`, node20 ESM) so the plugin runs with no `node_modules` at the plugin root. Added `scripts/bundle.mjs` + `npm run bundle`, matching the sibling `*-mcp` plugins.
- **Companion `upmath` skill** (`skills/upmath/SKILL.md`): a playbook for all 16 tools and the UpMath round-trip, flagging the `render_paper` `useUpmath: true` requirement for the Beyond the Bat publish workflow (which mandates UpMath server-side SVG over KaTeX).
- Registered in the `local-marketplace` (source: this repo's GitHub URL) and enabled in user `settings.json`. Activate with `/plugin marketplace update local-marketplace` + `/reload-plugins`.

### Fixed
- **README tool table corrected from 6 tools to the actual 16.** The server had grown (`render_paper`, `scan_document_math`, `validate_equations`, `render_batch_cached`, `render_equation_sheet`, `render_parameter_grid`, `render_diff`, `list_diagram_templates`, `render_diagram_template`, `build_notation_table`) while the README still listed only the original 6.

### Changed
- `@modelcontextprotocol/sdk` 1.27.1 → 1.29.0, `zod` 4.3.6 → 4.4.3, and dev `esbuild` → 0.28.1 (Dependabot #11 / #12 / #13). `bundle/index.mjs` was rebuilt against SDK 1.29.0 and smoke-tested through the MCP initialize/tools-list handshake (all 16 tools returned).

> Not yet end-to-end verified: `render_paper`'s output has not been diffed against a real *manual* UpMath HTML — see `TODO.md` before relying on it for a publish.

---

## [2.0.0] - 2026-03-23

### Added
- Document intelligence, diagram templates, and interactive exploration tools, bringing the server to **16 tools** total (`9f3b0c4`).

## [1.0.0] - 2026-03-22

### Added
- Initial UpMath MCP server: LaTeX / TikZ / equation rendering to SVG/PNG via the [i.upmath.me](https://i.upmath.me) API, with no local TeX installation (`adef17c`). Added `render_paper` for full-document rendering (`fa39d34`).
