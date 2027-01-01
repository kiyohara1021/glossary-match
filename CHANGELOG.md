# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.1] - 2027-01-02

Documentation only; the library and CLI are unchanged.

### Fixed

- The English README's quick start uses a glossary file you create, instead of one that is not in the npm package, and its sample output matches that glossary.

### Changed

- Clearer wording in the English README, and more natural Japanese in the Japanese README and the playground.

## [0.5.0] - 2027-01-02

### Added

- `priority` on a glossary entry decides between entries that match exactly the same span. The single highest-priority entry is kept; ties are still reported in `conflicts`, and longer terms still win first ([#28](https://github.com/kiyohara1021/glossary-match/issues/28)).
- `suppressed` can now contain occurrences with `reason: "lower-priority"`, whose `containedBy` is the occurrence kept instead. This only happens when a glossary uses `priority`.

### Changed

- `lintGlossary` no longer reports `duplicate-alias` when `priority` leaves a single winner.

## [0.4.0] - 2026-12-23

### Added

- `excludes` on a glossary entry lists longer words that merely contain one of its terms, such as `スタイル` (style) for `タイル` (tile). Occurrences inside them no longer match, and are reported in the new `excluded` array of the result and by the CLI and playground.
- `lintGlossary` warns with `ineffective-exclude` when an exclude contains none of the entry's terms.

### Fixed

- CommonJS projects can load the package with `require("glossary-match")` on Node.js 22.12 or later. It previously failed with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## [0.3.0] - 2026-11-25

### Added

- `MatchConflict.kind` distinguishes `same-span` from `overlap`. Partly overlapping occurrences from different entries (for example `AB` and `BC` in `ABC`) are now reported in `conflicts` instead of being silently kept ([#16](https://github.com/kiyohara1021/glossary-match/issues/16)).

### Fixed

- `lintGlossary` now checks translation labels for `duplicate-alias` and `nested-alias`, because matching treats them as aliases unless `includeTranslations` is false ([#15](https://github.com/kiyohara1021/glossary-match/issues/15)).
- The CLI reads option values by position, so `--text "-h"` is matched as text rather than showing help, and `--flag=value` is accepted ([#17](https://github.com/kiyohara1021/glossary-match/issues/17)).

## [0.2.0] - 2026-11-14

### Removed

- **Breaking:** Node.js 20 support. Node.js 20 reached end of life on 2026-04-30; Node.js 22 or later is now required (`engines.node` is `>=22`).

### Changed

- The package is built with TypeScript 7. The published JavaScript and type declarations keep the same API.

### Added

- npm releases are published from GitHub Actions with Trusted Publishing and provenance.

## [0.1.0] - 2026-08-14

### Added

- Deterministic glossary matching with NFKC normalization, Latin/digit word boundaries, and CJK substring matching.
- Suppression of terms contained in a longer match, and same-span conflict reporting.
- Glossary linting for duplicate IDs, duplicate aliases, and nested aliases.
- Prompt formatting for a target locale, and the `glossary-match` CLI.

[Unreleased]: https://github.com/kiyohara1021/glossary-match/compare/v0.5.1...HEAD
[0.5.1]: https://github.com/kiyohara1021/glossary-match/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/kiyohara1021/glossary-match/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/kiyohara1021/glossary-match/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/kiyohara1021/glossary-match/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kiyohara1021/glossary-match/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/kiyohara1021/glossary-match/releases/tag/v0.1.0
