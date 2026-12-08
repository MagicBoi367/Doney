import type { ReactNode } from 'react';

export function normalizeVietnameseSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase();
}

export function includesNormalizedVi(
  haystack: string | undefined | null,
  normalizedQuery: string,
): boolean {
  if (!normalizedQuery) return true;
  if (!haystack) return false;
  return normalizeVietnameseSearch(haystack).includes(normalizedQuery);
}

const COMBINING_DIACRITIC_RE = /^[\u0300-\u036f]+$/;

/**
 * Highlights all non-overlapping occurrences of `rawQuery` inside `text`,
 * ignoring case and Vietnamese diacritics (e.g. "nguyen" highlights "Nguyễn",
 * "toan" highlights "Toán").
 */
export function highlightNormalizedViMatch(
  text: string,
  rawQuery: string,
): ReactNode {
  const normQuery = normalizeVietnameseSearch(rawQuery);
  if (!normQuery || !text) return text;

  const chars = Array.from(text);
  let normStr = '';
  const normToOrigIdx: number[] = [];

  for (let i = 0; i < chars.length; i++) {
    const piece = chars[i]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    for (let k = 0; k < piece.length; k++) {
      normStr += piece[k];
      normToOrigIdx.push(i);
    }
  }

  if (!normStr) return text;

  const ranges: Array<[number, number]> = [];
  let cursor = 0;
  while (cursor <= normStr.length - normQuery.length) {
    const foundAt = normStr.indexOf(normQuery, cursor);
    if (foundAt === -1) break;
    const origStart = normToOrigIdx[foundAt];
    let origEnd = normToOrigIdx[foundAt + normQuery.length - 1];
    while (
      origEnd + 1 < chars.length &&
      COMBINING_DIACRITIC_RE.test(chars[origEnd + 1])
    ) {
      origEnd += 1;
    }
    ranges.push([origStart, origEnd]);
    cursor = foundAt + normQuery.length;
  }

  if (ranges.length === 0) return text;

  const nodes: ReactNode[] = [];
  let prevOrig = 0;
  ranges.forEach(([start, end], idx) => {
    if (start > prevOrig) {
      nodes.push(chars.slice(prevOrig, start).join(''));
    }
    nodes.push(
      <mark
        key={`hl_${idx}_${start}`}
        className="rounded-xs bg-amber-200/85 px-0.5 font-semibold text-slate-950 dark:bg-amber-400/30 dark:text-amber-100"
      >
        {chars.slice(start, end + 1).join('')}
      </mark>,
    );
    prevOrig = end + 1;
  });

  if (prevOrig < chars.length) {
    nodes.push(chars.slice(prevOrig).join(''));
  }

  return <>{nodes}</>;
}
