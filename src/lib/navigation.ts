import { TOPICS, type TopicDefinition } from "../content/site";
import type { KnowledgeArticle, OriginalSource } from "./corpus";
import { articlesForTopic, compareArticlesForDisplay } from "./relations";
import { SOURCE_DEFINITIONS, type SourceType } from "./source-types";
import { textToSlug } from "./slug";

export interface SidebarLeaf {
  label: string;
  href: string;
  active: boolean;
}

export interface SidebarGroup {
  label: string;
  count: number;
  open: boolean;
  children: SidebarLeaf[];
}

export interface SidebarSection {
  title: string;
  groups: SidebarGroup[];
}

export interface ArchiveCard {
  mark: string;
  title: string;
  description: string;
  href: string;
  count: number;
}

function normalizePath(path: string): string {
  if (!path) {
    return "/";
  }
  return path.endsWith("/") ? path : `${path}/`;
}

function pathIsActive(currentPath: string, href: string, includeDescendants = false): boolean {
  const current = normalizePath(currentPath);
  const target = normalizePath(href);
  return includeDescendants ? current.startsWith(target) : current === target;
}

export function categoryHref(category: string): string {
  return `/articles/#${textToSlug(category)}`;
}

function toLeaf(label: string, href: string, currentPath: string): SidebarLeaf {
  return { label, href, active: pathIsActive(currentPath, href) };
}

function makeGroup(label: string, children: SidebarLeaf[]): SidebarGroup {
  return { label, count: children.length, children, open: children.some((leaf) => leaf.active) };
}

export function buildSidebarSections(
  articles: KnowledgeArticle[],
  sources: OriginalSource[],
  currentPath = ""
): SidebarSection[] {
  const sourceGroup = (type: SourceType): SidebarGroup => {
    const definition = SOURCE_DEFINITIONS.find((source) => source.type === type)!;
    return makeGroup(
      definition.label,
      sources
        .filter((source) => source.type === type && !source.standalone)
        .sort((a, b) => a.year.localeCompare(b.year) || a.title.localeCompare(b.title, "zh-Hans-CN"))
        .map((source) => toLeaf(source.title, `/sources/${source.slug}/`, currentPath))
    );
  };

  const articleGroup = (topicTitle: string): SidebarGroup =>
    makeGroup(
      topicTitle,
      articles
        .filter((article) => article.category === topicTitle)
        .sort(compareArticlesForDisplay)
        .map((article) => toLeaf(article.title, `/articles/${article.slug}/`, currentPath))
    );

  const articleGroups = TOPICS.map((topic) => articleGroup(topic.title)).filter((group) => group.count > 0);

  return [
    { title: "原文", groups: SOURCE_DEFINITIONS.map((source) => sourceGroup(source.type)) },
    { title: "解读", groups: articleGroups }
  ];
}

export function buildArchiveCards(topics: TopicDefinition[], articles: KnowledgeArticle[]): ArchiveCard[] {
  return topics.map((topic) => ({
    mark: topic.title.slice(0, 1),
    title: topic.title,
    description: topic.description,
    href: `/topics/${topic.slug}/`,
    count: articlesForTopic(articles, topic).length
  }));
}

const OTHER_NAV_ITEMS = [
  { label: "公司问答录", href: "/companies/", includeDescendants: false },
  { label: "思维格栅", href: "/thinking-grids/", includeDescendants: true },
  { label: "不可为清单", href: "/stop-doing/", includeDescendants: false },
  { label: "探索智慧", href: "/sources/seeking-wisdom-中文版/", includeDescendants: false },
  { label: "芒格问答录", href: "/books/munger-qa/", includeDescendants: true },
  { label: "芒格书单", href: "/book-list/", includeDescendants: false }
] as const;

export function buildOtherNavigation(currentPath = ""): SidebarLeaf[] {
  return OTHER_NAV_ITEMS.map(({ label, href, includeDescendants }) => ({
    label,
    href,
    active: pathIsActive(currentPath, href, includeDescendants)
  }));
}
