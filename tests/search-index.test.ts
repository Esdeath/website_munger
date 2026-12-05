import { describe, expect, it } from "vitest";
import {
  buildSearchIndexParts,
  collectSearchIndexDocs,
  flattenMarkdownBody,
  searchIndexDocCount,
  searchIndexPartRoutes
} from "../src/lib/search-index";
import { planSearchParts, SEARCH_PART_BUDGET } from "../src/lib/search-parts";
import { loadSiteCorpus, type KnowledgeArticle, type OriginalSource, type SiteCorpus } from "../src/lib/corpus";

function makeArticle(overrides: Partial<KnowledgeArticle> & { slug: string }): KnowledgeArticle {
  return {
    slug: overrides.slug,
    filePath: `articles/${overrides.slug}.md`,
    title: overrides.title ?? overrides.slug,
    keyword: overrides.keyword ?? overrides.slug,
    aliases: overrides.aliases ?? [],
    category: overrides.category ?? "未分类",
    quoteCount: overrides.quoteCount ?? 0,
    sources: overrides.sources ?? [],
    date: overrides.date,
    excerpt: overrides.excerpt ?? "",
    body: overrides.body ?? "",
    headings: overrides.headings ?? []
  };
}

function makeSource(overrides: Partial<OriginalSource> & { slug: string; type: OriginalSource["type"] }): OriginalSource {
  return {
    slug: overrides.slug,
    filePath: overrides.filePath ?? `shareholders/${overrides.slug}.md`,
    title: overrides.title ?? overrides.slug,
    type: overrides.type,
    year: overrides.year ?? "未标明",
    excerpt: overrides.excerpt ?? "",
    body: overrides.body ?? "",
    headings: overrides.headings ?? [],
    standalone: overrides.standalone,
    sourceKind: overrides.sourceKind
  };
}

describe("flattenMarkdownBody", () => {
  it("拍平正文并记录小节锚点与小节起点", () => {
    const { text, sections } = flattenMarkdownBody(
      "# 标题\n\n引言一段。\n\n## 一、护城河\n\n正文提到护城河。\n\n### 小节\n\n更多内容。"
    );

    expect(text).toBe("引言一段。 正文提到护城河。 更多内容。");
    expect(sections).toEqual([
      { id: "一-护城河", start: text.indexOf("正文提到护城河。"), h: "一、护城河" },
      { id: "小节", start: text.indexOf("更多内容。"), h: "小节" }
    ]);
  });

  it("小节起点把分隔空格算进小节范围，切片不会丢字", () => {
    const { text, sections } = flattenMarkdownBody("## 一、开头\n\n第一段。\n\n## 二、结尾\n\n第二段。");

    expect(text).toBe("第一段。 第二段。");
    expect(text.slice(sections[0].start, sections[1].start)).toBe("第一段。 ");
    expect(text.slice(sections[1].start)).toBe("第二段。");
  });

  it("去掉首个 H1，不把它当小节；后面的 H1 仍保留为小节", () => {
    const single = flattenMarkdownBody("# 页面标题\n\n正文。");
    expect(single.text).toBe("正文。");
    expect(single.sections).toEqual([]);

    const second = flattenMarkdownBody("# 页面标题\n\n# 另一个标题\n\n正文。");
    expect(second.text).toBe("正文。");
    expect(second.sections).toEqual([{ id: "另一个标题", start: 0, h: "另一个标题" }]);
  });

  it("同一个段落里的加粗不会插空格，块与块之间才分开", () => {
    const { text } = flattenMarkdownBody("我们**必须**理性。\n\n下一段。");
    expect(text).toBe("我们必须理性。 下一段。");
  });

  it("渲染层会修掉的字面量星号在索引正文里同样不出现", () => {
    const { text } = flattenMarkdownBody("**1994年，南加州大学演讲。**他面对一群年轻人。");
    expect(text).toBe("1994年，南加州大学演讲。他面对一群年轻人。");
  });

  it("列表与表格按块拼接，行内图片保留 alt 文本，原始 HTML 跳过", () => {
    expect(flattenMarkdownBody("- 甲\n- 乙").text).toBe("甲 乙");
    expect(flattenMarkdownBody("| 甲 | 乙 |\n| --- | --- |\n| 丙 | 丁 |").text).toBe("甲 乙 丙 丁");
    expect(flattenMarkdownBody("![示意图](/x.png)").text).toBe("示意图");
    expect(flattenMarkdownBody("<div>不要进索引</div>\n\n正文。").text).toBe("正文。");
  });

  it("代码块正文也进索引", () => {
    expect(flattenMarkdownBody("```js\nconst a = 1\n```").text).toBe("const a = 1");
  });

  it("标题里的强调符号不出现在锚点上", () => {
    const { sections } = flattenMarkdownBody("## **致我们的股东**\n\n正文。");
    expect(sections).toEqual([{ id: "致我们的股东", start: 0, h: "致我们的股东" }]);
  });
});

describe("planSearchParts", () => {
  it("按类型分开命名，并按体量切成多片", () => {
    const plan = planSearchParts([
      { kind: "articles", chars: 100_000 },
      { kind: "articles", chars: 100_000 },
      { kind: "articles", chars: 100_000 }
    ]);

    expect(plan.parts).toEqual(["articles-1", "articles-1", "articles-2"]);
    expect(plan.routes).toEqual(["articles-1", "articles-2"]);
  });

  it("不同类型不混片，路由按文章、股东信、演讲、李录排序", () => {
    const plan = planSearchParts([
      { kind: "speech", chars: 10 },
      { kind: "articles", chars: 10 },
      { kind: "shareholders", chars: 10 }
    ]);

    expect(plan.parts).toEqual(["speech-1", "articles-1", "shareholders-1"]);
    expect(plan.routes).toEqual(["articles-1", "shareholders-1", "speech-1"]);
  });

  it("单片内体量远小于预算时不再切片", () => {
    const plan = planSearchParts([{ kind: "articles", chars: SEARCH_PART_BUDGET - 1 }]);
    expect(plan.routes).toEqual(["articles-1"]);
  });

  it("没有内容时没有分片", () => {
    expect(planSearchParts([])).toEqual({ parts: [], routes: [] });
  });
});

describe("buildSearchIndexParts", () => {
  function fixtureCorpus(): SiteCorpus {
    return {
      articles: [
        makeArticle({
          slug: "护城河-宽且不断变宽的护城河",
          title: "护城河：宽且不断变宽的护城河",
          keyword: "护城河",
          category: "投资原则",
          aliases: ["护城"],
          body: "# 护城河：宽且不断变宽的护城河\n\n## 一、定义\n\n正文提到护城河。"
        })
      ],
      sources: [
        makeSource({
          slug: "1977年-蓝筹印花致股东信",
          title: "1977年 蓝筹印花致股东信",
          type: "shareholder",
          year: "1977",
          body: "# 1977年 蓝筹印花致股东信\n\n### 致我们的股东\n\nBlue Chip 的净收益。"
        }),
        makeSource({
          slug: "seeking-wisdom-中文版",
          title: "探索智慧：从达尔文到芒格",
          type: "speech",
          year: "2003",
          body: "",
          standalone: true
        })
      ]
    };
  }

  it("按内容类型分片，条目带标题、面包屑、跳转地址与关键词", () => {
    const corpus = fixtureCorpus();
    const parts = buildSearchIndexParts(corpus);

    expect(Object.keys(parts).sort()).toEqual(["articles-1", "shareholders-1"]);
    expect(parts["articles-1"]["article/护城河-宽且不断变宽的护城河"]).toEqual({
      title: "护城河：宽且不断变宽的护城河",
      cat: "投资原则",
      href: "/articles/护城河-宽且不断变宽的护城河/",
      tag: "护城河 护城 投资原则",
      text: "正文提到护城河。",
      sections: [{ id: "一-定义", start: 0, h: "一、定义" }]
    });

    const source = parts["shareholders-1"]["source/1977年-蓝筹印花致股东信"];
    expect(source.title).toBe("1977年 蓝筹印花致股东信");
    expect(source.cat).toBe("股东会与股东信 · 1977");
    expect(source.href).toBe("/sources/1977年-蓝筹印花致股东信/");
    expect(source.text).toBe("Blue Chip 的净收益。");
    expect(source.sections).toEqual([{ id: "致我们的股东", start: 0, h: "致我们的股东" }]);
  });

  it("独立文档（iframe 挂载）不进索引，分片名单与索引键一致", () => {
    const corpus = fixtureCorpus();
    const parts = buildSearchIndexParts(corpus);

    expect(searchIndexPartRoutes(corpus)).toEqual(Object.keys(parts));
    expect(searchIndexDocCount(corpus)).toBe(2);
    expect(Object.values(parts).flatMap((part) => Object.keys(part))).toHaveLength(2);
  });

  it("只有提示语、正文拍平后为空的内容不会生成条目", () => {
    const corpus: SiteCorpus = {
      articles: [makeArticle({ slug: "empty", body: "   \n\n" })],
      sources: []
    };

    const parts = buildSearchIndexParts(corpus);
    expect(parts["articles-1"]).toEqual({});
    expect(searchIndexDocCount(corpus)).toBe(0);
  });
});

describe("真实语料的检索索引", () => {
  const corpus = loadSiteCorpus();
  const docs = collectSearchIndexDocs(corpus);
  const parts = buildSearchIndexParts(corpus);
  const entries = Object.values(parts).flatMap((part) => Object.values(part));

  it("每篇文章与每份资料恰好进一次索引，分片覆盖完整", () => {
    const keys = Object.values(parts).flatMap((part) => Object.keys(part));

    expect(new Set(keys).size).toBe(keys.length);
    expect(entries).toHaveLength(searchIndexDocCount(corpus));
    expect(keys).toHaveLength(docs.filter((doc) => doc.body.trim()).length);
    expect(Object.keys(parts)).toEqual(searchIndexPartRoutes(corpus));
  });

  it("小节锚点是小节标题的 slug，偏移都落在正文范围内", () => {
    for (const entry of entries) {
      let previous = 0;
      for (const section of entry.sections) {
        expect(section.id.length).toBeGreaterThan(0);
        expect(section.start).toBeGreaterThanOrEqual(previous);
        expect(section.start).toBeLessThanOrEqual(entry.text.length);
        previous = section.start;
      }
    }
  });

  it("文章与资料都有可跳转地址，正文不为空", () => {
    for (const entry of entries) {
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.text.length).toBeGreaterThan(0);
      expect(entry.href).toMatch(/^\/(articles|sources)\/.+\/$/);
    }
  });
});
