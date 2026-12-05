import { COMPANY_INDUSTRIES } from "../content/site";
import type { KnowledgeArticle, OriginalSource } from "./corpus";
import { sourceLabelMatchesTitle } from "./relations";

export const COMPANY_CATEGORY = "重点公司深读";
export const INDUSTRY_CATEGORY = "行业与公司对照";
export const QANDA_TYPE = "qanda-chapter";
export const MIN_QANDA_ENTRIES = 10;
export const MIN_QANDA_SOURCES = 4;
export const MIN_QANDA_SECTIONS = 3;

export interface QandaEntry {
  section: string;
  question?: string;
  answer: string;
  citation: string;
}

export interface QandaSection {
  title: string;
  entries: QandaEntry[];
}

const ANSWER_LABEL = /^\*\*(?:查理[·・]?芒格|芒格)[：:]\*\*\s*/;
const QUESTION_LABEL = /^\*\*(?:问|提问|股东|网友|贝琪|主持人|采访者|记者)[：:]\*\*\s*/;
const SOURCE_PATTERN = /[（(]《([^》]+)》[）)]\s*$/;
const BANNED_HEADINGS = /跨学科|给今天的你|反过来想|逆向|边界、误读|透镜/;

const QUOTE_MARKS = /[「」『』《》〈〉“”‘’"']/g;

export function normalizeQandaText(text: string): string {
  return text
    .replace(/\*\*/g, "")
    .replace(/[\s\u3000]/g, "")
    .replace(QUOTE_MARKS, "");
}

function fragments(text: string): string[] {
  return text
    .split(/……|\.\.\.|…/)
    .map((part) => normalizeQandaText(part).replace(/[。，；、,.;]+$/u, ""))
    .filter((part) => part.length >= 6);
}

/** 把正文拆成小节与条目。每条 `**芒格：**` 是一个条目，结尾 `（《出处》）`。 */
export function parseQandaBody(body: string): QandaSection[] {
  const sections: QandaSection[] = [];
  let current: QandaSection = { title: "", entries: [] };
  let previousParagraph = "";

  const pushSection = () => {
    if (current.title || current.entries.length) {
      sections.push(current);
    }
  };

  for (const raw of body.split(/\n\s*\n+/)) {
    const paragraph = raw.trim();
    if (!paragraph) {
      continue;
    }
    if (paragraph.startsWith("## ")) {
      pushSection();
      current = { title: paragraph.slice(3).trim(), entries: [] };
      previousParagraph = "";
      continue;
    }

    const answerMatch = paragraph.match(ANSWER_LABEL);
    if (!answerMatch) {
      previousParagraph = paragraph;
      continue;
    }

    const content = paragraph.slice(answerMatch[0].length).trim();
    const sourceMatch = content.match(SOURCE_PATTERN);
    if (!sourceMatch) {
      previousParagraph = paragraph;
      continue;
    }

    const questionMatch = previousParagraph.match(QUESTION_LABEL);
    current.entries.push({
      section: current.title,
      question: questionMatch
        ? previousParagraph.slice(questionMatch[0].length).trim()
        : undefined,
      answer: content.slice(0, sourceMatch.index).trim(),
      citation: sourceMatch[1].trim()
    });
    previousParagraph = paragraph;
  }
  pushSection();
  return sections;
}

function resolveQandaSource(citation: string, sources: OriginalSource[]): OriginalSource | undefined {
  const candidates = sources.filter(
    (source) => !source.standalone && sourceLabelMatchesTitle(citation, source.title)
  );
  return candidates[0];
}

export function validateQandaArticle(
  article: KnowledgeArticle,
  sources: OriginalSource[]
): string[] {
  const errors: string[] = [];

  if (article.type !== QANDA_TYPE) {
    errors.push("type 必须是 qanda-chapter");
  }
  if (article.category !== COMPANY_CATEGORY && article.category !== INDUSTRY_CATEGORY) {
    errors.push(`category 不合法: ${article.category}`);
  }
  if (article.volume !== article.category) {
    errors.push(`volume 应与 category 一致: ${article.volume} / ${article.category}`);
  }
  if (!COMPANY_INDUSTRIES.some((industry) => industry.slug === article.industry)) {
    errors.push(`industry 不合法: ${article.industry ?? "（空）"}`);
  }
  if (!article.excerpt.trim()) {
    errors.push("description 为空");
  }

  const sections = parseQandaBody(article.body);
  if (sections.length < MIN_QANDA_SECTIONS) {
    errors.push(`小节数 ${sections.length} < ${MIN_QANDA_SECTIONS}`);
  }

  const citedSources = new Set<string>();
  for (const section of sections) {
    if (BANNED_HEADINGS.test(section.title)) {
      errors.push(`出现文章式小节标题: ${section.title}`);
    }
    for (const entry of section.entries) {
      const source = resolveQandaSource(entry.citation, sources);
      if (!source) {
        errors.push(`出处无法匹配原文文件: 《${entry.citation}》`);
        continue;
      }
      citedSources.add(source.slug);

      const answerFragments = fragments(entry.answer);
      if (answerFragments.length === 0) {
        errors.push(`引文太短: ${entry.answer.slice(0, 24)}`);
      }
      const normalizedBody = normalizeQandaText(source.body);
      for (const fragment of answerFragments) {
        if (!normalizedBody.includes(fragment)) {
          errors.push(`引文不在《${entry.citation}》里: ${entry.answer.slice(0, 40)}…`);
          break;
        }
      }
      if (entry.question) {
        for (const fragment of fragments(entry.question)) {
          if (!normalizedBody.includes(fragment)) {
            errors.push(`提问不在《${entry.citation}》里: ${entry.question.slice(0, 40)}…`);
            break;
          }
        }
      }
    }
  }

  const entries = sections.reduce((total, section) => total + section.entries.length, 0);
  if (entries < MIN_QANDA_ENTRIES) {
    errors.push(`引文条数 ${entries} < ${MIN_QANDA_ENTRIES}`);
  }
  if (citedSources.size < MIN_QANDA_SOURCES) {
    errors.push(`不同来源数 ${citedSources.size} < ${MIN_QANDA_SOURCES}`);
  }
  if (article.quoteCount !== entries) {
    errors.push(`quote_count=${article.quoteCount} 与实际条数 ${entries} 不一致`);
  }

  // 正文引用的来源必须出现在 frontmatter sources 里，来源追溯栏才能显示。
  for (const section of sections) {
    for (const entry of section.entries) {
      const matched = article.sources.some((label) => sourceLabelMatchesTitle(label, entry.citation));
      if (!matched) {
        errors.push(`frontmatter sources 未列出正文引用的《${entry.citation}》`);
      }
    }
  }

  return errors;
}
