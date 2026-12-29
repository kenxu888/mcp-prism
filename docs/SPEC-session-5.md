# Session 5 Spec — Cross-Platform Standalone / Node 26 SEA Packager & Release Workflow

## Goal
Build the zero-third-party-runtime-dependency cross-platform release packaging toolchain (`scripts/**`) and GitHub Actions Release pipeline (`.github/workflows/release.yml`) for **mcp-prism**, producing downloadable Windows, macOS (ARM64 + Intel), Linux, and tiny cross-platform portable packages out of the box!

## Hard Constraints
- **Scope**: ONLY create/edit files inside `scripts/**` and `.github/workflows/release.yml`. Do NOT modify `packages/**`, `apps/**`, or root `package.json` (scripts `build:standalone`, `package:portable`, `package:sea`, `test:release` are already wired in root `package.json`!).
- **Zero third-party runtime dependencies**: Only Node.js built-ins (`node:*`) and devDependency `typescript`.
- **Security & Hygiene**: Validate ZIP entry paths against traversal, never write realistic credentials or strong-copyleft license abbreviations.

## Deliverables

### 1. `scripts/zip.mjs`
- Deterministic pure-Node ZIP generator using native `zlib.crc32` (when available, with 256-entry lookup table fallback) and balanced `zlib.deflateRawSync(data, { level: 6 })`.
- Sets Unix file mode bits (`0o100755` for executables / `.command` / `.sh` scripts, `0o100644` for regular files) in central directory external attributes so macOS/Linux users keep `+x` permissions even when archives are built on Windows.

### 2. `scripts/build-standalone.mjs`
- Recursively collects `packages/core/src/**/*.ts` and `packages/cli/src/**/*.ts` (excluding `.d.ts` and `cli/bin.ts`), transpiles to CommonJS via TypeScript Compiler API with AST `require` -> `__load` linking (preserving `node:*` built-ins).
- Embeds `apps/web/dist/{index.html,styles.css,app.js}` into `globalThis.__MCP_PRISM_WEB_ASSETS__` before invoking `Promise.resolve(__load("cli/cli.js").runCli(process.argv.slice(2), ...))`.
- Writes `dist/release/mcp-prism.cjs` with pure LF line endings and NO shebang (Node SEA compatible).
- Note: Because Session 2 (`packages/cli`) is running in parallel in another worktree, `build-standalone.mjs` MUST work dynamically with whatever `.ts` files exist in `packages/cli/src` (and gracefully export `buildStandalone({ outDir })` so `tests/release-packaging.test.ts` tests building cleanly even on the scaffold placeholder or full CLI!).

### 3. `scripts/package-release.mjs`
- Reads `expectedVersion` dynamically from root `package.json` (NEVER hardcode version!).
- Always calls `buildStandalone({ outDir })` fresh on every packaging run.
- `--target portable`: packages `dist/release/mcp-prism-portable.zip` containing `mcp-prism-portable/` with:
  - `mcp-prism.cjs`
  - `mcp-prism.cmd` (Windows CLI wrapper)
  - `Start-Workbench.bat` (Windows double-click `ui` launcher with `chcp 65001 >nul`)
  - `mcp-prism` (POSIX CLI wrapper, `0o100755`)
  - `Start-Workbench.command` (macOS double-click Finder `ui` launcher, `0o100755`)
  - `start-workbench.sh` (Linux `ui` launcher, `0o100755`)
  - Bilingual `README.txt`
- `--target sea`:
  - Checks `node --help` for `--build-sea` (Node 26+); throws clear actionable guidance if run locally on older Node.
  - Supports `--platform-id win-x64|macos-arm64|macos-x64|linux-x64`.
  - Runs `node --build-sea sea-config.json` (`disableExperimentalSEAWarning: true`, `useCodeCache: false`).
  - On `darwin`: runs `codesign --force --sign - <binary>`.
  - Runs smoke test (`--version` matching `expectedVersion` + `rules --format json`) BEFORE archiving (skip if CLI is placeholder or `--skip-smoke`).
  - Packages native binary + matching double-click launcher (`Start-Workbench.bat` / `Start-Workbench.command` / `start-workbench.sh`) + bilingual `README.txt` (including exact ASCII dot `xattr -dr com.apple.quarantine .` for macOS!) into `.zip` (Windows) or `.tar.gz` (macOS/Linux).
- Windows sandbox EPERM fd-stdio fallback inside `runProcess` helper.

### 4. `scripts/checksums.mjs`
- Computes sorted SHA-256 checksums for all `.zip` and `.tar.gz` archives in target directory and writes `SHA256SUMS.txt` (`<hex>  <filename>\n`).

### 5. `.github/workflows/release.yml`
- Triggers on `push: tags: ["v*"]` and `workflow_dispatch`.
- Permissions: `contents: write`.
- `build-native` matrix (`node-version: 26`, `fail-fast: false`):
  - `{ os: windows-latest, target: win-x64, ext: zip }`
  - `{ os: macos-latest, target: macos-arm64, ext: tar.gz }` (macOS 26 Apple Silicon pool!)
  - `{ os: macos-15-intel, target: macos-x64, ext: tar.gz }`
  - `{ os: ubuntu-latest, target: linux-x64, ext: tar.gz }`
- `build-portable` (`ubuntu-latest`, `node-version: 22`): builds `mcp-prism-portable.zip`.
- `publish` (`needs: [build-native, build-portable]`, `if: startsWith(github.ref, 'refs/tags/v')`): downloads all 5 artifacts, runs `node scripts/checksums.mjs release-assets`, creates or updates the GitHub Release via `gh release create` / `gh release upload --clobber`.

### 6. `scripts/vitest.config.mjs`, `scripts/run-release-tests.mjs`, `scripts/tests/release-packaging.test.ts`
- Tests ZIP creation, CRC32 validation, Unix `0o100755` executable mode preservation, path traversal rejection, `checksums.mjs` determinism, `package-release.mjs` dynamic version & portable archive structure (mocking web assets in temp dir if `apps/web/dist` isn't built yet so tests pass in isolated worktree AND full merged repo!), and `.github/workflows/release.yml` platform/asset assertions.

All commands must pass:
- `npm run test:release`
