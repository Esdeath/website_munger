import { describe, expect, it } from "vitest";
import { TOPICS } from "../src/content/site";
import { loadSiteCorpus, type KnowledgeArticle, type OriginalSource } from "../src/lib/corpus";
import {
  articlesForTopic,
  buildSourceArticleMap,
  compareArticlesForDisplay,
  keywordLinksForArticles,
  mentionedArticlesForSource,
  relatedArticles,
  sameYearSources,
  sourceLabelMatchesTitle,
  sourcesForArticle
} from "../src/lib/relations";

const articles = [
  {
    slug: "能力圈-知道自己不知道什么",
    filePath: "articles/能力圈-知道自己不知道什么.md",
    title: "能力圈:知道自己不知道什么",
    keyword: "能力圈",
    aliases: [],
    category: "投资原则",
    quoteCount: 16,
    sources: ["每日期刊股东会讲话(2017)"],
    excerpt: "知道边界，比拥有能力更重要。",
    body: "",
    headings: []
  },
  {
    slug: "护城河-宽且不断变宽的护城河",
    filePath: "articles/护城河-宽且不断变宽的护城河.md",
    title: "护城河:宽且不断变宽的护城河",
    keyword: "护城河",
    aliases: [],
    category: "投资原则",
    quoteCount: 18,
    sources: ["西科金融股东会讲话(2002)"],
    excerpt: "最深的护城河，是每天都在变宽的那条。",
    body: "",
    headings: []
  },
  {
    slug: "多元思维模型-把知识挂上格栅",
    filePath: "articles/多元思维模型-把知识挂上格栅.md",
    title: "多元思维模型:把知识挂上格栅",
    keyword: "多元思维模型",
    aliases: [],
    category: "思维方法",
    quoteCount: 17,
    sources: ["每日期刊股东会讲话(2017)"],
    excerpt: "手里只有一把锤子，看什么都像钉子。",
    body: "",
    headings: []
  }
] satisfies KnowledgeArticle[];

const sources = [
  {
    slug: "2017年-每日期刊股东会讲话",
    filePath: "shareholders/2017年 每日期刊股东会讲话.md",
    title: "2017年 每日期刊股东会讲话",
    type: "shareholder",
    year: "2017",
    excerpt: "",
    body: "",
    headings: []
  },
  {
    slug: "2002年-西科金融股东会讲话",
    filePath: "shareholders/2002年 西科金融股东会讲话.md",
    title: "2002年 西科金融股东会讲话",
    type: "shareholder",
    year: "2002",
    excerpt: "",
    body: "",
    headings: []
  }
] satisfies OriginalSource[];

describe("articlesForTopic", () => {
  it("keeps the topic list aligned to the articles frontmatter categories", () => {
    expect(TOPICS.map((topic) => topic.title)).toEqual([
      "投资原则",
      "思维模型讲义",
      "人性偏误",
      "品格处世",
      "常引用人物",
      "重点公司深读",
      "行业与公司对照",
      "学科体系",
      "宏观警示"
    ]);
  });

  it("keeps the final 12-part thinking-model lecture curriculum", () => {
    const lectures = loadSiteCorpus().articles
      .filter((article) => article.category === "思维模型讲义")
      .sort(compareArticlesForDisplay);

    expect(TOPICS.some((topic) => topic.title === "思维方法")).toBe(false);
    expect(lectures.map(({ order, title }) => [order, title])).toEqual([
      [1, "思维模型讲义01：多元思维模型与跨学科智慧"],
      [2, "思维模型讲义02：概率、赔率与投资判断"],
      [3, "思维模型讲义03：会计是商业语言，不是商业真相"],
      [4, "思维模型讲义04：硬科学思维，安全边际、后备系统与临界点"],
      [5, "思维模型讲义05：生物学思维，把经济看成生态系统"],
      [6, "思维模型讲义06：误判心理学，激励、社会认同与条件反射"],
      [7, "思维模型讲义07：规模效应，优势如何增强，组织如何变蠢"],
      [8, "思维模型讲义08：竞争与技术，行业利润最终归谁"],
      [9, "思维模型讲义09：合奏效应，多个模型如何共同作用"],
      [10, "思维模型讲义10：逆向思维与检查清单"],
      [11, "思维模型讲义11：客观、理性与常识"],
      [12, "思维模型讲义12：终身学习，让模型持续更新"]
    ]);
    expect(lectures.every((article) => /^思维模型讲义\d{2}：[^：]+$/.test(article.title))).toBe(true);
  });

  it("groups articles into a topic by their exact category", () => {
    const topic = TOPICS.find((item) => item.slug === "investment-principles");
    expect(topic).toBeDefined();
    expect(articlesForTopic(articles, topic!).map((article) => article.keyword)).toEqual(["护城河", "能力圈"]);
  });

  it("uses frontmatter order before quote count when order is present", () => {
    const ordered = [
      { ...articles[0], title: "思维模型讲义02:数学不是公式而是判断力", keyword: "数学", category: "思维模型讲义", quoteCount: 20, order: 2 },
      { ...articles[1], title: "思维模型讲义01:为什么不能只拿一把锤子", keyword: "铁锤", category: "思维模型讲义", quoteCount: 16, order: 1 }
    ];

    expect([...ordered].sort(compareArticlesForDisplay).map((article) => article.title)).toEqual([
      "思维模型讲义01:为什么不能只拿一把锤子",
      "思维模型讲义02:数学不是公式而是判断力"
    ]);
  });

  it("does not fold macro warning articles into investment principles", () => {
    const macro = {
      slug: "利率-资产价格的重力",
      filePath: "articles/利率-资产价格的重力.md",
      title: "利率:资产价格的重力",
      keyword: "利率",
      aliases: [],
      category: "宏观警示",
      quoteCount: 20,
      sources: [],
      excerpt: "",
      body: "",
      headings: []
    } satisfies KnowledgeArticle;
    const investment = TOPICS.find((item) => item.slug === "investment-principles")!;
    const macroWarning = TOPICS.find((item) => item.slug === "macro-warnings")!;

    expect(articlesForTopic([macro], investment)).toEqual([]);
    expect(articlesForTopic([macro], macroWarning).map((article) => article.keyword)).toEqual(["利率"]);
  });

  it("does not double-count an article in a topic it merely keyword-matches", () => {
    const coke = {
      slug: "可口可乐-定价权的复利机器",
      filePath: "articles/可口可乐-定价权的复利机器.md",
      title: "可口可乐:定价权的复利机器",
      keyword: "可口可乐",
      aliases: [],
      category: "重点公司深读",
      quoteCount: 22,
      sources: [],
      excerpt: "",
      body: "",
      headings: []
    } satisfies KnowledgeArticle;
    const investment = TOPICS.find((item) => item.slug === "investment-principles")!;
    const business = TOPICS.find((item) => item.slug === "company-cases")!;
    expect(articlesForTopic([coke], investment)).toEqual([]);
    expect(articlesForTopic([coke], business).map((article) => article.keyword)).toEqual(["可口可乐"]);
  });
});

describe("sourceLabelMatchesTitle", () => {
  it("ignores bracket, dash and colon variants in citation labels", () => {
    expect(sourceLabelMatchesTitle("2018年〈红周刊〉独家对话", "查理芒格：2018年《红周刊》独家对话")).toBe(true);
    expect(sourceLabelMatchesTitle("2023年〈与查理·芒格的对话〉", "查理芒格：2023年《与查理·芒格的对话》")).toBe(true);
    expect(sourceLabelMatchesTitle("2019年华尔街日报6小时专访", "查理芒格：2019年 华尔街日报6小时专访")).toBe(true);
    expect(sourceLabelMatchesTitle("2023年Acquired首次长篇播客采访", "查理芒格：2023年《Acquired》首次长篇播客采访")).toBe(true);
  });
});

describe("sourcesForArticle", () => {
  it("matches source labels to source titles", () => {
    expect(sourcesForArticle(articles[0], sources).map((source) => source.title)).toEqual([
      "2017年 每日期刊股东会讲话"
    ]);
  });
});

describe("buildSourceArticleMap", () => {
  it("maps original sources back to articles", () => {
    const map = buildSourceArticleMap(articles, sources);
    expect(map.get("2017年-每日期刊股东会讲话")?.map((article) => article.keyword)).toEqual([
      "能力圈",
      "多元思维模型"
    ]);
  });
});

describe("mentionedArticlesForSource", () => {
  it("matches aliases while returning one article", () => {
    const lecture = {
      ...articles[2],
      keyword: "多元思维模型",
      aliases: ["铁锤人综合症", "跨学科智慧"],
      category: "思维模型讲义"
    } satisfies KnowledgeArticle;
    const source = { ...sources[0], body: "铁锤人综合症与跨学科智慧" } satisfies OriginalSource;

    expect(mentionedArticlesForSource(source, [lecture])).toEqual([lecture]);
  });

  it("matches body keywords and keeps one stable article per keyword", () => {
    const source = {
      ...sources[0],
      body: "这篇原文讨论能力圈、护城河，也提到未登记概念。"
    } satisfies OriginalSource;
    const duplicateAbilityCircle = {
      ...articles[0],
      slug: "思维模型讲义-能力圈",
      filePath: "articles/思维模型讲义-能力圈.md",
      title: "思维模型讲义:能力圈",
      category: "思维模型讲义",
      quoteCount: 20,
      order: 1
    } satisfies KnowledgeArticle;

    expect(
      mentionedArticlesForSource(source, [
        articles[0],
        articles[1],
        articles[2],
        duplicateAbilityCircle
      ]).map((article) => [article.keyword, article.slug])
    ).toEqual([
      ["能力圈", "思维模型讲义-能力圈"],
      ["护城河", "护城河-宽且不断变宽的护城河"]
    ]);
  });

  it("keeps body mentions separate from frontmatter source citations", () => {
    const source = {
      ...sources[0],
      title: "没有被引用的李录演讲",
      body: "能力圈"
    } satisfies OriginalSource;

    expect(buildSourceArticleMap([articles[0]], [source]).get(source.slug)).toEqual([]);
    expect(mentionedArticlesForSource(source, [articles[0]]).map((article) => article.keyword)).toEqual([
      "能力圈"
    ]);
  });

  it("returns the umbrella article and live specialists for their own primary terms", () => {
    const lecture = {
      ...articles[2],
      slug: "思维模型讲义06-误判心理学",
      title: "思维模型讲义06：误判心理学",
      keyword: "误判心理学",
      aliases: ["激励机制", "社会认同", "巴甫洛夫联想"],
      category: "思维模型讲义",
      order: 6
    } satisfies KnowledgeArticle;
    const specialists = [
      {
        ...articles[0],
        slug: "激励机制-永远别低估它的力量",
        title: "激励机制：永远别低估它的力量",
        keyword: "激励机制"
      },
      {
        ...articles[0],
        slug: "社会认同-别人都这么做的危险",
        title: "社会认同：别人都这么做的危险",
        keyword: "社会认同"
      },
      {
        ...articles[0],
        slug: "巴甫洛夫联想-被铃声驯服的心智",
        title: "巴甫洛夫联想：被铃声驯服的心智",
        keyword: "巴甫洛夫联想"
      }
    ] satisfies KnowledgeArticle[];
    const source = {
      ...sources[0],
      body: "误判心理学会同时检查激励机制、社会认同和巴甫洛夫联想。"
    } satisfies OriginalSource;

    const matches = mentionedArticlesForSource(source, [lecture, ...specialists]);

    expect(matches).toHaveLength(4);
    expect(matches.map((article) => article.keyword)).toEqual(
      expect.arrayContaining(["误判心理学", "激励机制", "社会认同", "巴甫洛夫联想"])
    );
  });
});

describe("keywordLinksForArticles", () => {
  it("gives an exact primary keyword precedence over another article alias", () => {
    const lecture = {
      ...articles[2],
      slug: "思维模型讲义06-误判心理学",
      keyword: "误判心理学",
      aliases: ["激励机制"],
      order: 6
    } satisfies KnowledgeArticle;
    const specialist = {
      ...articles[0],
      slug: "激励机制-永远别低估它的力量",
      keyword: "激励机制"
    } satisfies KnowledgeArticle;

    expect(
      keywordLinksForArticles([lecture, specialist]).find((link) => link.keyword === "激励机制")
    ).toEqual({
      keyword: "激励机制",
      href: "/articles/激励机制-永远别低估它的力量/"
    });
  });

  it("uses the stable display-order winner for duplicate primary keywords", () => {
    const later = {
      ...articles[0],
      slug: "能力圈-后显示",
      title: "思维模型讲义02：能力圈",
      order: 2
    } satisfies KnowledgeArticle;
    const earlier = {
      ...articles[0],
      slug: "能力圈-先显示",
      title: "思维模型讲义01：能力圈",
      order: 1
    } satisfies KnowledgeArticle;

    expect(keywordLinksForArticles([later, earlier])).toContainEqual({
      keyword: "能力圈",
      href: "/articles/能力圈-先显示/"
    });
  });

  it("uses an alias when no live primary article owns the term", () => {
    const lecture = {
      ...articles[2],
      slug: "思维模型讲义06-误判心理学",
      keyword: "误判心理学",
      aliases: ["激励机制"],
      order: 6
    } satisfies KnowledgeArticle;

    expect(keywordLinksForArticles([lecture])).toContainEqual({
      keyword: "激励机制",
      href: "/articles/思维模型讲义06-误判心理学/"
    });
  });
});

describe("sameYearSources", () => {
  it("keeps same-year source recommendations within the same source type", () => {
    const liLu = {
      slug: "李录-2017",
      filePath: "li-lu/李录：2017年访谈.md",
      title: "李录：2017年访谈",
      type: "li-lu",
      year: "2017",
      excerpt: "",
      body: "",
      headings: []
    } satisfies OriginalSource;

    expect(sameYearSources(liLu, [...sources, liLu])).toEqual([]);
  });
});

describe("relatedArticles", () => {
  it("returns same-category articles before unrelated articles", () => {
    expect(relatedArticles(articles[0], articles).map((article) => article.keyword)).toEqual(["护城河"]);
  });

  it("puts same-industry deep reads first", () => {
    const company = (keyword: string, industry: string, order: number) => ({
      slug: keyword,
      filePath: `articles/${keyword}.md`,
      title: keyword,
      keyword,
      aliases: [],
      category: "重点公司深读",
      industry,
      order,
      quoteCount: 12,
      sources: [],
      excerpt: "",
      body: "",
      headings: []
    }) satisfies KnowledgeArticle;
    const apple = company("苹果", "tech-internet", 1);
    const microsoft = company("微软", "tech-internet", 2);
    const costco = company("好市多", "retail-services", 1);
    const coke = company("可口可乐", "consumer-brands", 1);

    expect(relatedArticles(apple, [apple, microsoft, costco, coke]).map((item) => item.keyword)).toEqual([
      "微软",
      "好市多",
      "可口可乐"
    ]);
  });
});
