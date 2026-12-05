#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""校验「公司问答录」章节：分节、逐字问答/摘录、出处、数量和 frontmatter。

用法: python3 tools/check_qanda_article.py articles/<file>.md [...]
"""
import os
import re
import sys
import glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from source_utils import INDUSTRIES, load_sources, normalize, resolve_source

MIN_ENTRIES = 10
MIN_SOURCES = 4
MIN_SECTIONS = 3
BANNED_HEADINGS = re.compile(r"跨学科|给今天的你|反过来想|逆向|边界、误读|透镜")
ANSWER_LABEL = re.compile(r"^\*\*(?:查理[·・]?芒格|芒格)[：:]\*\*\s*")
QUESTION_LABEL = re.compile(r"^\*\*(?:问|提问|股东|网友|贝琪|主持人|采访者|记者)[：:]\*\*\s*")
SOURCE_RE = re.compile(r"[（(]《([^》]+)》[）)]\s*$")


def parse_frontmatter(text):
    match = re.match(r"^---\n(.*?)\n---", text, re.S)
    if not match:
        return None, text
    return match.group(1), text[match.end():]


def field(fm, name):
    match = re.search(rf"(?m)^{name}:\s*(.+?)\s*$", fm)
    return match.group(1).strip().strip('"') if match else ""


def split_sections(body):
    sections = []
    current = {"title": "", "paragraphs": []}
    for block in re.split(r"\n\s*\n+", body):
        block = block.strip()
        if not block:
            continue
        if block.startswith("## "):
            if current["title"] or current["paragraphs"]:
                sections.append(current)
            current = {"title": block[3:].strip(), "paragraphs": []}
        else:
            current["paragraphs"].append(block)
    if current["title"] or current["paragraphs"]:
        sections.append(current)
    return sections


def clean_answer(text):
    text = re.sub(r"The answer is", "", text)
    return text.strip()


def validate(path):
    text = open(path, encoding="utf-8").read()
    fm, body = parse_frontmatter(text)
    if fm is None:
        print(f"FAIL {path}: 缺少 frontmatter")
        return 1

    errors = []
    warnings = []

    category = field(fm, "category")
    volume = field(fm, "volume")
    industry = field(fm, "industry")
    qtype = field(fm, "type")
    declared = field(fm, "quote_count")

    if qtype != "qanda-chapter":
        errors.append("type 必须是 qanda-chapter")
    if category not in ("重点公司深读", "行业与公司对照"):
        errors.append(f"category 不合法: {category}")
    if volume != category:
        errors.append(f"volume 应与 category 一致: {volume} / {category}")
    if industry not in INDUSTRIES:
        errors.append(f"industry 不合法: {industry}")

    sources = load_sources()
    sections = split_sections(body)
    if len(sections) < MIN_SECTIONS:
        errors.append(f"小节数 {len(sections)} < {MIN_SECTIONS}")

    for section in sections:
        if BANNED_HEADINGS.search(section["title"]):
            errors.append(f"出现文章式小节标题: {section['title']}")

    entries = []
    for section in sections:
        paragraphs = section["paragraphs"]
        for index, paragraph in enumerate(paragraphs):
            match = ANSWER_LABEL.match(paragraph)
            if not match:
                continue
            answer = paragraph[match.end():].strip()
            source_match = SOURCE_RE.search(answer)
            if not source_match:
                errors.append(f"引文缺少结尾出处（《...》）: {answer[:36]}…")
                continue
            citation = source_match.group(1).strip()
            answer = answer[:source_match.start()].rstrip()
            question = ""
            if index > 0:
                qmatch = QUESTION_LABEL.match(paragraphs[index - 1])
                if qmatch:
                    question = paragraphs[index - 1][qmatch.end():].strip()
            entries.append({"section": section["title"], "question": question, "answer": answer, "citation": citation})

    cited = set()
    for entry in entries:
        source = resolve_source(entry["citation"], sources)
        if source is None:
            errors.append(f"出处无法匹配原文文件: 《{entry['citation']}》")
            continue
        cited.add(source["path"])
        for fragment in [part for part in re.split(r"……|\.\.\.|…", entry["answer"]) if part.strip()]:
            fragment = normalize(fragment).rstrip("。，；、,.;")
            if len(fragment) >= 6 and fragment not in source["text"]:
                errors.append(f"引文不在《{entry['citation']}》里: {entry['answer'][:40]}…")
                break
        if entry["question"]:
            for fragment in [part for part in re.split(r"……|\.\.\.|…", entry["question"]) if part.strip()]:
                fragment = normalize(fragment).rstrip("。，；、,.;")
                if len(fragment) >= 6 and fragment not in source["text"]:
                    warnings.append(f"提问未在《{entry['citation']}》里逐字找到（可能是自动匹配错）: {entry['question'][:40]}…")
                    break

    if len(entries) < MIN_ENTRIES:
        errors.append(f"引文条数 {len(entries)} < {MIN_ENTRIES}")
    if len(cited) < MIN_SOURCES:
        errors.append(f"不同来源数 {len(cited)} < {MIN_SOURCES}")
    if declared and declared.isdigit() and int(declared) != len(entries):
        errors.append(f"quote_count={declared} 与实际条数 {len(entries)} 不一致")

    print(f"--- {os.path.basename(path)} ---")
    print(f"小节: {len(sections)}  条数: {len(entries)}  来源: {len(cited)}")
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
    if len(sys.argv) < 2:
        print("usage: check_qanda_article.py articles/<file>.md [...]")
        sys.exit(2)
    failed = 0
    for path in sys.argv[1:]:
        failed += validate(path)
    sys.exit(1 if failed else 0)
