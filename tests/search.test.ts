import { describe, expect, it } from "vitest";
import {
  MATCH_CONTENT,
  MATCH_HEADING,
  MATCH_META,
  MATCH_TITLE,
  buildSnippet,
  matchRanges,
  normalizeQuery,
  queryTokens,
  searchIndex,
  sectionIndexAt,
  snippetFor,
  type SearchIndexData
} from "../src/lib/search";

function fixtureIndex(): SearchIndexData {
  return {
    "article/moat": {
      title: "护城河：宽且不断变宽的护城河",
      cat: "投资原则",
      href: "/articles/moat/",
      tag: "护城河 投资原则",
      text: "开头没有命中。 正文里提到护城河与生意质量。",
      sections: []
    },
    "article/brand": {
      title: "品牌忠诚",
      cat: "公司案例",
      href: "/articles/brand/",
      tag: "可口可乐 品牌",
      text: "这篇正文没有那个词。",
      sections: []
    },
    "article/conditioning": {
      title: "巴甫洛夫联想",
      cat: "人性偏误",
      href: "/articles/conditioning/",
      tag: "",
      text: "开头。 这里是正文。",
      sections: [{ id: "五-跨学科透镜", start: 4, h: "五、跨学科透镜：从生理学到品牌护城河" }]
    },
    "article/geico": {
      title: "GEICO：回到优秀老本行",
      cat: "公司案例",
      href: "/articles/geico/",
      tag: "GEICO 政府雇员保险",
      text: "GEICO 是保险主业，GEICO 请了很好的人。",
      sections: []
    },
    "source/letter-1977": {
      title: "1977年 蓝筹印花致股东信",
      cat: "股东会与股东信 · 1977",
      href: "/sources/letter-1977/",
      tag: "股东会与股东信 1977 原文",
      text: "Blue Chip 的生意质量。",
      sections: []
    }
  };
}

describe("normalizeQuery / queryTokens", () => {
  it("小写并折叠空白，空输入得到空串", () => {
    expect(normalizeQuery("  GEICO   保险 ")).toBe("geico 保险");
    expect(normalizeQuery(undefined)).toBe("");
    expect(queryTokens("GEICO  保险")).toEqual(["geico", "保险"]);
    expect(queryTokens("   ")).toEqual([]);
  });
});

describe("matchRanges", () => {
  it("大小写不敏感并合并相邻 / 重叠区间", () => {
    expect(matchRanges("Hello hello HELLO", ["hello"])).toEqual([
      [0, 5],
      [6, 11],
      [12, 17]
    ]);
    expect(matchRanges("abcabc", ["abc"])).toEqual([[0, 6]]);
    expect(matchRanges("GEICO 保险", ["geico"])).toEqual([[0, 5]]);
  });

  it("没有查询词或文本时返回空数组", () => {
    expect(matchRanges("正文", [])).toEqual([]);
    expect(matchRanges("", ["正文"])).toEqual([]);
  });
});

describe("buildSnippet / snippetFor", () => {
  const text = `${"前面的铺垫。".repeat(20)}护城河${"后面的展开。".repeat(20)}`;

  it("切出命中窗口并标出命中分段", () => {
    const snippet = buildSnippet(text, matchRanges(text, ["护城河"]), { before: 6, after: 6 });
    expect(snippet).not.toBeNull();
    expect(snippet!.segments.filter((segment) => segment.hit).map((segment) => segment.text)).toEqual(["护城河"]);
    expect(snippet!.segments.map((segment) => segment.text).join("")).toBe(snippet!.text);
    expect(snippet!.truncatedStart).toBe(true);
    expect(snippet!.truncatedEnd).toBe(true);
  });

  it("文本没有命中时返回 null", () => {
    expect(snippetFor("正文里没有这个词", ["护城河"])).toBeNull();
    expect(buildSnippet("正文", [])).toBeNull();
  });

  it("最多标出 maxHits 段命中", () => {
    const repeated = "护城河 ".repeat(10);
    const snippet = buildSnippet(repeated, matchRanges(repeated, ["护城河"]), { maxHits: 2, before: 0, after: 100 });
    expect(snippet!.segments.filter((segment) => segment.hit)).toHaveLength(2);
  });
});

describe("sectionIndexAt", () => {
  const entry = {
    text: "0123456789",
    sections: [
      { id: "a", start: 0 },
      { id: "b", start: 3 },
      { id: "c", start: 8 }
    ]
  };

  it("命中位置落在哪个小节", () => {
    expect(sectionIndexAt(entry, 0)).toBe(0);
    expect(sectionIndexAt(entry, 2)).toBe(0);
    expect(sectionIndexAt(entry, 3)).toBe(1);
    expect(sectionIndexAt(entry, 9)).toBe(2);
  });

  it("没有小节时返回 -1", () => {
    expect(sectionIndexAt({ sections: [] }, 0)).toBe(-1);
    expect(sectionIndexAt(undefined, 0)).toBe(-1);
  });
});

describe("searchIndex 排序与片段", () => {
  it("标题命中排在小节命中与正文命中之前", () => {
    const { results, total } = searchIndex(fixtureIndex(), "护城河");

    expect(total).toBe(2);
    expect(results.map((hit) => hit.label)).toEqual(["护城河：宽且不断变宽的护城河", "巴甫洛夫联想"]);
    expect(results[0].matchRank).toBe(MATCH_TITLE);
    expect(results[1].matchRank).toBe(MATCH_HEADING);
  });

  it("关键词等元数据命中也能搜到，并给出页面开头的片段", () => {
    const { results, total } = searchIndex(fixtureIndex(), "可口可乐");

    expect(total).toBe(1);
    expect(results[0].label).toBe("品牌忠诚");
    expect(results[0].matchRank).toBe(MATCH_META);
    expect(results[0].snippet?.text).toBe("这篇正文没有那个词。");
    expect(results[0].href).toBe("/articles/brand/");
  });

  it("资料按年份匹配，跳转地址与面包屑来自构建期元数据", () => {
    const { results } = searchIndex(fixtureIndex(), "1977");

    expect(results[0].label).toBe("1977年 蓝筹印花致股东信");
    expect(results[0].href).toBe("/sources/letter-1977/");
    expect(results[0].cat).toBe("股东会与股东信 · 1977");
    expect(results[0].headingId).toBe("");
  });

  it("命中片段保留原文大小写", () => {
    const { results } = searchIndex(fixtureIndex(), "geico");

    expect(results[0].label).toBe("GEICO：回到优秀老本行");
    const marks = results[0].snippet?.segments.filter((segment) => segment.hit).map((segment) => segment.text);
    expect(marks).toEqual(["GEICO", "GEICO"]);
  });

  it("多词查询要求全部命中（AND）", () => {
    const { results, total } = searchIndex(fixtureIndex(), "护城河 生意质量");

    expect(total).toBe(1);
    expect(results[0].label).toBe("护城河：宽且不断变宽的护城河");
  });

  it("小节命中的结果带锚点与小节标题", () => {
    const { results } = searchIndex(fixtureIndex(), "护城河");
    const headingHit = results.find((hit) => hit.label === "巴甫洛夫联想");

    expect(headingHit?.headingId).toBe("五-跨学科透镜");
    expect(headingHit?.sectionLabel).toBe("五、跨学科透镜：从生理学到品牌护城河");
    expect(headingHit?.cat).toBe("人性偏误");
  });

  it("limit 只截断展示条数，total 仍是全部命中数", () => {
    const { results, total } = searchIndex(fixtureIndex(), "护城河", { limit: 1 });

    expect(results).toHaveLength(1);
    expect(total).toBe(2);
  });

  it("正文命中排在标题 / 元数据之后", () => {
    const { results } = searchIndex(fixtureIndex(), "生意质量");

    expect(results.map((hit) => hit.slug)).toEqual(["article/moat", "source/letter-1977"]);
    expect(results.every((hit) => hit.matchRank === MATCH_CONTENT)).toBe(true);
  });

  it("空查询与无命中都返回空结果", () => {
    expect(searchIndex(fixtureIndex(), "  ")).toEqual({ results: [], total: 0 });
    expect(searchIndex(fixtureIndex(), "这个词站里没有")).toEqual({ results: [], total: 0 });
    expect(searchIndex({}, "护城河")).toEqual({ results: [], total: 0 });
  });
});
