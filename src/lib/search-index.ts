// 构建期把内容语料拍平成检索索引：
//   text     —— 正文纯文本（空白已折叠；标题不进正文，避免搜小节名切出空片段）
//   sections —— 小节锚点：id 用 src/lib/slug.ts:textToSlug，与页面上
//               render.ts 给 <h2 id="..."> 的 id 完全一致，所以结果能精确跳到小节
//
// 只存「偏移」而不是每节一段文本，是为了不把正文存两遍：浏览器用相邻 start 切出小节。
// 索引不进页面 HTML，由 /search-index/<part>.json 静态端点按分片输出，
// 浏览器第一次输入时才懒加载（见 src/lib/search-client.ts）。

import { remark } from "remark";
import remarkGfm from "remark-gfm";
import type { SiteCorpus } from "./corpus";
import { markdownNodeText } from "./markdown";
import { normalizeQuery, type SearchEntry, type SearchIndexData, type SearchSection } from "./search";
import { planSearchParts, type SearchPartKind } from "./search-parts";
import { textToSlug } from "./slug";
import { sourcePresentation, sourceTypeLabel } from "./source-types";

interface MarkdownNode {
  type: string;
  value?: string;
  alt?: string | null;
  depth?: number;
  children?: MarkdownNode[];
}

/** 站内一篇可检索内容：文章或原始资料。 */
export interface SearchIndexDoc {
  kind: SearchPartKind;
  /** 索引内的唯一键（文章与资料可能同名，所以带前缀） */
  key: string;
  title: string;
  cat: string;
  href: string;
  tag: string;
  body: string;
}

/** 块级容器：继续往里走，不做文本拼接。 */
const BLOCK_CONTAINERS = new Set([
  "root",
  "blockquote",
  "list",
  "listItem",
  "table",
  "tableHead",
  "tableBody",
  "tableRow",
  "footnoteDefinition"
]);

/** 完全不进索引的节点：原始 HTML 与链接定义没有可读正文。 */
const SKIP_TYPES = new Set(["html", "thematicBreak", "definition", "yaml", "toml"]);

const SOURCE_PART_KINDS: Record<string, SearchPartKind> = {
  shareholder: "shareholders",
  speech: "speech",
  "li-lu": "li-lu"
};

interface FlattenState {
  pieces: string[];
  /** 已拼接文本的长度（= pieces.join(" ") 的长度） */
  length: number;
  sections: SearchSection[];
  /** 刚记录、还没等到正文的标题：下一个正文片段出现时补上 start */
  pending: SearchSection[];
}

function inlinePlainText(node: MarkdownNode | undefined): string {
  if (!node) {
    return "";
  }

  switch (node.type) {
    case "text":
    case "inlineCode":
      return node.value ?? "";
    case "image":
    case "imageReference":
      return node.alt ?? "";
    case "break":
      return " ";
    case "html":
      return "";
    default:
      return (node.children ?? []).map(inlinePlainText).join("");
  }
}

/**
 * 语料里有 `**……**他` 这种「加粗后紧跟汉字」的写法，CommonMark 不认，
 * 渲染时由 render.ts 的 remarkLiteralStrongMarkers 修掉；索引正文照同样口径处理，
 * 否则片段里会露出字面量星号。
 */
const LITERAL_STRONG_PATTERN = /\*\*([^*\n]+?)\*\*/g;

function appendPiece(state: FlattenState, raw: string): void {
  const text = raw.replace(LITERAL_STRONG_PATTERN, "$1").replace(/\s+/g, " ").trim();
  if (!text) {
    return;
  }

  // 前一片和这一片之间会有一个空格；小节起点算在这个空格上（与切片口径一致）
  const start = state.pieces.length ? state.length + 1 : 0;
  for (const section of state.pending) {
    section.start = start;
  }
  state.pending = [];

  state.pieces.push(text);
  state.length = start + text.length;
}

function registerHeading(state: FlattenState, node: MarkdownNode): void {
  // 与 render.ts 同口径：标题 id 由标题纯文本 slug 化而来
  const text = markdownNodeText(node).replace(/\s+/g, " ").trim();
  if (!text) {
    return;
  }

  const id = textToSlug(text);
  if (!id) {
    return;
  }

  const section: SearchSection = { id, start: state.length, h: text };
  state.sections.push(section);
  state.pending.push(section);
}

function walkBlocks(node: MarkdownNode | undefined, state: FlattenState): void {
  if (!node) {
    return;
  }

  if (SKIP_TYPES.has(node.type)) {
    return;
  }

  switch (node.type) {
    case "heading":
      registerHeading(state, node);
      return;
    case "paragraph":
    case "tableCell":
      appendPiece(state, inlinePlainText(node));
      return;
    case "code":
      appendPiece(state, node.value ?? "");
      return;
    case "image":
      appendPiece(state, node.alt ?? "");
      return;
    default:
      break;
  }

  if (BLOCK_CONTAINERS.has(node.type)) {
    for (const child of node.children ?? []) {
      walkBlocks(child, state);
    }
    return;
  }

  // 兜底：把不认识的节点当一段行内文本收下，避免整段内容从索引里消失
  appendPiece(state, inlinePlainText(node));
}

/**
 * 把一篇 Markdown 拍平成「纯文本 + 小节锚点」。
 *
 * 两遍构建、不靠累计长度预估偏移：先拆出正文片段与小节边界，
 * 再按 pieces.join(" ") 的真实下标定位每节起点。
 */
export function flattenMarkdownBody(body: string): { text: string; sections: SearchSection[] } {
  const tree = remark().use(remarkGfm).parse(body) as unknown as MarkdownNode;
  const state: FlattenState = { pieces: [], length: 0, sections: [], pending: [] };

  const children = tree.children ?? [];
  // render.ts 会去掉首个 H1（标题），这里也不把它当小节，避免产生指向不存在锚点的结果
  const skipFirstHeading = children[0]?.type === "heading" && children[0].depth === 1;

  for (let i = skipFirstHeading ? 1 : 0; i < children.length; i++) {
    walkBlocks(children[i], state);
  }

  // 文末的标题后面没有正文了：起点收到 text 末尾
  for (const section of state.pending) {
    section.start = state.length;
  }

  return { text: state.pieces.join(" "), sections: state.sections };
}

/** 收集可检索内容（顺序固定：文章按语料顺序，资料按 股东会/演讲/李录 目录顺序）。 */
export function collectSearchIndexDocs(corpus: SiteCorpus): SearchIndexDoc[] {
  const docs: SearchIndexDoc[] = corpus.articles.map((article) => ({
    kind: "articles" as const,
    key: `article/${article.slug}`,
    title: article.title,
    cat: article.category || "未分类",
    href: `/articles/${article.slug}/`,
    tag: normalizeQuery(
      [article.keyword, ...article.aliases, article.category, article.date].filter(Boolean).join(" ")
    ),
    body: article.body
  }));

  for (const source of corpus.sources) {
    if (source.standalone) {
      // 独立文档是 iframe 里的整份 HTML，没有可拍的 Markdown 正文
      continue;
    }

    const kind = SOURCE_PART_KINDS[source.type];
    if (!kind) {
      continue;
    }

    const typeLabel = sourceTypeLabel(source);
    docs.push({
      kind,
      key: `source/${source.slug}`,
      title: source.title,
      cat: [typeLabel, source.year].filter(Boolean).join(" · "),
      href: `/sources/${source.slug}/`,
      tag: normalizeQuery(
        [typeLabel, source.year, sourcePresentation(source).label].filter(Boolean).join(" ")
      ),
      body: source.body
    });
  }

  return docs;
}

/** 分片名单（只读正文长度，不解析 Markdown，页面渲染时调用也足够便宜）。 */
export function searchIndexPartRoutes(corpus: SiteCorpus): string[] {
  const docs = collectSearchIndexDocs(corpus);
  return planSearchParts(docs.map((doc) => ({ kind: doc.kind, chars: doc.body.length }))).routes;
}

/** 索引覆盖的篇数（状态文案用）：正文为空的不计。 */
export function searchIndexDocCount(corpus: SiteCorpus): number {
  return collectSearchIndexDocs(corpus).filter((doc) => doc.body.trim()).length;
}

/** 生成全部分片：{ "articles-1": { 条目键: 条目 }, ... } */
export function buildSearchIndexParts(corpus: SiteCorpus): Record<string, SearchIndexData> {
  const docs = collectSearchIndexDocs(corpus);
  const plan = planSearchParts(docs.map((doc) => ({ kind: doc.kind, chars: doc.body.length })));

  const parts: Record<string, SearchIndexData> = {};
  for (const route of plan.routes) {
    parts[route] = {};
  }

  docs.forEach((doc, index) => {
    if (!doc.body.trim()) {
      return;
    }

    const { text, sections } = flattenMarkdownBody(doc.body);
    if (!text) {
      return;
    }

    const entry: SearchEntry = {
      title: doc.title,
      cat: doc.cat,
      href: doc.href,
      tag: doc.tag,
      text,
      sections
    };
    // 理论上不会撞键（slug 由文件名派生且站内唯一），真撞了也保留先到的那篇
    const part = parts[plan.parts[index]];
    if (part && !part[doc.key]) {
      part[doc.key] = entry;
    }
  });

  return parts;
}
