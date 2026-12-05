This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A static, Chinese-language knowledge base of Charlie Munger's thought (查理·芒格知识库), built with Astro 4 and deployed to `https://munger.ayaseeri.com`. It organizes ~70 explanatory essays by topic and links each back to the primary-source corpus (shareholder letters, speeches, interviews) they quote.

## Commands

```bash
npm run dev              # local dev server (astro dev)
npm run build            # static build to dist/ (astro build)
npm run preview          # serve the built site

npm test                 # run all vitest tests once
npm run test:watch       # vitest in watch mode
npx vitest run tests/corpus.test.ts        # run a single test file
npx vitest run -t "parses corpus rows"     # run tests matching a name

npm run validate:content # check article frontmatter (scripts/validate-site-content.mjs)
npm run check            # FULL GATE: validate:content + astro check + vitest run + astro build
npm run deploy:oss       # build + upload dist/ to OSS + refresh CDN
npm run deploy:oss:upload # upload existing dist/ without rebuilding

python3 tools/check_article.py "articles/<file>.md"  # verify one essay's quotes are verbatim
```

`npm run check` is the canonical pre-commit gate. `astro check` does TypeScript/Astro typechecking with `astro/tsconfigs/strict`.

## Architecture

### Content is plain files in the repo root, not an Astro content collection

The three content directories live at the **repository root**, not under `src/`:

- `articles/` — explanatory essays. Each `.md` has frontmatter (`title`, `keyword`, `category`, `quote_count`, `sources`, `date`) plus a body of prose interleaving verbatim Munger quotes.
- `shareholders/` — Blue Chip / Wesco / Daily Journal shareholder letters & meeting transcripts.
- `speech/` — speeches, interviews, statements, long-form conversations.

`src/lib/corpus.ts` is the single loader: `loadSiteCorpus()` reads these directories directly from `process.cwd()` via `node:fs`, returning articles and original sources together. Static builds cache the parsed collections while each caller receives independent arrays. There is no Astro content collection / `src/content/config.ts`. `src/content/site.ts` is **not** a content collection — it is a hand-maintained config module (site metadata + the `TOPICS` array).

### Topic mapping

`src/content/site.ts` defines 8 `TOPICS` (investment-principles, thinking-methods, human-misjudgment, etc.). An article belongs to a topic when its frontmatter `category` string exactly equals a topic's `title`. Articles, source-to-article maps, and "related articles" are all computed in `src/lib/relations.ts`.

### Page generation

Routes in `src/pages/` use `getStaticPaths()` over the corpus to emit one static page per item:

- `articles/[slug].astro`, `sources/[slug].astro`, `topics/[slug].astro` (+ their `index.astro` listings)
- Slugs come from the **filename** via `src/lib/slug.ts:filePathToSlug` (handles CJK punctuation → dashes). Slugs are derived, not stored.
- `[sourceDirectory]/images/[image].png.ts` serves images out of `shareholders/images/` and `speech/images/` through a dynamic route (with path-traversal guards).
- SEO/agent routes are generated, not static files: `sitemap.xml.ts`, `robots.txt.ts`, `llms.txt.ts`, `llms-full.txt.ts`.

The article, original-source, and thinking-grid detail routes share `src/components/ReaderPage.astro`; each route supplies only its header, actions, rendered Markdown, and aside panels.

### Markdown rendering & automatic cross-linking

`src/lib/render.ts` runs a remark pipeline (`remark-gfm` → custom plugins → `remark-html` with `hast-util-sanitize`). Two custom behaviors matter:

1. **Heading IDs**: every `##`/`###` gets an `id` via `textToSlug`, so the per-article TOC anchors work.
2. **Keyword auto-linking**: across all articles, occurrences of another article's `keyword` in body text are rewritten into links to that article (skipping the current page and text already inside links). This is how the knowledge base self-cross-links.

`src/lib/seo.ts` builds JSON-LD structured data, canonical URLs, and the `llms.txt` contents. `BaseLayout.astro` wires meta tags, OpenGraph, structured data, the sidebar (`src/lib/navigation.ts`), and an inline Baidu analytics snippet. Layout has two shells: `archive` (listing pages) and `reader` (article pages).

### Site search (client-side full text)

The sidebar search box and the `/search` page share one build-time index. `src/lib/search-index.ts`
flattens the Markdown corpus (`articles/`, `shareholders/`, `speech/`, `li-lu/`) into plain text plus
section anchors — ids come from `textToSlug`, so a hit lands on the same `#anchor` the rendered page
uses. `src/pages/search-index/[part].json.ts` emits sharded JSON (`/search-index/<kind>-<n>.json`);
`src/lib/search-parts.ts` picks the shard names from content size, and both the build route and
`BaseLayout` call it so the client always gets the matching shard list. The browser downloads shards
only on first focus/input (`src/lib/search-client.ts`), ranks hits in `src/lib/search.ts` (same
algorithm as website_duan: title > metadata > section heading > body) and renders either the dropdown
(`src/components/SearchBox.astro`, styled by `src/styles/search.css`) or the `/search` page
(`src/pages/search/index.astro`, `noindex`, supports `?q=`). Tests: `tests/search.test.ts`,
`tests/search-index.test.ts`.

### Tests

Vitest, `node` environment, globals enabled, files in `tests/**/*.test.ts`. Tests are pure-function unit tests over the `src/lib/*` modules (corpus parsing, slug, navigation, relations, markdown, seo) plus CSS/layout assertions (`responsive-css`, `layout-analytics`, `favicon`). Adding a content feature usually means: extend a `src/lib` function + add a test there.

## Content production pipeline

Essays in `articles/` are generated from the corpus by a documented, repeatable process. The authoritative docs live in `docs/article-production/`:

- `workflow/00..05-*.md` — the pipeline stages (build corpus → clean → extract keywords → generate articles → verify).
- `state/` — `corpus-manifest.md` (source provenance, parsed by `corpus.ts:parseCorpusManifest`), `keyword-registry.md`, `article-status.md`.
- `reference/` — `article-template.md` (the 8-section essay skeleton), `article-style.md`, `article-index.md`.

Key conventions when authoring/editing essays:

- **Quotes must be verbatim** from the corpus and attributed to **Munger himself** (interview files also contain interviewers/Buffett/audience). `tools/check_article.py` enforces verbatim quotes, `quote_count` matching, ≥12 quotes across ≥4 sources, required sections, and frontmatter fields. It must print `PASS` / exit 0.
- **Full-width punctuation**: the corpus uses CJK full-width punctuation (`，。？；`). `check_article.py` normalizes whitespace/quote-marks/`**` but does **not** normalize ASCII `,.?;` to full-width — pasting a quote with ASCII punctuation makes every fragment fail "未在语料中找到". Match the corpus's exact punctuation.
- `quote_count` in frontmatter must equal the script's reported 引用数. Titles/subtitles should use Munger's actual corpus wording, not invented metaphors.
- The script guarantees quotes are verbatim but cannot catch wrong year/source attribution or reversed meaning in awkward translations — those need a human/fact-checker reading the cited source file.

The established workflow generates essays as parallel writer agents (one per keyword, separate files, agents do **not** run git) followed by one independent fact-checker per essay; the controller then commits. Convention: commit new essays **directly to `main`**, one `article: 关键词` commit per essay.

## Shared typography (ink.css)

`src/styles/ink.css` is a **copy** of `website_duan/app/assets/css/ink.css` — the font stacks (`--reading` = LXGW WenKai for article bodies, `--sans` for UI, `--serif` for heroes), reading sizes, measure and sidebar widths shared by all three ayaseeri.com sites. Edit it in website_duan and run `website_duan/scripts/sync-ink.sh`; don't edit the copy here. Colors stay in `global.css`. The WenKai file `public/fonts/lxgw-wenkai-tc-subset.woff2` is subset to this site's characters — regenerate with `uv run --with fonttools --with brotli scripts/build-font-subset.py` (source TTF goes in the gitignored `.fontsrc/`) after adding content with new characters.

## 公司问答录栏目

`articles/` 里有两个面向公司的分类，都由 `/companies/` 目录页聚合：

- `category: 重点公司深读`：一家公司一章，按主题整理芒格的问答与原文段落，保留提问、年份和出处。frontmatter 使用 `type: qanda-chapter`、`volume`、`volumeOrder`、`chapterOrder`、`industry`、`order`、`description`。
- `category: 行业与公司对照`：一个行业一章，按「行业共性→各公司」分节，同样以问答/原文摘录为主，不使用对照表或分析长文。

正文格式：`## 第N节 ...` 分节；`**问：** ...` + `**芒格：** ...（《原文标题》）`；没有提问时只写 `**芒格：** ...（《原文标题》）`。每章至少 10 条、4 个来源、3 个小节，禁止 `跨学科透镜`、`给今天的你`、`反过来想` 等文章式小节。

`src/lib/companies.ts` 生成两卷目录，`src/lib/qanda.ts` 解析和校验问答章节；`tests/qanda.test.ts` 逐条核对引文和提问是否在标注的原文里。写手自查可跑 `python3 tools/check_qanda_article.py "articles/<file>.md"`。
