#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验「公司深读 / 行业与公司对照」文章：引文是否逐字出自标注的原文、数量和字段是否达标。

与 check_article.py 的区别：这里会核对「引文是否真的在它标注的那一篇里」，
而不只是整站语料里存在。公司篇 ≥12 条、行业篇 ≥10 条，来源 ≥4 个。
"""
import os
import re
import sys
import glob

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORPUS_DIRS = ["shareholders", "speech", "li-lu"]
COMPANY_CATEGORY = "重点公司深读"
INDUSTRY_CATEGORY = "行业与公司对照"
INDUSTRIES = {
    "consumer-brands",
    "retail-services",
    "finance-insurance",
    "tech-internet",
    "industrial-auto-aviation",
    "media-newspapers",
    "berkshire-system",
}
QUOTE_MINLEN = 6

_QUOTE_RE = re.compile('[「」『』《》〈〉“”‘’"\']')
_CITATION_RE = re.compile(r'^——《([^》]+)》.*$')


def normalize(text):
    text = text.replace("**", "")
    text = re.sub(r"[\s\u3000]", "", text)
    text = _QUOTE_RE.sub("", text)
    return text


def title_key(text):
    text = normalize(text)
    text = re.sub(r"查理[·・]?芒格", "", text)
    text = text.replace("——", "").replace("—", "").replace("-", "")
    text = text.replace("：", "").replace(":", "")
    return text


def load_sources():
    sources = []
    for directory in CORPUS_DIRS:
        for path in glob.glob(os.path.join(BASE, directory, "*.md")):
            with open(path, encoding="utf-8") as handle:
                raw = handle.read()
            body = re.sub(r"^---\n.*?\n---\n", "", raw, flags=re.S)
            heading = re.search(r"(?m)^#\s+(.+)$", body)
            title = heading.group(1).strip() if heading else os.path.splitext(os.path.basename(path))[0]
            sources.append(
                {
                    "path": os.path.relpath(path, BASE),
                    "title": title,
                    "keys": {
                        title_key(title),
                        title_key(os.path.splitext(os.path.basename(path))[0]),
                    },
                    "text": normalize(body),
                }
            )
    return sources


def resolve_source(citation, sources):
    key = title_key(citation)
    if not key:
        return None
    best = None
    best_score = 0
    for source in sources:
        for source_key in source["keys"]:
            if not source_key:
                continue
            if source_key == key:
                return source
            if key in source_key or source_key in key:
                score = min(len(key), len(source_key))
                if score > best_score:
                    best = source
                    best_score = score
    return best


def parse_quote_blocks(text):
    blocks, current = [], []
    for line in text.splitlines():
        if line.lstrip().startswith(">"):
            current.append(line.lstrip()[1:].strip())
        elif current:
            blocks.append(current)
            current = []
    if current:
        blocks.append(current)

    parsed = []
    for group in blocks:
        lines = [line for line in group if line]
        if not lines:
            continue
        joined = " ".join(lines)
        marker = "——《"
        if marker in joined:
            index = joined.rindex(marker)
            citation = joined[index:]
            quote = joined[:index].rstrip()
        else:
            quote, citation = joined, ""
        parsed.append((quote, citation))
    return parsed


def parse_frontmatter(text):
    match = re.match(r"^---\n(.*?)\n---", text, re.S)
    if not match:
        return None, ""
    return match.group(1), text[match.end():]


def main(path):
    with open(path, encoding="utf-8") as handle:
        text = handle.read()

    fm, body = parse_frontmatter(text)
    if fm is None:
        print("FAIL: 缺少 frontmatter")
        return 1

    category = re.search(r"(?m)^category:\s*(.+?)\s*$", fm)
    category = category.group(1).strip().strip('"') if category else ""
    industry = re.search(r"(?m)^industry:\s*(.+?)\s*$", fm)
    industry = industry.group(1).strip().strip('"') if industry else ""
    quote_count = re.search(r"(?m)^quote_count:\s*(\d+)", fm)
    declared = int(quote_count.group(1)) if quote_count else None

    errors = []
    warnings = []

    if category not in (COMPANY_CATEGORY, INDUSTRY_CATEGORY):
        errors.append(f"category 必须是「{COMPANY_CATEGORY}」或「{INDUSTRY_CATEGORY}」，实际为「{category}」")
    if industry not in INDUSTRIES:
        errors.append(f"industry「{industry}」不在允许列表里")
    if declared is None:
        errors.append("frontmatter 缺少 quote_count")

    sources = load_sources()
    blocks = parse_quote_blocks(body)
    cited = set()
    real_quotes = 0

    for quote, citation in blocks:
        if not quote.strip():
            continue
        real_quotes += 1
        citation_match = _CITATION_RE.fullmatch(citation.strip())
        if not citation_match:
            errors.append(f"引文缺少出处: 「{quote[:30]}…」")
            continue
        citation_title = citation_match.group(1).strip()
        source = resolve_source(citation_title, sources)
        if source is None:
            errors.append(f"出处无法匹配原文文件: 《{citation_title}》")
            continue
        cited.add(source["path"])

        fragments = [normalize(part).rstrip("。，；、,.;") for part in re.split(r"……|\.\.\.|…", quote)]
        for fragment in fragments:
            if len(fragment) >= QUOTE_MINLEN and fragment not in source["text"]:
                errors.append(
                    f"引文不在标注的《{citation_title}》里: 「{quote[:36]}…」片段「{fragment[:36]}…」"
                )

    minimum = 12 if category == COMPANY_CATEGORY else 10
    if real_quotes < minimum:
        errors.append(f"引文数 {real_quotes} < {minimum}")
    if len(cited) < 4:
        errors.append(f"不同来源数 {len(cited)} < 4")
    if declared is not None and declared != real_quotes:
        errors.append(f"quote_count={declared} 与实际引文数 {real_quotes} 不一致")

    # 软检查：frontmatter sources 与正文实际引用的来源是否对得上。
    listed = re.findall(r"(?m)^\s*-\s+(.+?)\s*$", fm.split("sources:", 1)[1]) if "sources:" in fm else []
    listed_keys = [title_key(item) for item in listed]
    for source in cited:
        source_title = next(item["title"] for item in sources if item["path"] == source)
        key = title_key(source_title)
        if listed_keys and not any(key in item or item in key for item in listed_keys):
            warnings.append(f"正文引用了《{source_title}》，但 frontmatter sources 未列出")

    print(f"--- {os.path.basename(path)} ---")
    print(f"类别: {category}  引文数: {real_quotes}  不同来源数: {len(cited)}")
    for warning in warnings:
        print(f"  [WARN] {warning}")
    if errors:
        print("FAIL")
        for error in errors:
            print(f"  [ERR] {error}")
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: check_company_article.py <article.md>")
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
