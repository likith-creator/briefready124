"""Compare the points found in a client's reply with the points already in the brief."""
from typing import List, Optional
from rules import field_label
from schemas import BriefPoint, MergeDiff

# A project has one of each of these, so any wording of it is the same field.
SINGLE_VALUE = {"deliverable", "goal", "deadline", "budget", "definition_of_done"}


def _norm(value: str) -> str:
    return " ".join(value.lower().split())


def _is_vague(point: BriefPoint) -> bool:
    return point.label.startswith("Vague wording")


def _find_match(existing: List[BriefPoint], inc: BriefPoint, used: set) -> Optional[BriefPoint]:
    same_cat = [p for p in existing if p.category == inc.category and p.id not in used]
    for p in same_cat:
        if _norm(p.label) == _norm(inc.label):
            return p
    if inc.category in SINGLE_VALUE and same_cat:
        # Prefer the stated value over a vague word in the same category.
        return sorted(same_cat, key=_is_vague)[0]
    # A concrete answer resolves a vague or open item in the same category.
    if inc.status == "confirmed":
        for p in same_cat:
            if p.status != "confirmed":
                return p
    return None


def compare(
    existing: List[BriefPoint], incoming: List[BriefPoint], answers: bool = False
) -> List[MergeDiff]:
    diffs: List[MergeDiff] = []
    used: set = set()
    taken = {p.id for p in existing}
    counter = 0

    for inc in incoming:
        match = _find_match(existing, inc, used)
        inc = inc.model_copy(update={"source": "reply"})

        if match is None:
            counter += 1
            while f"reply-{counter}" in taken:
                counter += 1
            inc.id = f"reply-{counter}"
            taken.add(inc.id)
            diffs.append(MergeDiff(id=inc.id, tag="new", after=inc))
            continue

        used.add(match.id)
        inc.id = match.id
        # An answer to "which provider?" adds a detail; it does not contradict the point.
        if answers and match.status == "confirmed" and match.open_detail and inc.status == "confirmed":
            inc.value = f"{match.value}: {inc.value}"
            diffs.append(MergeDiff(id=inc.id, tag="resolved", before=match, after=inc))
            continue
        if answers and _is_vague(match):
            inc.label = field_label(inc.category)
        same = _norm(match.value) == _norm(inc.value)
        if _is_vague(inc) and match.status == "confirmed":
            continue  # a vague word never overrides a stated answer
        if same and (match.status == inc.status or match.status == "confirmed"):
            tag = "unchanged"
        elif match.status == "confirmed" and inc.status == "confirmed":
            tag = "conflict"
        elif inc.status == "confirmed":
            tag = "resolved"
        elif match.status == "confirmed":
            tag = "conflict"
        else:
            tag = "changed"
        diffs.append(MergeDiff(id=inc.id, tag=tag, before=match, after=inc))

    return diffs
