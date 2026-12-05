// 站内检索索引的分片规则。
//
// 正文合计约 220 万字（UTF-8 约 5.8MB）。单个索引文件首搜要等整份下载完，
// 所以按内容体量切片：浏览器并发拉取，谁先到谁先可检索，分片粒度也更细。
//
// 分片数量按内容自动计算（不维护手写清单），但必须是纯函数：构建期生成索引的
// src/pages/search-index/[part].json.ts 与页面渲染期给客户端的名单都调用它，
// 两边算出完全一致的分片名，客户端才知道去拉哪几个文件。

/** 单个分片的正文目标字符数（中文 UTF-8 约 3 字节/字，即 ~480KB 一片）。 */
export const SEARCH_PART_BUDGET = 160_000;

export type SearchPartKind = "articles" | "shareholders" | "speech" | "li-lu";

/** 分片拉取顺序：先解读文章，再原始资料。 */
const KIND_ORDER: SearchPartKind[] = ["articles", "shareholders", "speech", "li-lu"];

export interface SearchPartItem {
  kind: SearchPartKind;
  /** 该篇正文的字符数，用来均衡切片 */
  chars: number;
}

export interface SearchPartPlan {
  /** 与 items 一一对应的分片名（例如 "articles-2"） */
  parts: string[];
  /** 客户端要拉的分片名，按拉取优先级排序 */
  routes: string[];
}

function partLabel(kind: SearchPartKind, index: number): string {
  return `${kind}-${index}`;
}

/**
 * 把条目按「类型 + 顺序」均匀切成若干片。
 *
 * 同一类型内部按条数目标切分而不是按字符贪心，避免最后一片只剩一篇；
 * 单篇特别大时该片会超预算，这是可接受的（总比把一篇拆成两半好）。
 */
export function planSearchParts(items: SearchPartItem[]): SearchPartPlan {
  const parts: string[] = new Array(items.length).fill("");
  const routes: string[] = [];

  for (const kind of KIND_ORDER) {
    const indices: number[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === kind) {
        indices.push(i);
      }
    }
    if (!indices.length) {
      continue;
    }

    const chars = indices.reduce((total, index) => total + Math.max(1, items[index].chars), 0);
    const partCount = Math.max(1, Math.ceil(chars / SEARCH_PART_BUDGET));
    const target = chars / partCount;

    let index = 1;
    let filled = 0;
    for (const itemIndex of indices) {
      if (index < partCount && filled >= target) {
        index += 1;
        filled = 0;
      }

      const part = partLabel(kind, index);
      parts[itemIndex] = part;
      if (!routes.includes(part)) {
        routes.push(part);
      }
      filled += Math.max(1, items[itemIndex].chars);
    }
  }

  return { parts, routes };
}
