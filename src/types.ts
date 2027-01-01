export type NormalizationForm = "NFC" | "NFD" | "NFKC" | "NFKD" | false;

export interface GlossaryEntry {
  id: string;
  aliases: string[];
  translations: Record<string, string>;
  context?: string;
  /**
   * Longer words that merely contain one of this entry's terms, e.g. "スタイル" (style) for
   * "タイル" (tile). An occurrence fully inside one of them is not a match for this entry.
   */
  excludes?: string[];
  /**
   * Decides between entries that match exactly the same span: the entry with the highest priority
   * is kept when no other entry ties with it. Defaults to 0. It never beats a longer term.
   */
  priority?: number;
}

export interface Glossary {
  entries: GlossaryEntry[];
}

export interface MatchOptions {
  /** Unicode normalization applied before matching. Defaults to NFKC. */
  normalization?: NormalizationForm;
  /** Preserve case while matching. Defaults to false. */
  caseSensitive?: boolean;
  /** Also treat translated labels as input aliases. Defaults to true. */
  includeTranslations?: boolean;
  /** Apply Latin/digit word boundaries, or match every term as a substring. */
  boundaryMode?: "auto" | "substring";
}

export interface TermOccurrence {
  entryId: string;
  term: string;
  normalizedTerm: string;
  /** UTF-16 offset in normalizedText. */
  start: number;
  /** Exclusive UTF-16 offset in normalizedText. */
  end: number;
}

export interface SuppressedOccurrence extends TermOccurrence {
  /**
   * `contained-by-longer-term`: a longer term covers this occurrence.
   * `lower-priority`: an entry with a higher `priority` matches the same span.
   */
  reason: "contained-by-longer-term" | "lower-priority";
  /** The occurrence kept instead. For `lower-priority` it has the same span. */
  containedBy: TermOccurrence;
}

export interface ExcludedOccurrence extends TermOccurrence {
  /** The entry's `excludes` word that covers this occurrence. */
  excludedBy: string;
}

export interface MatchedEntry {
  entry: GlossaryEntry;
  occurrences: TermOccurrence[];
}

export interface MatchConflict {
  /**
   * `same-span`: different entries match exactly the same text.
   * `overlap`: occurrences from different entries partly overlap, e.g. "AB" and "BC" in "ABC".
   */
  kind: "same-span" | "overlap";
  /** For `overlap`, the span covering every occurrence in the conflict. */
  start: number;
  end: number;
  occurrences: TermOccurrence[];
}

export interface GlossaryMatchResult {
  normalizedText: string;
  matches: MatchedEntry[];
  suppressed: SuppressedOccurrence[];
  /** Occurrences dropped by an entry's `excludes`. */
  excluded: ExcludedOccurrence[];
  conflicts: MatchConflict[];
}

export type LintSeverity = "error" | "warning";

export interface LintIssue {
  severity: LintSeverity;
  code:
    | "duplicate-entry-id"
    | "empty-entry-id"
    | "empty-alias"
    | "missing-alias"
    | "duplicate-alias"
    | "nested-alias"
    | "ineffective-exclude";
  message: string;
  entryIds: string[];
  terms?: string[];
}
