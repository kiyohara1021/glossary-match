import { findOccurrences, normalizeText } from "./normalize.js";
import type {
  ExcludedOccurrence,
  Glossary,
  GlossaryEntry,
  GlossaryMatchResult,
  MatchConflict,
  MatchedEntry,
  MatchOptions,
  SuppressedOccurrence,
  TermOccurrence,
} from "./types.js";

function termsForEntry(entry: GlossaryEntry, options: MatchOptions): string[] {
  const includeTranslations = options.includeTranslations ?? true;
  const candidates = includeTranslations
    ? [...entry.aliases, ...Object.values(entry.translations)]
    : entry.aliases;
  const seen = new Set<string>();

  return candidates.filter((term) => {
    const normalized = normalizeText(term, options);
    if (normalized.length === 0 || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
}

function collectOccurrences(
  normalizedText: string,
  entries: GlossaryEntry[],
  options: MatchOptions,
): TermOccurrence[] {
  return entries.flatMap((entry) =>
    termsForEntry(entry, options).flatMap((term) => {
      const normalizedTerm = normalizeText(term, options);
      return findOccurrences(normalizedText, normalizedTerm, options).map(([start, end]) => ({
        entryId: entry.id,
        term,
        normalizedTerm,
        start,
        end,
      }));
    }),
  );
}

/**
 * Drops occurrences that lie fully inside one of their own entry's `excludes` words. This runs
 * before containment, so an excluded occurrence cannot suppress another entry's match.
 */
function applyExcludes(
  normalizedText: string,
  entries: GlossaryEntry[],
  occurrences: TermOccurrence[],
  options: MatchOptions,
): { kept: TermOccurrence[]; excluded: ExcludedOccurrence[] } {
  const spansByEntry = new Map<string, Array<{ word: string; start: number; end: number }>>();
  for (const entry of entries) {
    if (!entry.excludes?.length) continue;
    const spans = entry.excludes.flatMap((word) =>
      findOccurrences(normalizedText, normalizeText(word, options), options).map(
        ([start, end]) => ({ word, start, end }),
      ),
    );
    if (spans.length > 0) spansByEntry.set(entry.id, spans);
  }

  const kept: TermOccurrence[] = [];
  const excluded: ExcludedOccurrence[] = [];
  for (const occurrence of occurrences) {
    const cover = spansByEntry
      .get(occurrence.entryId)
      ?.find(({ start, end }) => start <= occurrence.start && occurrence.end <= end);
    if (cover) excluded.push({ ...occurrence, excludedBy: cover.word });
    else kept.push(occurrence);
  }

  return { kept, excluded };
}

function suppressContained(occurrences: TermOccurrence[]): {
  active: TermOccurrence[];
  suppressed: SuppressedOccurrence[];
} {
  const active: TermOccurrence[] = [];
  const suppressed: SuppressedOccurrence[] = [];

  for (const occurrence of occurrences) {
    const containers = occurrences
      .filter(
        (other) =>
          other.normalizedTerm.length > occurrence.normalizedTerm.length &&
          other.start <= occurrence.start &&
          occurrence.end <= other.end,
      )
      .sort((a, b) => b.normalizedTerm.length - a.normalizedTerm.length);

    const containedBy = containers[0];
    if (containedBy) {
      suppressed.push({
        ...occurrence,
        reason: "contained-by-longer-term",
        containedBy,
      });
    } else {
      active.push(occurrence);
    }
  }

  return { active, suppressed };
}

/**
 * Keeps the highest-priority entry where several entries match exactly the same span. A tie for
 * the highest priority is left alone, so findConflicts still reports every entry. This looks at
 * spans directly because a partly overlapping neighbour would merge them into one wider conflict.
 */
function resolvePriorities(
  entries: GlossaryEntry[],
  occurrences: TermOccurrence[],
): { active: TermOccurrence[]; suppressed: SuppressedOccurrence[] } {
  const priorities = new Map(entries.map((entry) => [entry.id, entry.priority ?? 0]));
  const priorityOf = ({ entryId }: TermOccurrence): number => priorities.get(entryId) ?? 0;

  const bySpan = new Map<string, TermOccurrence[]>();
  for (const occurrence of occurrences) {
    const span = `${occurrence.start}:${occurrence.end}`;
    const current = bySpan.get(span) ?? [];
    current.push(occurrence);
    bySpan.set(span, current);
  }

  const winners = new Map<TermOccurrence, TermOccurrence>();
  for (const group of bySpan.values()) {
    const highest = Math.max(...group.map(priorityOf));
    const [winner, ...ties] = group.filter((occurrence) => priorityOf(occurrence) === highest);
    if (!winner || ties.length > 0) continue;
    for (const occurrence of group) {
      if (occurrence !== winner) winners.set(occurrence, winner);
    }
  }

  const active: TermOccurrence[] = [];
  const suppressed: SuppressedOccurrence[] = [];
  for (const occurrence of occurrences) {
    const winner = winners.get(occurrence);
    if (winner) {
      suppressed.push({ ...occurrence, reason: "lower-priority", containedBy: winner });
    } else {
      active.push(occurrence);
    }
  }

  return { active, suppressed };
}

function groupMatches(entries: GlossaryEntry[], occurrences: TermOccurrence[]): MatchedEntry[] {
  const byEntry = new Map<string, TermOccurrence[]>();
  for (const occurrence of occurrences) {
    const current = byEntry.get(occurrence.entryId) ?? [];
    current.push(occurrence);
    byEntry.set(occurrence.entryId, current);
  }

  return entries.flatMap((entry) => {
    const entryOccurrences = byEntry.get(entry.id);
    return entryOccurrences ? [{ entry, occurrences: entryOccurrences }] : [];
  });
}

/**
 * Groups active occurrences whose spans overlap and reports groups that involve more than
 * one entry. Like same-span conflicts, partial overlaps are reported, not resolved: the
 * glossary cannot tell which reading of the text is meant.
 */
function findConflicts(occurrences: TermOccurrence[]): MatchConflict[] {
  const sorted = [...occurrences].sort((a, b) => a.start - b.start || a.end - b.end);
  const groups: TermOccurrence[][] = [];
  let groupEnd = -1;
  for (const occurrence of sorted) {
    const current = groups[groups.length - 1];
    if (current && occurrence.start < groupEnd) {
      current.push(occurrence);
      groupEnd = Math.max(groupEnd, occurrence.end);
    } else {
      groups.push([occurrence]);
      groupEnd = occurrence.end;
    }
  }

  return groups.flatMap((items) => {
    if (new Set(items.map((item) => item.entryId)).size < 2) return [];
    const start = Math.min(...items.map((item) => item.start));
    const end = Math.max(...items.map((item) => item.end));
    const sameSpan = items.every((item) => item.start === start && item.end === end);
    // Keep the input order of entries inside a conflict, as before.
    const ordered = occurrences.filter((occurrence) => items.includes(occurrence));
    return [{ kind: sameSpan ? "same-span" : "overlap", start, end, occurrences: ordered }];
  });
}

export function matchGlossary(
  text: string,
  glossary: Glossary | GlossaryEntry[],
  options: MatchOptions = {},
): GlossaryMatchResult {
  const entries = Array.isArray(glossary) ? glossary : glossary.entries;
  const normalizedText = normalizeText(text, options);
  const occurrences = collectOccurrences(normalizedText, entries, options);
  const { kept, excluded } = applyExcludes(normalizedText, entries, occurrences, options);
  const longest = suppressContained(kept);
  const { active, suppressed } = resolvePriorities(entries, longest.active);

  return {
    normalizedText,
    matches: groupMatches(entries, active),
    suppressed: [...longest.suppressed, ...suppressed],
    excluded,
    conflicts: findConflicts(active),
  };
}
