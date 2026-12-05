#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Q&A checker 共用的原文加载、标题归一化和出处匹配。"""
import os
import re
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
