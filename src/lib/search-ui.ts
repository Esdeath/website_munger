// 搜索交互：侧边栏浮层（跟 website_duan 一样贴在搜索框下方）与 /search 整页检索。
//
// 这里只用原生 DOM：索引条目里的文本全部走 textNode / textContent 插入，
// 不拼 HTML；命中高亮由 search.ts 返回的分段渲染成 <mark>。
// 样式在 src/styles/search.css（浮层被挪到 body 下，组件 scoped 样式管不到）。

import { getSearchIndexLoader, type SearchIndexStatus } from "./search-client";
import { MATCH_HEADING, MATCH_META, MATCH_TITLE, type SearchHit, type Snippet } from "./search";

/** 侧边栏浮层一次最多列多少条（同一篇可能占多条） */
const PANEL_RESULT_LIMIT = 30;
/** /search 页面每次「显示更多」增加多少条 */
const PAGE_RESULT_STEP = 40;
const DEBOUNCE_MS = 130;

const PANEL_ROW_PREFIX = "site-search-hit";

/**
 * 组件自己的固定标记：取不到就是写错了组件，直接抛错比静默失效好查。
 * （用返回值而不是查询结果 + null 判断，是因为 JS 函数声明里拿不到外部变量的收窄类型。）
 */
function requireElement<T extends Element>(parent: ParentNode, selector: string): T {
  const element = parent.querySelector<T>(selector);
  if (!element) {
    throw new Error(`搜索组件缺少元素：${selector}`);
  }
  return element;
}

function readParts(root: HTMLElement): string[] {
  try {
    const parsed = JSON.parse(root.dataset.searchParts ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((part): part is string => typeof part === "string") : [];
  } catch {
    return [];
  }
}

function readTotal(root: HTMLElement): number {
  const total = Number(root.dataset.searchTotal);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

function formatCount(value: number): string {
  return value.toLocaleString("zh-CN");
}

function rankLabel(hit: SearchHit): string {
  if (hit.matchRank === MATCH_TITLE) {
    return "标题";
  }
  if (hit.matchRank === MATCH_META) {
    return "关键词";
  }
  if (hit.matchRank === MATCH_HEADING) {
    return "小节";
  }
  return "正文";
}

function resultHref(hit: SearchHit): string {
  return hit.headingId ? `${hit.href}#${hit.headingId}` : hit.href;
}

function createSnippetNode(snippet: Snippet): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (snippet.truncatedStart) {
    fragment.append(document.createTextNode("…"));
  }

  for (const segment of snippet.segments) {
    if (segment.hit) {
      const mark = document.createElement("mark");
      mark.className = "search-hit-mark";
      mark.textContent = segment.text;
      fragment.append(mark);
    } else {
      fragment.append(document.createTextNode(segment.text));
    }
  }

  if (snippet.truncatedEnd) {
    fragment.append(document.createTextNode("…"));
  }

  return fragment;
}

/** 一条结果的内容块：标题 + 标签、分类›小节面包屑、命中片段。 */
function createHitContent(hit: SearchHit): DocumentFragment {
  const fragment = document.createDocumentFragment();

  const head = document.createElement("div");
  head.className = "search-hit-head";

  const title = document.createElement("span");
  title.className = "search-hit-title";
  title.textContent = hit.label;

  const rank = document.createElement("span");
  rank.className = "search-hit-rank";
  rank.textContent = rankLabel(hit);

  head.append(title, rank);
  fragment.append(head);

  const crumb = [hit.cat, hit.sectionLabel].filter(Boolean).join(" › ");
  if (crumb) {
    const crumbEl = document.createElement("p");
    crumbEl.className = "search-hit-crumb";
    crumbEl.textContent = crumb;
    fragment.append(crumbEl);
  }

  if (hit.snippet) {
    const snippetEl = document.createElement("p");
    snippetEl.className = "search-hit-snippet";
    snippetEl.append(createSnippetNode(hit.snippet));
    fragment.append(snippetEl);
  }

  return fragment;
}

interface StatusState {
  term: string;
  total: number;
  hits: number;
  shown: number;
  status: SearchIndexStatus;
  loadedParts: number;
  partCount: number;
}

function describeStatus(state: StatusState): string {
  const progress = `${state.loadedParts}/${state.partCount} 片`;

  if (state.status === "error") {
    return "检索索引载入失败，请检查网络后重试。";
  }
  if (!state.term) {
    return `标题、小节和全文都能搜，覆盖 ${formatCount(state.total)} 篇内容`;
  }
  if (!state.hits) {
    if (state.status === "loading") {
      return `正在载入检索索引（已载入 ${progress}）`;
    }
    if (state.status === "partial") {
      return `部分索引载入失败（已载入 ${progress}），这次没有找到匹配`;
    }
    return `没有找到包含「${state.term}」的内容，换个更短的词试试`;
  }

  const notes = [`共 ${formatCount(state.hits)} 条命中`];
  if (state.hits > state.shown) {
    notes.push(`显示前 ${state.shown} 条`);
  }
  if (state.status === "loading") {
    notes.push(`索引仍在载入（${progress}）`);
  }
  if (state.status === "partial") {
    notes.push(`部分索引载入失败（${progress}）`);
  }
  return notes.join("，");
}

export interface SidebarSearchOptions {
  /** 搜索框容器（带边框的那层） */
  root: HTMLElement;
  /** 结果浮层，挂在 body 下 */
  panel: HTMLElement;
}

/**
 * 侧边栏搜索：输入即出浮层，↑↓ 选择、Enter 跳转、Esc 关闭。
 */
export function mountSidebarSearch({ root, panel }: SidebarSearchOptions): void {
  const input = requireElement<HTMLInputElement>(root, "[data-search-input]");
  const clearButton = root.querySelector<HTMLButtonElement>("[data-search-clear]");
  const list = requireElement<HTMLElement>(panel, "[data-search-list]");
  const statusText = requireElement<HTMLElement>(panel, "[data-search-status-text]");
  const retryButton = panel.querySelector<HTMLButtonElement>("[data-search-retry]");
  const foot = requireElement<HTMLElement>(panel, "[data-search-foot]");

  const parts = readParts(root);
  if (!parts.length) {
    return;
  }

  const loader = getSearchIndexLoader(parts);
  const total = readTotal(root);

  // 移动端侧边栏是 transform 抽屉：fixed 浮层会以它为包含块并被裁掉，所以挪到 body
  if (panel.parentElement !== document.body) {
    document.body.appendChild(panel);
  }

  let term = "";
  let open = false;
  let activeIndex = 0;
  let results: SearchHit[] = [];
  let timer: number | undefined;

  function position(): void {
    if (!open) {
      return;
    }

    const box = root.getBoundingClientRect();
    const edge = 8;
    const width = Math.min(Math.max(box.width, 240), window.innerWidth - edge * 2);
    const left = Math.max(edge, Math.min(box.left, window.innerWidth - edge - width));
    const top = box.bottom + 6;
    const maxHeight = Math.max(180, Math.min(460, window.innerHeight - top - edge));

    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.width = `${width}px`;
    panel.style.maxHeight = `${maxHeight}px`;
  }

  function setActive(index: number, scroll = true): void {
    activeIndex = index;
    const rows = Array.from(list.children) as HTMLElement[];
    rows.forEach((row, rowIndex) => {
      const active = rowIndex === index;
      row.classList.toggle("active", active);
      row.setAttribute("aria-selected", active ? "true" : "false");
    });

    const activeRow = rows[index];
    if (activeRow) {
      input.setAttribute("aria-activedescendant", activeRow.id);
      if (scroll) {
        activeRow.scrollIntoView({ block: "nearest" });
      }
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function selectHit(hit: SearchHit): void {
    closePanel();
    window.location.assign(resultHref(hit));
  }

  function createPanelRow(hit: SearchHit, index: number): HTMLElement {
    const row = document.createElement("li");
    row.className = "search-hit";
    row.id = `${PANEL_ROW_PREFIX}-${index}`;
    row.dataset.index = String(index);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    row.append(createHitContent(hit));
    row.addEventListener("mousemove", () => setActive(index, false));
    row.addEventListener("click", () => selectHit(hit));
    return row;
  }

  function render(): void {
    if (!open) {
      return;
    }

    const query = term.trim();
    const { results: hits, total: hitTotal } = loader.search(query, { limit: PANEL_RESULT_LIMIT });
    results = hits;

    statusText.textContent = describeStatus({
      term: query,
      total,
      hits: hitTotal,
      shown: hits.length,
      status: loader.status,
      loadedParts: loader.loadedParts,
      partCount: loader.partCount
    });
    if (retryButton) {
      retryButton.hidden = loader.status !== "error" && loader.status !== "partial";
    }

    list.replaceChildren(...hits.map((hit, index) => createPanelRow(hit, index)));
    list.hidden = hits.length === 0;

    foot.hidden = hits.length === 0;
    foot.textContent = hits.length
      ? hitTotal > hits.length
        ? `↑↓ 选择，Enter 跳转，Esc 关闭 · 还有 ${formatCount(hitTotal - hits.length)} 条，继续输入可缩小范围`
        : "↑↓ 选择，Enter 跳转，Esc 关闭"
      : "";

    setActive(Math.min(activeIndex, Math.max(hits.length - 1, 0)), false);
    position();
  }

  function openPanel(): void {
    if (open) {
      position();
      return;
    }
    open = true;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    position();
    render();
  }

  function closePanel(): void {
    if (!open) {
      return;
    }
    open = false;
    panel.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    activeIndex = 0;
  }

  function applyTerm(value: string): void {
    const next = value.trim();
    if (next === term) {
      return;
    }
    term = next;
    activeIndex = 0;
    render();
  }

  function scheduleTerm(value: string): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => applyTerm(value), DEBOUNCE_MS);
  }

  function submit(): void {
    window.clearTimeout(timer);
    applyTerm(input.value);
    const hit = results[activeIndex] ?? results[0];
    if (hit) {
      selectHit(hit);
    } else {
      openPanel();
    }
  }

  function clearInput(): void {
    input.value = "";
    if (clearButton) {
      clearButton.hidden = true;
    }
    window.clearTimeout(timer);
    term = "";
    closePanel();
  }

  input.addEventListener("input", () => {
    const value = input.value;
    if (clearButton) {
      clearButton.hidden = !value;
    }
    loader.load();

    if (!value.trim()) {
      window.clearTimeout(timer);
      term = "";
      closePanel();
      return;
    }

    openPanel();
    scheduleTerm(value);
  });

  input.addEventListener("focus", () => {
    loader.load();
  });

  input.addEventListener("click", () => {
    loader.load();
    openPanel();
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openPanel();
      if (results.length) {
        setActive(Math.min(activeIndex + 1, results.length - 1));
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      submit();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      clearInput();
    }
  });

  clearButton?.addEventListener("click", () => {
    clearInput();
    input.focus();
  });

  retryButton?.addEventListener("click", () => {
    void loader.reload().then(render);
  });

  // 点在浮层上时不要让输入框先失焦，否则点击位置会被键盘滚动打断
  panel.addEventListener("mousedown", (event) => {
    event.preventDefault();
  });

  document.addEventListener("pointerdown", (event) => {
    if (!open) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }
    if (root.contains(target) || panel.contains(target)) {
      return;
    }
    closePanel();
  });

  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, true);

  loader.subscribe(() => {
    if (open) {
      render();
    }
  });
}

/**
 * /search 整页检索：输入框常驻页面顶部，结果直接铺在下面。
 */
export function mountSearchPage(root: HTMLElement): void {
  const input = requireElement<HTMLInputElement>(root, "[data-page-search-input]");
  const clearButton = root.querySelector<HTMLButtonElement>("[data-page-search-clear]");
  const statusEl = requireElement<HTMLElement>(root, "[data-page-search-status]");
  const retryButton = root.querySelector<HTMLButtonElement>("[data-page-search-retry]");
  const list = requireElement<HTMLElement>(root, "[data-page-search-results]");
  const moreButton = root.querySelector<HTMLButtonElement>("[data-page-search-more]");
  const suggestions = root.querySelector<HTMLElement>("[data-page-search-suggestions]");

  const parts = readParts(root);
  if (!parts.length) {
    return;
  }

  const loader = getSearchIndexLoader(parts);
  const total = readTotal(root);

  let term = "";
  let limit = PAGE_RESULT_STEP;
  let timer: number | undefined;

  function updateUrl(value: string): void {
    const url = new URL(window.location.href);
    if (value) {
      url.searchParams.set("q", value);
    } else {
      url.searchParams.delete("q");
    }
    window.history.replaceState(null, "", url);
  }

  function createPageRow(hit: SearchHit): HTMLElement {
    const item = document.createElement("li");
    item.className = "search-page-hit";

    const link = document.createElement("a");
    link.className = "search-page-hit-link";
    link.href = resultHref(hit);
    link.append(createHitContent(hit));

    item.append(link);
    return item;
  }

  function render(): void {
    const query = term.trim();
    const { results: hits, total: hitTotal } = loader.search(query, { limit });

    statusEl.textContent = describeStatus({
      term: query,
      total,
      hits: hitTotal,
      shown: hits.length,
      status: loader.status,
      loadedParts: loader.loadedParts,
      partCount: loader.partCount
    });
    if (retryButton) {
      retryButton.hidden = loader.status !== "error" && loader.status !== "partial";
    }

    if (suggestions) {
      suggestions.hidden = Boolean(query);
    }

    list.replaceChildren(...hits.map((hit) => createPageRow(hit)));
    list.hidden = hits.length === 0;

    if (moreButton) {
      const remaining = hitTotal - hits.length;
      moreButton.hidden = remaining <= 0;
      moreButton.textContent = `显示更多结果（还有 ${formatCount(remaining)} 条）`;
    }
  }

  function applyTerm(value: string): void {
    const next = value.trim();
    window.clearTimeout(timer);
    if (next === term) {
      updateUrl(next);
      return;
    }
    term = next;
    limit = PAGE_RESULT_STEP;
    updateUrl(next);
    render();
  }

  function scheduleTerm(value: string): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => applyTerm(value), DEBOUNCE_MS);
  }

  input.addEventListener("input", () => {
    const value = input.value;
    if (clearButton) {
      clearButton.hidden = !value;
    }
    loader.load();
    if (!value.trim()) {
      applyTerm("");
      return;
    }
    scheduleTerm(value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      applyTerm(input.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      input.value = "";
      if (clearButton) {
        clearButton.hidden = true;
      }
      applyTerm("");
    }
  });

  clearButton?.addEventListener("click", () => {
    input.value = "";
    clearButton.hidden = true;
    applyTerm("");
    input.focus();
  });

  moreButton?.addEventListener("click", () => {
    limit += PAGE_RESULT_STEP;
    render();
  });

  retryButton?.addEventListener("click", () => {
    void loader.reload().then(render);
  });

  for (const suggestion of root.querySelectorAll<HTMLButtonElement>("[data-search-suggestion]")) {
    suggestion.addEventListener("click", () => {
      const value = suggestion.dataset.searchSuggestion ?? "";
      input.value = value;
      if (clearButton) {
        clearButton.hidden = !value;
      }
      loader.load();
      applyTerm(value);
      input.focus();
    });
  }

  loader.subscribe(render);

  // 支持 /search?q=关键词 直接打开
  const initial = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
  if (initial) {
    input.value = initial;
    if (clearButton) {
      clearButton.hidden = false;
    }
    term = initial;
    limit = PAGE_RESULT_STEP;
    loader.load();
  }
  render();
}
