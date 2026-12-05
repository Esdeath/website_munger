import { describe, expect, it } from "vitest";
import { COMPANY_INDUSTRIES } from "../src/content/site";
import {
  buildCompanyVolumes,
  chapterSections,
  companyArticles,
  companyIndustryTitle,
  companyName,
  industryArticles,
  isQandaChapter
} from "../src/lib/companies";
import { loadSiteCorpus } from "../src/lib/corpus";

const corpus = loadSiteCorpus();

describe("company Q&A volumes", () => {
  it("builds the two volumes with 18 company chapters and 6 industry chapters", () => {
    const volumes = buildCompanyVolumes(corpus.articles);

    expect(volumes.map((volume) => volume.title)).toEqual([
      "第五卷 重点公司深读",
      "第六卷 行业与公司对照"
    ]);
    expect(volumes.map((volume) => volume.chapters.length)).toEqual([18, 6]);
    expect(volumes[0].chapters.every(isQandaChapter)).toBe(true);
    expect(volumes[1].chapters.every(isQandaChapter)).toBe(true);
  });

  it("orders company chapters by chapterOrder", () => {
    const companyChapters = companyArticles(corpus.articles);
    expect(companyChapters.map((article) => article.chapterOrder)).toEqual(
      Array.from({ length: 18 }, (_, index) => index + 1)
    );
    expect(industryArticles(corpus.articles).map((article) => article.chapterOrder)).toEqual([
      1, 2, 3, 4, 5, 6
    ]);
  });

  it("gives every chapter a known industry and at least three sections", () => {
    for (const article of [...companyArticles(corpus.articles), ...industryArticles(corpus.articles)]) {
      expect(COMPANY_INDUSTRIES.some((industry) => industry.slug === article.industry), article.title).toBe(true);
      expect(chapterSections(article).length, article.title).toBeGreaterThanOrEqual(3);
    }
  });

  it("takes the short company name from a slash-separated keyword", () => {
    const article = corpus.articles.find((item) => item.keyword.includes("GEICO"))!;
    expect(companyName(article)).toBe("GEICO");
  });

  it("titles an industry slug for article metadata", () => {
    expect(companyIndustryTitle("finance-insurance")).toBe("金融与保险");
    expect(companyIndustryTitle("unknown")).toBeUndefined();
    expect(companyIndustryTitle(undefined)).toBeUndefined();
  });
});
