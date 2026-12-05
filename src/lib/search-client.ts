// 浏览器端的检索索引加载器：按分片懒加载 /search-index/<part>.json，合并后本地检索。
//
// 和 website_duan 的做法一致：索引不进页面 payload，用户第一次聚焦或输入时才拉；
// 分片并发请求，谁先到先可检索，之后走浏览器缓存。模块级共享同一个实例，
// 所以侧边栏搜索框和 /search 页面在同一页上不会重复下载。

import {
  searchIndex as runSearch,
  type SearchHit,
  type SearchIndexData
} from "./search";

export type SearchIndexStatus = "idle" | "loading" | "ready" | "partial" | "error";

export interface SearchIndexLoader {
  readonly status: SearchIndexStatus;
  readonly loadedParts: number;
  readonly partCount: number;
  readonly loadedEntries: number;
  load: () => Promise<void>;
  reload: () => Promise<void>;
  search: (query: string, options?: { limit?: number }) => { results: SearchHit[]; total: number };
  subscribe: (listener: () => void) => () => void;
}

export interface SearchIndexLoaderOptions {
  /** 测试注入用；默认取全局 fetch */
  fetchImpl?: typeof fetch;
}

async function fetchJson(fetchImpl: typeof fetch, url: string): Promise<SearchIndexData> {
  const response = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as SearchIndexData;
}

export function createSearchIndexLoader(
  parts: readonly string[],
  options: SearchIndexLoaderOptions = {}
): SearchIndexLoader {
  const index: SearchIndexData = {};
  const listeners = new Set<() => void>();

  let status: SearchIndexStatus = "idle";
  let loadedParts = 0;
  let loadedEntries = 0;
  let request: Promise<void> | null = null;

  const partCount = parts.length;
  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  function load(): Promise<void> {
    if (request || status === "ready") {
      return request ?? Promise.resolve();
    }

    status = "loading";
    notify();

    const fetchImpl = options.fetchImpl ?? (typeof globalThis.fetch === "function" ? globalThis.fetch : null);

    if (!fetchImpl || !partCount) {
      status = "error";
      request = null;
      notify();
      return Promise.resolve();
    }

    request = Promise.all(
      parts.map((part) =>
        fetchJson(fetchImpl, `/search-index/${encodeURIComponent(part)}.json`)
          .then((data) => {
            let added = 0;
            for (const [key, entry] of Object.entries(data ?? {})) {
              if (!entry || key in index) {
                continue;
              }
              index[key] = entry;
              added += 1;
            }
            loadedEntries += added;
            loadedParts += 1;
            notify();
          })
          .catch(() => {
            // 单片失败不阻塞其它分片；整体状态在 Promise.all 之后汇总
          })
      )
    ).then(() => {
      if (loadedParts === partCount) {
        status = "ready";
      } else if (loadedParts > 0) {
        status = "partial";
      } else {
        status = "error";
        // 全部失败时允许下次输入自动重试
        request = null;
      }
      notify();
    });

    return request;
  }

  /** 网络恢复后重试：清掉已合并的分片再拉一次 */
  function reload(): Promise<void> {
    for (const key of Object.keys(index)) {
      delete index[key];
    }
    loadedParts = 0;
    loadedEntries = 0;
    status = "idle";
    request = null;
    notify();
    return load();
  }

  function search(query: string, searchOptions: { limit?: number } = {}) {
    return runSearch(index, query, { limit: searchOptions.limit });
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    get status() {
      return status;
    },
    get loadedParts() {
      return loadedParts;
    },
    get partCount() {
      return partCount;
    },
    get loadedEntries() {
      return loadedEntries;
    },
    load,
    reload,
    search,
    subscribe
  };
}

const sharedLoaders = new Map<string, SearchIndexLoader>();

/** 同一份分片名单复用同一个加载器：侧边栏与 /search 页面共享一次下载。 */
export function getSearchIndexLoader(parts: readonly string[]): SearchIndexLoader {
  const key = parts.join("|");
  let loader = sharedLoaders.get(key);
  if (!loader) {
    loader = createSearchIndexLoader(parts);
    sharedLoaders.set(key, loader);
  }
  return loader;
}
