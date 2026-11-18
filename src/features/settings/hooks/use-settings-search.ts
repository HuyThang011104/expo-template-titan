/**
 * Settings hub search (S1).
 *
 * Pure filter + memo hook. Sections keep their shape; rows matching the
 * query (title/subtitle/keywords, case-insensitive) stay, empty sections
 * drop. Empty query returns the input reference (no copy, no filter cost).
 */

import { useMemo } from "react";

export type SettingsSearchableRow = {
  searchKey: string;
  title: string;
  subtitle?: string;
  keywords?: string;
};

export type SettingsSearchableSection<R extends SettingsSearchableRow> = {
  id: string;
  label: string;
  hint?: string;
  rows: R[];
};

function matches(row: SettingsSearchableRow, query: string): boolean {
  const haystack = `${row.title} ${row.subtitle ?? ""} ${row.keywords ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .every((part) => haystack.includes(part));
}

export function filterSettingsSections<R extends SettingsSearchableRow>(
  sections: SettingsSearchableSection<R>[],
  query: string,
): SettingsSearchableSection<R>[] {
  if (query.trim().length === 0) return sections;
  const filtered = sections
    .map((section) => ({ ...section, rows: section.rows.filter((row) => matches(row, query)) }))
    .filter((section) => section.rows.length > 0);
  return filtered;
}

export function useSettingsSearch<R extends SettingsSearchableRow>(
  sections: SettingsSearchableSection<R>[],
  query: string,
): SettingsSearchableSection<R>[] {
  return useMemo(() => filterSettingsSections(sections, query), [sections, query]);
}
