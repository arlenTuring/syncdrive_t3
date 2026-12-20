#!/usr/bin/env python3
"""Make the shipped docs index match what is actually shipped.

The repo's document/README.md and _sidebar.md are the developer wiki: they link to
dev records, credentials docs and the engine whitepaper, which the release bundle
leaves out on purpose. Shipping them unchanged gives the deployed /docs/ site a page
of dead links. This drops, from the copies in the package only:
  - list items and table rows whose link target is not in the package,
  - lines that point at the developer's localhost wiki,
  - the "how to open this wiki" section (npm run docs is a dev command).

Usage: prune-shipped-doc-links.py <package document dir>
"""
import os
import re
import sys
import urllib.parse

DOC = sys.argv[1]
LINK = re.compile(r"\]\(<?([^)>\s]+)>?(?:\s+'[^']*')?\)")


def target_exists(href: str) -> bool:
    if re.match(r"^[a-z]+:", href) or href.startswith("#"):
        return True
    path = urllib.parse.unquote(href.split("#")[0]).lstrip("/")
    if not path:
        return True
    full = os.path.join(DOC, path)
    return os.path.exists(full) or os.path.exists(full + ".md")


def prune(name: str) -> int:
    file = os.path.join(DOC, name)
    if not os.path.exists(file):
        return 0
    out, dropped, skipping = [], 0, False
    for line in open(file, encoding="utf-8").read().split("\n"):
        if line.startswith("## 怎麼打開這份 Wiki"):
            skipping = True
        elif skipping and line.startswith("## "):
            skipping = False
        if skipping or "localhost" in line or "快速連結（文件站啟動後）" in line:
            dropped += 1
            continue
        links = LINK.findall(line)
        if links and line.lstrip().startswith(("-", "|")) and not all(target_exists(h) for h in links):
            dropped += 1
            continue
        out.append(line)
    text = "\n".join(out)
    # 標題底下的項目都被拿掉時，連標題一起拿掉
    text = re.sub(r"\n- \*\*[^*\n]+\*\*\n(?=\n- \*\*|\s*$)", "\n", text)
    text = re.sub(r"\n### [^\n]+\n+(?:[^\n#|]*\n)*?\| 文件 \| 說明 \|\n\|[-| ]+\|\n(?=\n|$)", "\n", text)
    open(file, "w", encoding="utf-8").write(text)
    return dropped


total = prune("README.md") + prune("_sidebar.md")
print(f"shipped docs index: dropped {total} lines that point at unshipped docs")
