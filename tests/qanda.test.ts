import { describe, expect, it } from "vitest";
import { loadSiteCorpus } from "../src/lib/corpus";
import { parseQandaBody, validateQandaArticle } from "../src/lib/qanda";

const corpus = loadSiteCorpus();
const chapters = corpus.articles.filter((article) => article.type === "qanda-chapter");

describe("company Q&A chapters", () => {
  it("has 18 company chapters and 6 industry chapters", () => {
    expect(chapters.filter((article) => article.category === "重点公司深读")).toHaveLength(18);
    expect(chapters.filter((article) => article.category === "行业与公司对照")).toHaveLength(6);
  });

  it("parses entries and sections from every chapter", () => {
    for (const chapter of chapters) {
      const sections = parseQandaBody(chapter.body);
      expect(sections.length, chapter.title).toBeGreaterThanOrEqual(3);
      expect(sections.flatMap((section) => section.entries).length, chapter.title).toBe(chapter.quoteCount);
    }
  });

  it("keeps every quote and question verbatim in its cited source", () => {
    for (const chapter of chapters) {
      expect(validateQandaArticle(chapter, corpus.sources), chapter.title).toEqual([]);
    }
  });
});
