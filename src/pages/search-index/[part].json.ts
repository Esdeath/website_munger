// 站内检索索引的分片端点：/search-index/<part>.json
//
// 索引在构建期生成（见 src/lib/search-index.ts），不塞进任何页面的 HTML：
// 侧边栏搜索框和 /search 页面都在用户第一次输入时才按分片并发拉取，
// 之后走浏览器缓存；跳转路径上的页面因此零额外开销。

import type { APIRoute, GetStaticPaths } from "astro";
import { loadSiteCorpus } from "../../lib/corpus";
import { buildSearchIndexParts, searchIndexPartRoutes } from "../../lib/search-index";
import type { SearchIndexData } from "../../lib/search";

export const getStaticPaths: GetStaticPaths = () => {
  const corpus = loadSiteCorpus();
  const parts = buildSearchIndexParts(corpus);

  return searchIndexPartRoutes(corpus).map((part) => ({
    params: { part },
    props: { data: parts[part] ?? ({} as SearchIndexData) }
  }));
};

export const GET: APIRoute = ({ props }) => {
  const data = (props.data ?? {}) as SearchIndexData;

  return new Response(JSON.stringify(data), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      // 分片名不含内容哈希，部署后 CDN 会刷新目录缓存；浏览器侧给一小时
      "Cache-Control": "public, max-age=3600"
    }
  });
};
