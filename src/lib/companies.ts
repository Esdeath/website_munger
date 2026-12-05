import { COMPANY_INDUSTRIES } from "../content/site";
import type { KnowledgeArticle } from "./corpus";

export const COMPANY_CATEGORY = "重点公司深读";
export const INDUSTRY_CATEGORY = "行业与公司对照";
export const QANDA_TYPE = "qanda-chapter";

export interface ChapterSection {
  title: string;
  slug: string;
  children: Array<{ title: string; slug: string }>;
}

export interface CompanyVolume {
  title: string;
  shortTitle: string;
  order: number;
  chapters: KnowledgeArticle[];
}

const VOLUME_DEFINITIONS = [
  { title: "第五卷 重点公司深读", shortTitle: COMPANY_CATEGORY, order: 5, category: COMPANY_CATEGORY },
  { title: "第六卷 行业与公司对照", shortTitle: INDUSTRY_CATEGORY, order: 6, category: INDUSTRY_CATEGORY }
] as const;

/** 关键词常写成「GEICO / 政府雇员保险」，目录里只取前面的公司名。 */
export function companyName(article: KnowledgeArticle): string {
  return article.keyword.split(/\s*\/\s*/)[0].trim();
}

export function isCompanyArticle(article: KnowledgeArticle): boolean {
  return article.category === COMPANY_CATEGORY;
}

export function isIndustryArticle(article: KnowledgeArticle): boolean {
  return article.category === INDUSTRY_CATEGORY;
}

export function isQandaChapter(article: KnowledgeArticle): boolean {
  return article.type === QANDA_TYPE;
}

function chapterOrder(article: KnowledgeArticle): number {
  return article.chapterOrder ?? article.order ?? Number.MAX_SAFE_INTEGER;
}

function compareChapters(a: KnowledgeArticle, b: KnowledgeArticle): number {
  return chapterOrder(a) - chapterOrder(b) || a.title.localeCompare(b.title, "zh-Hans-CN");
}

export function companyArticles(articles: KnowledgeArticle[]): KnowledgeArticle[] {
  return articles.filter(isCompanyArticle).sort(compareChapters);
}

export function industryArticles(articles: KnowledgeArticle[]): KnowledgeArticle[] {
  return articles.filter(isIndustryArticle).sort(compareChapters);
}

export function companyIndustryTitle(slug: string | undefined): string | undefined {
  if (!slug) {
    return undefined;
  }
  return COMPANY_INDUSTRIES.find((industry) => industry.slug === slug)?.title;
}

/** 把一篇问答章节的 H2/H3 标题整理成目录树；供 /companies/ 目录页使用。 */
export function chapterSections(article: KnowledgeArticle): ChapterSection[] {
  const sections: ChapterSection[] = [];
  for (const heading of article.headings) {
    if (heading.depth === 2) {
      sections.push({ title: heading.text, slug: heading.slug, children: [] });
      continue;
    }
    const parent = sections.at(-1);
    if (parent) {
      parent.children.push({ title: heading.text, slug: heading.slug });
    }
  }
  return sections;
}

/** 两卷目录：第五卷公司问答，第六卷行业对照。 */
export function buildCompanyVolumes(articles: KnowledgeArticle[]): CompanyVolume[] {
  const chapters = articles.filter(isQandaChapter);
  return VOLUME_DEFINITIONS.map((volume) => ({
    title: volume.title,
    shortTitle: volume.shortTitle,
    order: volume.order,
    chapters: chapters.filter((article) => article.category === volume.category).sort(compareChapters)
  }));
}
