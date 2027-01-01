# glossary-match

[![CI](https://github.com/kiyohara1021/glossary-match/actions/workflows/ci.yml/badge.svg)](https://github.com/kiyohara1021/glossary-match/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/glossary-match.svg)](https://www.npmjs.com/package/glossary-match)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[日本語](README.ja.md)

**[Try the browser playground →](https://kiyohara1021.github.io/glossary-match/)** — no install, API key, or upload required.

Deterministic, CJK-friendly glossary matching for translation pipelines and LLM prompts.

`glossary-match` finds terms before text reaches an AI model. It does not tokenize Japanese, guess semantic equivalents, or call an API. CJK terms use substring matching, Latin terms use word boundaries, and a shorter occurrence is suppressed when it is fully covered by a longer matched term.

```text
Input: 黒龍討伐戦が始まる

Plain substring search: 黒龍       → Black Dragon
                        黒龍討伐戦 → Black Dragon Hunt

glossary-match:         黒龍討伐戦 → Black Dragon Hunt
```

This avoids contradictory prompt instructions while keeping the result fast, explainable, and independent of any translation provider.

## Features

- CJK-friendly substring matching without morphological dictionaries
- Automatic Latin and numeric word boundaries (`TAC` does not match `attack`)
- Longer terms win: a short term fully inside a longer matched term is dropped
- A short term is still matched where it appears on its own
- NFKC normalization and case-insensitive matching by default
- Per-entry `excludes` for longer words that merely contain a term
- Per-entry `priority` for entries that share a term
- Conflict, suppression, and exclusion explanations
- Glossary linting for duplicate IDs, duplicate aliases, and nested aliases
- Zero runtime dependencies
- TypeScript API and CLI
- Interactive, local-only browser playground

## Install

```bash
npm install glossary-match
```

Node.js 22 or newer is required.

Or run the CLI directly from a checkout:

```bash
npm install
npm run build
node dist/cli.js --help
```

## 30-second quick start

Save this glossary as `glossary.json`:

```json
{
  "entries": [
    {
      "id": "black-dragon",
      "aliases": ["黒龍", "Black Dragon"],
      "translations": { "en": "Black Dragon", "ja": "黒龍" }
    },
    {
      "id": "black-dragon-hunt",
      "aliases": ["黒龍討伐戦", "Black Dragon Hunt"],
      "translations": { "en": "Black Dragon Hunt", "ja": "黒龍討伐戦" },
      "context": "A limited-time game event, not a generic dragon hunt."
    }
  ]
}
```

Match text and print an LLM-ready prompt section:

```bash
npx glossary-match match \
  --glossary glossary.json \
  --text "黒龍討伐戦が始まる" \
  --locale en
```

```text
Terms:
- 黒龍討伐戦 → Black Dragon Hunt
  Context: A limited-time game event, not a generic dragon hunt.
Suppressed: 黒龍 (contained by 黒龍討伐戦)
```

Use `--json` for structured matches, suppressions, conflicts, and normalized offsets. Options also accept `--name=value`; use `--text=--example` when the text itself starts with `--`.

Lint the same glossary with:

```bash
npx glossary-match lint --glossary glossary.json
```

Lint errors produce exit code `1`; warnings alone produce `0`. Invalid CLI usage produces `2`.

## Library API

```ts
import { formatPromptSection, matchGlossary } from "glossary-match";

const result = matchGlossary("黒龍討伐戦の後、黒龍が現れた", glossary);

console.log(result.matches.map(({ entry }) => entry.id));
// ["black-dragon", "black-dragon-hunt"]

console.log(result.suppressed);
// The 黒龍 occurrence inside 黒龍討伐戦 is explained here.

console.log(formatPromptSection(result, "en"));
```

The `start` and `end` fields are UTF-16 offsets into `result.normalizedText`. They intentionally refer to the normalized string because NFKC may change the original string length.

The package is ESM. From CommonJS, `require("glossary-match")` works on Node.js 22.12 or later; use `await import("glossary-match")` on earlier 22.x releases.

### Excluding words that contain a term

CJK terms match as substrings, so `タイル` (tile) also occurs in `スタイル` (style). List such words in `excludes`:

```json
{
  "id": "tile",
  "aliases": ["タイル"],
  "translations": { "en": "Tile" },
  "excludes": ["スタイル"]
}
```

`スタイル` alone no longer matches, while `タイル` elsewhere in the same text still does. Dropped occurrences are listed in `result.excluded`. Excludes apply only to their own entry and follow the same normalization and boundary rules as terms.

### Choosing between entries that share a term

When several entries match exactly the same span, set `priority` on the one to keep. The default is `0`:

```json
{
  "entries": [
    { "id": "officer", "aliases": ["幹部"], "translations": { "en": "Officer" }, "priority": 10 },
    { "id": "executive", "aliases": ["幹部"], "translations": { "en": "Executive" } }
  ]
}
```

`幹部` now matches only `officer`; `executive` is listed in `result.suppressed` with `reason: "lower-priority"`, and its `containedBy` is the occurrence kept instead. If several entries tie for the highest priority, all of them stay and are reported in `conflicts`. Priority never lets a short term beat a longer one, and it does not apply to partial overlaps.

### Matching options

```ts
matchGlossary(text, glossary, {
  normalization: "NFKC",      // NFC, NFD, NFKC, NFKD, or false
  caseSensitive: false,
  includeTranslations: true,   // translated labels may also match input
  boundaryMode: "auto",        // or "substring"
});
```

`boundaryMode: "auto"` applies a boundary only when the first or last character of a term is Latin or numeric. Japanese, Chinese, Korean, and Arabic terms remain eligible for mid-string matches.

### Matching rules

1. Input and glossary terms are normalized with Unicode NFKC and compared case-insensitively by default.
2. Aliases and translation labels are candidates by default. Duplicate normalized candidates within one entry are processed once.
3. CJK, Arabic, and other non-Latin terms are found as literal substrings; glossary content is never interpreted as a regular expression.
4. A Latin or numeric edge must not touch another Unicode Latin or numeric character in `auto` boundary mode.
5. An occurrence fully inside one of its own entry's `excludes` words is dropped before the remaining rules apply.
6. A short occurrence fully contained by a longer occurrence is suppressed. The same short term at another position remains active.
7. Where several entries match exactly the same span, the single entry with the highest `priority` is kept and the others are suppressed.
8. Active occurrences from different entries that share the same span (`kind: "same-span"`) or partly overlap (`kind: "overlap"`, such as `AB` and `BC` in `ABC`) are reported in `conflicts`; neither entry is chosen automatically. Same-span conflicts remain only when the highest priority is tied. An overlap conflict spans every occurrence involved.

All matching is literal and deterministic. `findOccurrences` expects text and terms that have already been normalized, which makes it useful when callers cache normalized glossary terms.

## Lint a glossary

```bash
npx glossary-match lint --glossary glossary.json
```

Nested aliases are warnings, not errors. They may be intentional; the warning makes the runtime preference visible to glossary maintainers.

Aliases shared by several entries are reported as `duplicate-alias` unless `priority` leaves a single winner.

An exclude that contains none of its entry's terms is reported as `ineffective-exclude`.

Translation labels are checked the same way, because matching treats them as aliases by default. Pass `{ includeTranslations: false }` to `lintGlossary` when you match with that option. A translation that repeats one of the entry's own aliases is not reported.

## Why not tokenize Japanese first?

Game names, product names, and other domain terms are often unknown to a general-purpose tokenizer. A tokenizer may split the exact phrase the glossary is supposed to preserve. This package therefore treats explicit aliases as authoritative and resolves overlapping occurrences deterministically.

Semantic paraphrases remain the translation model's responsibility. If the glossary contains `撃退`, it can match `撃退する`, but it will not infer that `追い払う` means something similar.

## What this package does not do

- It does not translate text or connect to OpenAI, DeepL, or another external service.
- It does not tokenize text, perform morphological analysis, or infer synonyms.
- It does not resolve semantic ambiguity. When entries conflict, it chooses a winner only from the `priority` values written in the glossary, never from context.
- It does not read YAML or CSV glossaries; the CLI accepts JSON.
- It does not send text or glossary data over the network and requires no API key.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run check
npm pack --dry-run
```

Node.js 22 or newer is supported. CI runs `npm ci` and `npm run check` on Node.js 22 and 24.

See [CONTRIBUTING.md](CONTRIBUTING.md) before proposing a change. Report suspected vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
