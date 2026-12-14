# Versioning & Release Policy

**Waypoint** adheres to [Semantic Versioning 2.0.0](https://semver.org/) (`MAJOR.MINOR.PATCH[-PRERELEASE][+BUILD]`).

---

## 1. Public API Surface

For Semantic Versioning purposes, Waypoint's public API consists of:

1. **Workspace & Document Formats:**
   - Workspace directory layout and logical paths (`src/paths.ts`).
   - Zod-validated schemas in `src/core/config/` (`AppConfig`, `WorkspaceConfig`, `ThemeConfig`, `CategoryMetadata`) and portable `workspace-bundle` JSON exports.
   - Task Markdown structure (`## Notes`, `## Checklist`, `## Timeline`) and agent Markdown frontmatter.
2. **Programmatic & Network Interfaces:**
   - CLI commands, subcommands, and flags (`src/cli.ts`).
   - Local HTTP API endpoints (`src/api/`) and Cloud Workspace Server protocol (`src/cloud-server/`).
   - Core port interfaces (`src/core/ports.ts`) and domain facades (`PipelineService`, `AppService`).
3. **Base-App Customization Contracts:**
   - `APP_META` (`frontend/src/config/appMeta.ts`), `AiProviderRuntime`, `ThemeStorageAdapter`, `ChatSessionAdapter`, and `Ui*` component props/slots documented in [Base App Customization Guide](./base-app-customization.md).

---

## 2. Increment Rules

- **MAJOR (`X.0.0`):** Backward-incompatible changes to any part of the Public API above (e.g., breaking schema migrations without automatic fallback, removing CLI flags or API endpoints, or breaking base-app adapter signatures).
- **MINOR (`x.Y.0`):** Backward-compatible new features, UI views, optional config fields, new CLI flags/endpoints, or marking existing public APIs as deprecated.
- **PATCH (`x.y.Z`):** Backward-compatible bug fixes, performance improvements, documentation updates, and internal refactors.
- **Pre-releases (`X.Y.Z-alpha.1`, `X.Y.Z-rc.1`):** Unstable preview releases prior to `X.Y.Z`. Pre-release identifiers follow SemVer §9 (ASCII alphanumerics and hyphens, no leading zeroes on numeric identifiers).

---

## 3. Deprecations & Release Immutability

- **Deprecations (SemVer §7):** Public APIs, config fields, or CLI options scheduled for removal are marked deprecated in at least one `MINOR` release before being removed in a `MAJOR` release.
- **Immutability (SemVer §3):** Once a version is released and tagged, its contents are never modified. Any fix—including correcting an accidental breaking change in a `MINOR` or `PATCH` release—is shipped as a new version.

---

## 4. Tagging & Manifest Sync

- **Version strings vs. Git tags:** Package manifests and `CHANGELOG.md` use bare SemVer strings (`1.1.0`), while Git tags use a `v` prefix (`v1.1.0`), per the SemVer FAQ.
- **Synced manifests:** All four manifests must always match:
  - `package.json`
  - `frontend/package.json`
  - `src-tauri/tauri.conf.json`
  - `src-tauri/Cargo.toml`

---

## 5. Release Checklist & Scripts

1. Document notable changes under `## [Unreleased]` in [CHANGELOG.md](../CHANGELOG.md).
2. Verify all manifests and changelog entries are in sync:
   ```sh
   npm run version:check
   ```
3. Bump the version (`patch`, `minor`, `major`, `prepatch`, `preminor`, `premajor`, `prerelease`, or explicit SemVer):
   ```sh
   npm run bump -- minor --dry-run
   npm run bump -- minor --tag
   ```
   - `scripts/bump-version.mjs` updates all four manifests, promotes `## [Unreleased]` in `CHANGELOG.md` to `## [X.Y.Z] - YYYY-MM-DD`, runs `npm install` to sync `package-lock.json`, optionally builds release artifacts, and (with `--tag`) creates the release commit and annotated `vX.Y.Z` Git tag.
4. Run `npm run typecheck`, `npm test`, and `npm run version:check`, then push the commit and tag (`git push && git push --tags`).
