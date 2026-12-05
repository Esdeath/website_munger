import { describe, expect, it } from "vitest";
import { COMPANY_INDUSTRIES } from "../src/content/site";
import {
  buildCompanyGroups,
  companyArticles,
  companyIndustryTitle,
  companyName,
  industryArticles
} from "../src/lib/companies";
import { loadSiteCorpus } from "../src/lib/corpus";
import { sourcesForArticle } from "../src/lib/relations";

const corpus = loadSiteCorpus();

describe("company deep reads", () => {
  it("fills every deep read with a known industry and a verdict", () => {
    const articles = companyArticles(corpus.articles);

    expect(articles.length).toBeGreaterThanOrEqual(10);
    for (const article of articles) {
      expect(COMPANY_INDUSTRIES.some((industry) => industry.slug === article.industry)).toBe(true);
      expect(article.verdict?.trim()).toBeTruthy();
    }
  });

  it("resolves at least four source labels on every deep read", () => {
    for (const article of companyArticles(corpus.articles)) {
      expect(sourcesForArticle(article, corpus.sources).length, article.title).toBeGreaterThanOrEqual(4);
    }
  });

  it("pairs each industry article with a known industry", () => {
    const articles = industryArticles(corpus.articles);

    expect(articles.length).toBeGreaterThanOrEqual(3);
    for (const article of articles) {
      expect(COMPANY_INDUSTRIES.some((industry) => industry.slug === article.industry)).toBe(true);
    }
  });

  it("builds groups in site order and keeps the industry article beside its companies", () => {
    const groups = buildCompanyGroups(corpus.articles);

    expect(groups.map((group) => group.industry.slug)).toEqual([
      "consumer-brands",
      "retail-services",
      "finance-insurance",
      "tech-internet",
      "industrial-auto-aviation",
      "media-newspapers",
      "berkshire-system"
    ]);

    const tech = groups.find((group) => group.industry.slug === "tech-internet");
    expect(tech?.companies.map((article) => article.keyword)).toEqual(
      expect.arrayContaining(["苹果", "微软", "柯达"])
    );
    expect(tech?.industryArticle?.keyword).toBe("科技与互联网");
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
