import { findOccurrences, normalizeText } from "./normalize.js";
import type { Glossary, GlossaryEntry, LintIssue, MatchOptions } from "./types.js";

interface AliasOwner {
  entry: GlossaryEntry;
  term: string;
  normalized: string;
  /** Set when the term is a translation label rather than an alias. */
  locale?: string;
}

/** The longer side of a nested-alias message: just the term for an alias, as before. */
function containerLabel(owner: AliasOwner): string {
  return owner.locale === undefined ? `"${owner.term}"` : `translation "${owner.term}" (${owner.locale})`;
}

function describe(owner: AliasOwner): string {
  return owner.locale === undefined
    ? `Alias "${owner.term}"`
    : `Translation "${owner.term}" (${owner.locale})`;
}

export function lintGlossary(
  glossary: Glossary | GlossaryEntry[],
  options: MatchOptions = {},
): LintIssue[] {
  const entries = Array.isArray(glossary) ? glossary : glossary.entries;
  // matchGlossary treats translation labels as aliases unless told otherwise, so lint does too.
  const includeTranslations = options.includeTranslations ?? true;
  const issues: LintIssue[] = [];
  const ids = new Map<string, number>();
  const owners: AliasOwner[] = [];

  for (const entry of entries) {
    if (entry.id.trim().length === 0) {
      issues.push({ severity: "error", code: "empty-entry-id", message: "Entry id is empty.", entryIds: [entry.id] });
    }

    ids.set(entry.id, (ids.get(entry.id) ?? 0) + 1);

    if (entry.aliases.length === 0) {
      issues.push({
        severity: "error",
        code: "missing-alias",
        message: `Entry "${entry.id}" has no aliases.`,
        entryIds: [entry.id],
      });
    }

    const seen = new Set<string>();
    for (const term of entry.aliases) {
      const normalized = normalizeText(term, options);
      if (normalized.trim().length === 0) {
        issues.push({
          severity: "error",
          code: "empty-alias",
          message: `Entry "${entry.id}" contains an empty alias.`,
          entryIds: [entry.id],
        });
      } else {
        owners.push({ entry, term, normalized });
        seen.add(normalized);
      }
    }

    const translations = includeTranslations ? Object.entries(entry.translations) : [];
    for (const [locale, term] of translations) {
      const normalized = normalizeText(term, options);
      // A translation that repeats one of the entry's own terms is matched once, like in matchGlossary.
      if (normalized.trim().length === 0 || seen.has(normalized)) continue;
      owners.push({ entry, term, normalized, locale });
      seen.add(normalized);
    }

    for (const word of entry.excludes ?? []) {
      const normalized = normalizeText(word, options);
      if ([...seen].some((term) => findOccurrences(normalized, term, options).length > 0)) continue;
      issues.push({
        severity: "warning",
        code: "ineffective-exclude",
        message: `Exclude "${word}" of entry "${entry.id}" does not contain any of the entry's terms, so it has no effect.`,
        entryIds: [entry.id],
        terms: [word],
      });
    }
  }

  for (const [id, count] of ids) {
    if (count > 1) {
      issues.push({
        severity: "error",
        code: "duplicate-entry-id",
        message: `Entry id "${id}" is used ${count} times.`,
        entryIds: [id],
      });
    }
  }

  const byAlias = new Map<string, AliasOwner[]>();
  for (const owner of owners) {
    const current = byAlias.get(owner.normalized) ?? [];
    current.push(owner);
    byAlias.set(owner.normalized, current);
  }

  for (const group of byAlias.values()) {
    const entryIds = [...new Set(group.map(({ entry }) => entry.id))];
    const priorities = group.map(({ entry }) => entry.priority ?? 0);
    const highest = Math.max(...priorities);
    // Matching picks the single highest-priority entry, so a duplicate with one is intentional.
    const resolved = priorities.filter((priority) => priority === highest).length === 1;
    if (entryIds.length > 1 && !resolved) {
      issues.push({
        severity: "warning",
        code: "duplicate-alias",
        message: group.some(({ locale }) => locale !== undefined)
          ? `${group.map(describe).join(", ")} belong to different entries (${entryIds.join(", ")}). Translations are matched as aliases unless includeTranslations is false.`
          : `Alias "${group[0]?.term ?? ""}" belongs to multiple entries: ${entryIds.join(", ")}.`,
        entryIds,
        terms: [...new Set(group.map(({ term }) => term))],
      });
    }
  }

  const nestedKeys = new Set<string>();
  for (const shorter of owners) {
    for (const longer of owners) {
      if (
        shorter.entry.id === longer.entry.id ||
        shorter.normalized.length >= longer.normalized.length ||
        !longer.normalized.includes(shorter.normalized)
      ) {
        continue;
      }

      const key = `${shorter.entry.id}\0${longer.entry.id}\0${shorter.normalized}\0${longer.normalized}`;
      if (nestedKeys.has(key)) continue;
      nestedKeys.add(key);
      issues.push({
        severity: "warning",
        code: "nested-alias",
        message: `${describe(shorter)} is contained in ${containerLabel(longer)} from another entry. Runtime matching will prefer the longer occurrence.`,
        entryIds: [shorter.entry.id, longer.entry.id],
        terms: [shorter.term, longer.term],
      });
    }
  }

  return issues;
}
