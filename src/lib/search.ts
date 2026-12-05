// 站内搜索的纯函数：分词、命中区间、片段截取与结果排序。
//
// 算法与 website_duan/app/utils/searchSnippet.mjs 保持一致，只是换成了这里的内容模型：
// 索引在构建期由 src/lib/search-index.ts 生成（每篇一篇条目，正文拍平成纯文本 +
// 小节锚点），浏览器只在第一次输入时按分片懒加载（src/lib/search-client.ts），
// 之后所有命中判断与高亮都在本地完成。纯函数便于单测（tests/search.test.ts）。

export interface SearchSection {
  /** 与页面上 <h2 id="..."> 完全一致的锚点 */
  id: string;
  /** 该小节正文在 text 里的字符偏移 */
  start: number;
  /** 小节标题原文；只用于面包屑展示与标题命中，不进正文 */
  h?: string;
}

export interface SearchEntry {
  /** 文章 / 资料标题（原文，展示用） */
  title: string;
  /** 面包屑：文章分类，或资料类型 · 年份 */
  cat?: string;
  /** 结果跳转地址（构建期已算好） */
  href?: string;
  /** 额外参与匹配的元数据（关键词、别名、年份、类型），构建期已归一化 */
  tag?: string;
  /** 正文纯文本：空白已折叠、标题已剔除；保持原大小写，匹配时再小写并缓存 */
  text: string;
  sections: SearchSection[];
}

export type SearchIndexData = Record<string, SearchEntry>;

export interface SnippetSegment {
  text: string;
  hit: boolean;
}

export interface Snippet {
  text: string;
  truncatedStart: boolean;
  truncatedEnd: boolean;
  segments: SnippetSegment[];
}

export interface SearchHit {
  slug: string;
  title: string;
  label: string;
  cat: string;
  href: string;
  /** 命中所在小节的标题文本（面包屑用） */
  sectionLabel: string;
  matchRank: number;
  titleHit: boolean;
  /** 命中所在小节的锚点 id；为空表示跳到页面顶部 */
  headingId: string;
  sectionIndex: number;
  snippet: Snippet | null;
}

export interface SearchOptions {
  /** 最多返回多少条（同一篇可能命中多个小节） */
  limit?: number;
  /** 同一篇最多展开几个命中片段 */
  rowsPerEntry?: number;
}

export const MATCH_TITLE = 0;
export const MATCH_META = 1;
export const MATCH_HEADING = 2;
export const MATCH_CONTENT = 3;

export const DEFAULT_LIMIT = 40;
export const DEFAULT_ROWS_PER_ENTRY = 4;
export const DEFAULT_BEFORE = 90;
export const DEFAULT_AFTER = 120;

/**
 * 查询归一化：小写 + 折叠空白，与索引正文的口径一致。
 */
export function normalizeQuery(value: unknown): string {
  return String(value ?? "")
    .toLocaleLowerCase("zh-CN")
    .trim()
    .replace(/\s+/g, " ");
}

export function queryTokens(value: unknown): string[] {
  const normalized = normalizeQuery(value);
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 用 | 合并所有 token：只取命中位置，不依赖任何正则方言。
 * token 一律先过 normalizeQuery，避免调用方漏了小写而与索引正文对不上。
 */
export function buildMatchRegex(tokens: string[]): RegExp | null {
  const escaped = queryTokens(tokens.join(" ")).map(escapeRegExp);
  if (!escaped.length) {
    return null;
  }
  return new RegExp(escaped.join("|"), "g");
}

/**
 * 收集 [start, end) 命中区间，重叠 / 相邻的合并（英文多词查询不该被切成碎片）。
 */
export function matchRanges(text: string, tokens: string[]): Array<[number, number]> {
  const regex = buildMatchRegex(tokens);
  if (!regex || !text) {
    return [];
  }

  // 只小写、不折叠空白：偏移必须与传入文本一一对应
  const haystack = text.toLocaleLowerCase("zh-CN");

  const ranges: Array<[number, number]> = [];
  for (const match of haystack.matchAll(regex)) {
    if (!match[0].length) {
      continue;
    }

    const start = match.index ?? 0;
    const end = start + match[0].length;
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      ranges.push([start, end]);
    }
  }

  return ranges;
}

/**
 * 取命中点前后的小窗口，并切成「命中 / 非命中」分段（渲染端只用文本插值，不拼 HTML）。
 */
export function buildSnippet(
  text: string,
  ranges: Array<[number, number]>,
  options: { before?: number; after?: number; maxHits?: number } = {}
): Snippet | null {
  if (!text || !ranges.length) {
    return null;
  }

  const before = options.before ?? DEFAULT_BEFORE;
  const after = options.after ?? DEFAULT_AFTER;
  const maxHits = options.maxHits ?? 6;

  const [firstStart, firstEnd] = ranges[0];
  const start = Math.max(0, firstStart - before);
  const end = Math.min(text.length, firstEnd + after);

  const segments: SnippetSegment[] = [];
  let cursor = start;

  for (const [rangeStart, rangeEnd] of ranges.slice(0, maxHits)) {
    if (rangeEnd <= start) {
      continue;
    }
    if (rangeStart >= end) {
      break;
    }

    const hitStart = Math.max(rangeStart, start);
    const hitEnd = Math.min(rangeEnd, end);
    if (hitEnd <= hitStart) {
      continue;
    }

    if (hitStart > cursor) {
      segments.push({ text: text.slice(cursor, hitStart), hit: false });
    }
    segments.push({ text: text.slice(hitStart, hitEnd), hit: true });
    cursor = hitEnd;
  }

  if (cursor < end) {
    segments.push({ text: text.slice(cursor, end), hit: false });
  }
  if (!segments.some((segment) => segment.hit)) {
    return null;
  }

  return {
    text: text.slice(start, end),
    truncatedStart: start > 0,
    truncatedEnd: end < text.length,
    segments
  };
}

/** 给定文本，取首个命中的片段。 */
export function snippetFor(text: string, tokens: string[], options?: { before?: number; after?: number }): Snippet | null {
  return buildSnippet(text, matchRanges(text, tokens), options);
}

/**
 * 命中位置 → 小节下标。sections 已按 start 升序。
 * 命中落在首个标题之前时返回 -1，表示跳页面顶部。
 */
export function sectionIndexAt(entry: Pick<SearchEntry, "sections"> | undefined, position: number): number {
  const sections = entry?.sections ?? [];
  let found = -1;
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].start <= position) {
      found = i;
    } else {
      break;
    }
  }
  return found;
}

/** 正文的小写缓存：索引对象在页面生命周期内不变，只小写一次。 */
const lowerTextCache = new WeakMap<SearchEntry, string>();

function entryTextLower(entry: SearchEntry): string {
  let lower = lowerTextCache.get(entry);
  if (lower === undefined) {
    lower = normalizeQuery(entry.text ?? "");
    lowerTextCache.set(entry, lower);
  }
  return lower;
}

function containsAll(haystack: string, tokens: string[]): boolean {
  return Boolean(haystack) && tokens.every((token) => haystack.includes(token));
}

interface SearchRow {
  slug: string;
  matchRank: number;
  titleHit: boolean;
  headingId: string;
  sectionIndex: number;
  snippet: Snippet | null;
}

/**
 * 标题命中而正文没命中时的片段：「小节标题 + 正文开头」，只标标题里的命中词。
 */
function snippetForHeading(heading: string, chunk: string, tokens: string[]): Snippet | null {
  if (!heading || !queryTokens(tokens.join(" ")).every((token) => normalizeQuery(heading).includes(token))) {
    return null;
  }

  const tail = chunk.slice(0, 80);
  const source = tail ? `${heading} ${tail}` : heading;
  return buildSnippet(source, matchRanges(source, tokens));
}

/**
 * 把某个小节的命中收成一行结果。
 *
 * @param sectionIndex -1 表示「首个标题之前的引言 / 整篇没有小节」
 */
function collectSectionRows(params: {
  slug: string;
  entry: SearchEntry;
  tokens: string[];
  titleHit: boolean;
  metaHit: boolean;
  sectionIndex: number;
  rows: SearchRow[];
}): void {
  const { slug, entry, tokens, titleHit, metaHit, sectionIndex, rows } = params;
  const sections = entry.sections ?? [];
  const text = entry.text ?? "";

  const start = sectionIndex >= 0 ? sections[sectionIndex].start : 0;
  const end = sectionIndex >= 0 && sectionIndex + 1 < sections.length ? sections[sectionIndex + 1].start : text.length;

  const chunk = text.slice(start, end);
  const heading = sectionIndex >= 0 ? sections[sectionIndex].h ?? "" : "";
  const snippet = snippetFor(chunk, tokens) ?? snippetForHeading(heading, chunk, tokens);
  if (!snippet) {
    return;
  }

  // 命中层级：标题 > 关键词等元数据 > 小节标题 > 正文。
  // 同一篇里把所有命中片段都归到它最高的一层，整篇的排序才不会忽前忽后。
  const headingHit = Boolean(heading) && containsAll(normalizeQuery(heading), tokens);
  const matchRank = titleHit ? MATCH_TITLE : metaHit ? MATCH_META : headingHit ? MATCH_HEADING : MATCH_CONTENT;

  rows.push({
    slug,
    matchRank,
    titleHit,
    headingId: sectionIndex >= 0 ? sections[sectionIndex].id : "",
    sectionIndex,
    snippet
  });
}

/**
 * 排序规则：标题命中 < 关键词等元数据 < 小节标题命中 < 正文命中；
 * 同一级保持索引顺序（文章在前、资料在后），所以结果稳定可复现。
 */
export function searchIndex(
  index: SearchIndexData,
  query: unknown,
  options: SearchOptions = {}
): { results: SearchHit[]; total: number } {
  const tokens = queryTokens(query);
  const limit = options.limit ?? DEFAULT_LIMIT;
  const rowsPerEntry = options.rowsPerEntry ?? DEFAULT_ROWS_PER_ENTRY;

  if (!tokens.length) {
    return { results: [], total: 0 };
  }

  const grouped: Array<{ slug: string; rows: SearchRow[] }> = [];

  for (const [slug, entry] of Object.entries(index ?? {})) {
    if (!entry) {
      continue;
    }

    const title = normalizeQuery(entry.title ?? "");
    const titleHit = containsAll(title, tokens);
    const metaHit = containsAll(normalizeQuery(entry.tag ?? ""), tokens);
    const bodyHit = containsAll(entryTextLower(entry), tokens);
    // 小节标题单独存在 sections[].h 里，不参与正文命中，需要单独判定
    const headingHit = (entry.sections ?? []).some((section) => containsAll(normalizeQuery(section.h ?? ""), tokens));

    if (!titleHit && !metaHit && !bodyHit && !headingHit) {
      continue;
    }

    const rows: SearchRow[] = [];
    const sections = entry.sections ?? [];
    const text = entry.text ?? "";

    // 只在正文里逐节找：标题 / 元数据命中由标题行代表，避免同一处命中出现两遍
    for (let i = 0; i < sections.length; i++) {
      collectSectionRows({ slug, entry, tokens, titleHit, metaHit, sectionIndex: i, rows });
      if (rows.length >= rowsPerEntry) {
        break;
      }
    }

    // 首个标题之前也可能有正文命中（引言段）；没有小节的文章整篇都算这里
    if (!rows.some((row) => row.sectionIndex === 0)) {
      collectSectionRows({ slug, entry, tokens, titleHit, metaHit, sectionIndex: -1, rows });
    }

    if (!rows.length && (titleHit || metaHit)) {
      // 只有标题 / 元数据命中：给一条可跳转的结果，片段退化成正文开头
      const opening = text.slice(0, 160);
      rows.push({
        slug,
        matchRank: titleHit ? MATCH_TITLE : MATCH_META,
        titleHit,
        headingId: "",
        sectionIndex: -1,
        snippet: opening
          ? {
              text: opening,
              truncatedStart: false,
              truncatedEnd: text.length > opening.length,
              segments: [{ text: opening, hit: false }]
            }
          : null
      });
    }

    if (!rows.length) {
      continue;
    }

    rows.sort((left, right) => left.matchRank - right.matchRank);
    grouped.push({ slug, rows: rows.slice(0, rowsPerEntry) });
  }

  const ranked = grouped
    .map((group, order) => ({ group, order, rank: Math.min(...group.rows.map((row) => row.matchRank)) }))
    .sort((left, right) => left.rank - right.rank || left.order - right.order)
    .flatMap((item) => item.group.rows);

  const results = ranked.slice(0, limit).map((row): SearchHit => {
    const entry = index[row.slug];
    const title = entry?.title ?? row.slug;
    const section = row.sectionIndex >= 0 ? entry?.sections?.[row.sectionIndex] : undefined;

    return {
      slug: row.slug,
      title,
      label: title,
      cat: entry?.cat ?? "未分类",
      href: entry?.href ?? `/${row.slug}/`,
      sectionLabel: section?.h ?? "",
      matchRank: row.matchRank,
      titleHit: row.titleHit,
      headingId: row.headingId,
      sectionIndex: row.sectionIndex,
      snippet: row.snippet
    };
  });

  return { results, total: ranked.length };
}
