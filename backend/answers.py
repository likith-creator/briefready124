"""Read the answers a client filled in through the answer link.

Each answer is already tied to its question, so no extraction is needed. The point's value and
quote are exactly what the client typed.
"""
import re
from typing import List
from proof_lock import _utf16_offset
from rules import DECISIONS_SPEC, VAGUE_TERMS
from schemas import BriefPoint, Span

HEADER = "BriefReady answers"
CATEGORIES = {item[0] for item in DECISIONS_SPEC} | {"deliverable", "other"}
BLOCK = re.compile(r"^Q\d+ \[(\w+) \| ([^\]\n]{1,80})\][^\n]*\nA: ([^\n]+)$", re.M)
UNSURE = re.compile(r"\b(?:not sure|don'?t know|no idea|maybe|later|tbd|pata nahi)\b|\?", re.I)


def is_answer_sheet(reply: str) -> bool:
    return reply.startswith(HEADER)


def parse_answers(reply: str) -> List[BriefPoint]:
    points: List[BriefPoint] = []
    for match in BLOCK.finditer(reply):
        category, label, answer = match.group(1), match.group(2).strip(), match.group(3).strip()
        if category not in CATEGORIES or not answer:
            continue
        start = match.start(3)
        vague = any(re.search(rf"\b{re.escape(v)}\b", answer, re.I) for v in VAGUE_TERMS)
        unsure = vague or bool(UNSURE.search(answer))
        points.append(
            BriefPoint(
                id=f"answer-{len(points) + 1}",
                category=category,
                label=label,
                value=answer[:500],
                quote=answer,
                status="unclear" if unsure else "confirmed",
                reason="The answer is still vague or unsure." if unsure else None,
                proof_verified=True,
                spans=[Span(start=_utf16_offset(reply, start), end=_utf16_offset(reply, start + len(answer)))],
            )
        )
    return points
