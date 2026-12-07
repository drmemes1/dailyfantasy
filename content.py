"""Reads trivia.txt and kindness.txt. Used by lines.py (the build) and by any checking script."""


def blocks(path):
    """Split a file into blocks of 'key: value' lines separated by blank lines. Lines starting with # are notes."""
    out, cur = [], {}
    for ln in open(path, encoding="utf-8"):
        ln = ln.strip()
        if ln.startswith("#"):
            continue
        if not ln:
            if cur:
                out.append(cur); cur = {}
            continue
        k, _, v = ln.partition(":")
        cur[k.strip().lower()] = v.strip()
    if cur:
        out.append(cur)
    return out


def missions(path="kindness.txt"):
    return [ln.strip() for ln in open(path, encoding="utf-8") if ln.strip() and not ln.startswith("#")]
