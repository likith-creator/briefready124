import re
from typing import List, Optional, Tuple
from rules import VAGUE_TERMS
from schemas import AuditEvent, BriefPoint, Span

_QUOTE_CLASSES = {'"': '["“”]', "“": '["“”]', "”": '["“”]', "'": "['‘’]", "‘": "['‘’]", "’": "['‘’]"}


def _utf16_offset(text: str, index: int) -> int:
    """Browsers count an emoji as two characters; Python counts one."""
    return len(text[:index].encode("utf-16-le")) // 2


def quote_pattern(quote: str) -> Optional[re.Pattern]:
    """Match the quote ignoring case, spacing and quote style, on whole words only."""
    words = quote.split()
    if not words:
        return None
    body = r"\s+".join(
        "".join(_QUOTE_CLASSES.get(ch, re.escape(ch)) for ch in word) for word in words
    )
    if words[0][0].isalnum():
        body = r"(?<!\w)" + body
    if words[-1][-1].isalnum():
        body = body + r"(?!\w)"
    return re.compile(body, re.IGNORECASE)


def find_quote(text: str, quote: str) -> List[Span]:
    pattern = quote_pattern(quote)
    if not pattern:
        return []
    return [
        Span(start=_utf16_offset(text, m.start()), end=_utf16_offset(text, m.end()))
        for m in pattern.finditer(text)
    ]


def apply_proof_lock(
    original_text: str, points: List[BriefPoint]
) -> Tuple[List[BriefPoint], List[str], List[AuditEvent]]:
    """
    Verifies every point's quote exists in original_text.
    Emits structured AuditEvents for live telemetry in the Workspace UI.
    """
    warnings: List[str] = []
    audit_log: List[AuditEvent] = []

    def log(pt, action, detail, spans=()):
        audit_log.append(
            AuditEvent(point_id=pt.id, label=pt.label, action=action, detail=detail, spans=list(spans))
        )

    for pt in points:
        pt.proof_verified = False
        pt.spans = []
        if pt.status == "missing":
            pt.quote = None
            continue

        raw_quote = (pt.quote or "").strip().strip('"').strip("'")
        if not raw_quote:
            if pt.status == "confirmed":
                pt.status = "unclear"
                msg = "INTERCEPTED: Downgraded CONFIRMED → UNCLEAR (no supporting quote provided)."
                pt.reason = pt.intercepted_reason = msg
                warnings.append(f"'{pt.label}' downgraded (missing quote).")
                log(pt, "INTERCEPTED", msg)
            continue

        spans = find_quote(original_text, raw_quote)
        if not spans:
            pt.status = "unclear"
            msg = f'INTERCEPTED: Quote "{raw_quote}" not found verbatim in client message.'
            pt.reason = pt.intercepted_reason = msg
            warnings.append(f"'{pt.label}' downgraded (quote not found).")
            log(pt, "INTERCEPTED", msg)
            continue

        pt.proof_verified = True
        pt.spans = spans
        if any(re.search(rf"\b{re.escape(v)}\b", raw_quote, re.I) for v in VAGUE_TERMS):
            pt.status = "unclear"
            msg = f'Vague wording detected in "{raw_quote}"; flagged for clarification.'
            pt.reason = pt.reason or msg
            pt.intercepted_reason = msg
            log(pt, "DOWNGRADED_VAGUE", msg, spans)
        else:
            log(pt, "VERIFIED", f'Exact match "{raw_quote}" at chars [{spans[0].start}..{spans[0].end}].', spans)

    return points, warnings, audit_log
