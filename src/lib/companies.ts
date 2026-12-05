import {
  COMPANY_INDUSTRIES,
  COMPANY_INDUSTRY_MENTIONS,
  type CompanyIndustryDefinition
} from "../content/site";
import type { KnowledgeArticle } from "./corpus";
import { compareArticlesForDisplay } from "./relations";

export const COMPANY_CATEGORY = "重点公司深读";
export const INDUSTRY_CATEGORY = "行业与公司对照";

export interface CompanyGroup {
  industry: CompanyIndustryDefinition;
  /** 有独立深读页的公司。 */
  companies: KnowledgeArticle[];
  /** 与这家行业分组对应的「行业与公司对照」文章。 */
  industryArticle?: KnowledgeArticle;
  /** 行业页里对照、但没有独立深读页的公司。 */
  mentions: string[];
}

/** 关键词常写成「GEICO / 政府雇员保险」，总表里只取前面的公司名。 */
export function companyName(article: KnowledgeArticle): string {
  return article.keyword.split(/\s*\/\s*/)[0].trim();
}

export function isCompanyArticle(article: KnowledgeArticle): boolean {
  return article.category === COMPANY_CATEGORY;
}

export function isIndustryArticle(article: KnowledgeArticle): boolean {
  return article.category === INDUSTRY_CATEGORY;
}

export function companyArticles(articles: KnowledgeArticle[]): KnowledgeArticle[] {
  return articles.filter(isCompanyArticle).sort(compareArticlesForDisplay);
}

export function industryArticles(articles: KnowledgeArticle[]): KnowledgeArticle[] {
  return articles.filter(isIndustryArticle).sort(compareArticlesForDisplay);
}

export function companyIndustryTitle(slug: string | undefined): string | undefined {
  if (!slug) {
    return undefined;
  }
  return COMPANY_INDUSTRIES.find((industry) => industry.slug === slug)?.title;
}

/**
 * 按行业把公司深读和行业对照文章组织起来。
 * `industry` 是文章 frontmatter 的可选字段；没有填的公司文章会落到「未分组」，
 * 这里选择直接丢弃，避免总表页出现一个没有业务含义的兜底分组。
 */
export function buildCompanyGroups(articles: KnowledgeArticle[]): CompanyGroup[] {
  const companies = companyArticles(articles);
  const industries = industryArticles(articles);

  return COMPANY_INDUSTRIES.map((industry) => ({
    industry,
    companies: companies.filter((article) => article.industry === industry.slug),
    industryArticle: industries.find((article) => article.industry === industry.slug),
    mentions: COMPANY_INDUSTRY_MENTIONS[industry.slug] ?? []
  })).filter((group) => group.companies.length > 0 || group.industryArticle || group.mentions.length > 0);
}
