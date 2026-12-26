import re
from typing import Dict, List, Tuple
from schemas import (
    BriefPoint,
    DecisionCategory,
    DecisionCheckItem,
    LadderQuestion,
    Span,
)

VAGUE_TERMS = [
    "modern",
    "simple",
    "clean",
    "quickly",
    "fast",
    "asap",
    "soon",
    "urgent",
    "nice",
    "sleek",
    "user-friendly",
    "professional",
    "pop",
    "cool",
    "like the last one",
    "similar to",
    "basic",
    "cheap",
    "affordable",
    "scalable",
]

# Ordered by rework risk: Scope first -> Acceptance & Deadline -> Style
DECISIONS_SPEC: List[Tuple[DecisionCategory, str, int, str, str, str]] = [
    (
        "goal",
        "Goal",
        1,
        "scope",
        "What is the main goal this project should achieve?",
        "Prevents building features that do not match the business need.",
    ),
    (
        "features",
        "Features",
        2,
        "scope",
        "What exact features or actions must visitors/users be able to do?",
        "Avoids hidden scope creep like unexpected dashboards or exports.",
    ),
    (
        "pages",
        "Pages / Scope",
        3,
        "scope",
        "How many pages or screens are needed, and what are they?",
        "Defines the core size of the build before quoting.",
    ),
    (
        "users",
        "Target Users",
        4,
        "scope",
        "Who will be using this (customers, admins, internal team)?",
        "Determines permissions, UX, and flow complexity.",
    ),
    (
        "definition_of_done",
        "Definition of Done",
        5,
        "acceptance_and_deadline",
        "What counts as 'done' and how many revision rounds are included?",
        "Stops endless post-delivery tweaks.",
    ),
    (
        "deadline",
        "Deadline",
        6,
        "acceptance_and_deadline",
        "What is the exact calendar launch date or milestone deadline?",
        "Replaces vague words like 'quickly' or 'ASAP'.",
    ),
    (
        "content",
        "Content Owner",
        7,
        "acceptance_and_deadline",
        "Who is providing the text copy, images, and logo?",
        "Missing content is a top cause of project delays.",
    ),
    (
        "responsibilities",
        "Responsibilities",
        8,
        "acceptance_and_deadline",
        "Who handles hosting, domain, deployment, and approvals?",
        "Clarifies handoff and sign-off ownership.",
    ),
    (
        "budget",
        "Budget",
        9,
        "acceptance_and_deadline",
        "What is your target budget range for this project?",
        "Aligns proposed solutions with cost expectations.",
    ),
    (
        "design_reference",
        "Design Reference",
        10,
        "style",
        "Can you share 2–3 reference sites or examples of the look you want?",
        "Turns vague style words like 'modern' into concrete direction.",
    ),
]

NUMBER_WORDS = (
    "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
    "thirteen|fourteen|fifteen|twenty|thirty"
)
MONTHS = (
    "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|"
    "sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
)
WEEKDAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday"

# (pattern, label, detail still to be asked)
FEATURES: List[Tuple[str, str, str]] = [
    (r"payment gateway|online payments?|payments?", "Payments", "which payment provider and methods"),
    (r"admin (?:dashboard|panel)", "Admin dashboard", "what the admin must be able to do"),
    (r"(?<!admin )dashboard", "Dashboard", "what the dashboard must show"),
    (r"log[- ]?in|sign[- ]?in|sign[- ]?up|authentication", "Login", "who can sign in and how"),
    (r"check[- ]?out", "Checkout", ""),
    (r"shopping cart|cart", "Cart", ""),
    (r"blog", "Blog", "who writes the posts"),
    (r"contact form", "Contact form", ""),
    (r"booking(?: system)?|book demos?|appointments?", "Booking", "how bookings are confirmed"),
    (r"(?:csv|pdf|excel) export|export", "Export", "what data is exported"),
    (r"(?:custom )?filters?", "Filters", "what users filter by"),
    (r"search", "Search", ""),
    (r"pay(?:ing)? online|(?<=and )pay|(?<=n )pay", "Payments", "which payment provider and methods"),
    (r"(?<!in )order(?:ing)?(?= [\w ]{0,20}(?:online|and pay|n pay|cakes|food))|online order(?:s|ing)?", "Ordering", "how orders are confirmed and fulfilled"),
    (r"schedul(?:e|ing) (?:visits?|appointments?|meetings?|classes)", "Scheduling", "how bookings are confirmed"),
    (r"(?:delivery|order) tracking", "Tracking", ""),
    (r"cms|content management", "CMS", ""),
    (r"live chat|chat ?bot", "Chat", ""),
    (r"notifications?", "Notifications", "which events send one"),
]

DELIVERABLE = (
    r"e-?commerce (?:website|site|store)|online (?:store|shop)|landing page|portfolio(?: (?:website|site))?|"
    r"marketing (?:website|site)|web ?app(?:lication)?|mobile app|website|web site|app|site|portal"
)

STYLE_WORDS = {
    "modern", "clean", "nice", "sleek", "pop", "cool", "professional",
    "like the last one", "similar to",
}
TIME_WORDS = {"quickly", "fast", "asap", "soon", "urgent"}
MONEY_WORDS = {"cheap", "affordable"}

NEGATION = re.compile(r"\b(?:no|not|without|don'?t|do not|doesn'?t|skip|drop|remove)\b[^,;]{0,30}$", re.I)
HEDGE = re.compile(r"\b(?:maybe|might|perhaps|possibly|if possible|not sure|optional|later)\b|\?", re.I)


def split_sentences(text: str) -> List[Tuple[int, str]]:
    """Sentences with their start offsets. A dot inside 'shop.in' does not split."""
    return [
        (m.start(), m.group())
        for m in re.finditer(r"(?:[^.!?\n;]|[.!?](?=\S))+[.!?;]?", text)
        if m.group().strip()
    ]


def run_rules_extraction(text: str) -> List[BriefPoint]:
    points: List[BriefPoint] = []
    seen = set()

    def add(category, label, value, start, end, status="confirmed", reason=None, open_detail=None):
        if (category, label) in seen:
            return
        seen.add((category, label))
        points.append(
            BriefPoint(
                id=f"pt-{len(points) + 1}",
                category=category,
                label=label,
                value=value,
                quote=text[start:end],
                status=status,
                reason=reason,
                open_detail=open_detail or None,
            )
        )

    sentences = split_sentences(text)

    def first(pattern):
        for offset, sentence in sentences:
            m = re.search(pattern, sentence, re.I)
            if m:
                return offset + m.start(), offset + m.end(), m, sentence
        return None

    hit = first(rf"(?<![\w-])(?:{DELIVERABLE})(?![\w-])")
    if hit:
        add("deliverable", "Deliverable", text[hit[0]:hit[1]], hit[0], hit[1])

    # Pages: a count, and/or a list of names
    hit = first(rf"\b(\d{{1,3}}|{NUMBER_WORDS})[- ](?:main |web ?)?(?:pages?|screens?)\b")
    names_hit = first(
        r"\b(?:home|about|pricing|contact|services|gallery|faq|portfolio)\b"
        r"(?:\s*(?:,|and|&)\s*(?:home|about|pricing|contact|services|gallery|faq|portfolio|blog)\b)+"
    )
    if hit:
        add("pages", "Page count", hit[2].group(1), hit[0], hit[1],
            open_detail=None if names_hit else "the name of each page")
    if names_hit:
        add("pages", "Page names", text[names_hit[0]:names_hit[1]], names_hit[0], names_hit[1])

    for pattern, label, detail in FEATURES:
        hit = first(rf"(?<![\w-])(?:{pattern})(?![\w-])")
        if not hit:
            continue
        start, end, m, sentence = hit
        before = sentence[: m.start()]
        matched = text[start:end]
        if NEGATION.search(before):
            add("features", label, f"Not wanted: {matched}", start, end)
        elif HEDGE.search(sentence):
            add("features", label, matched, start, end, "unclear",
                "The client is not sure this is needed.")
        else:
            add("features", label, matched, start, end, open_detail=detail)

    # Deadline
    hit = first(
        rf"\b(?:by|before|on|due|deadline(?: is)?:?)\s+(?:the\s+)?"
        rf"(?:(?:{WEEKDAYS})|\d{{1,2}}(?:st|nd|rd|th)?\s+(?:{MONTHS})|(?:{MONTHS})\s+\d{{1,2}}(?:st|nd|rd|th)?|"
        rf"\d{{1,2}}[/-]\d{{1,2}}(?:[/-]\d{{2,4}})?)\b"
        rf"|\b(?:in|within)\s+(?:\d{{1,3}}|{NUMBER_WORDS})\s+(?:days?|weeks?|months?)\b"
    )
    if hit:
        value = re.sub(r"^deadline(?: is)?:?\s*", "", text[hit[0]:hit[1]], flags=re.I)
        add("deadline", "Deadline", value, hit[0], hit[1])
    else:
        hit = first(r"\bbefore (?:the |our )(?:[\w-]+ ){0,3}?(?:conference|launch|event|festival|sale|meeting|expo|season)\b")
        if hit:
            add("deadline", "Deadline", text[hit[0]:hit[1]], hit[0], hit[1], open_detail="the calendar date")
        else:
            hit = first(r"\b(?:next (?:week|month)|end of (?:the )?(?:week|month|year)|tomorrow|tonight)\b")
            if hit:
                add("deadline", "Deadline", text[hit[0]:hit[1]], hit[0], hit[1], "unclear",
                    "A relative date. Ask for the calendar date.")

    # Budget
    money = r"(?<=budget )(?:around |about |is |of )?\d[\d,.]*\s?(?:k|lakhs?)\b|(?:₹|\$|€|£|\brs\.?|\binr|\busd)\s?\d[\d,.]*(?:\s?(?:k|lakhs?)\b)?|\b\d[\d,.]*\s?(?:k\s)?(?:rupees|dollars|inr|usd)\b"
    hit = first(money)
    if hit:
        value = text[hit[0]:hit[1]].rstrip(".,")
        add("budget", "Budget", value, hit[0], hit[0] + len(value))

    hit = first(r"\b(?:we|i)(?:'ll| will| can)?\s+(?:provide|send|share|supply|give)\b[^.!?\n;]*?\b(?:copy|text|content|logo|images?|photos?|assets)\b(?:(?:,| and| &)\s*(?:and )?(?:copy|text|content|logo|images?|photos?|assets))*")
    if hit:
        add("content", "Content owner", text[hit[0]:hit[1]], hit[0], hit[1])

    hit = first(r"\b(?:hosting|domain|deployment)\b[^.!?\n;]*\b(?:our|we|you|your)\b[^.!?\n;,]*|\b(?:we|you)(?:'ll| will)?\s+(?:handle|manage|host|deploy|maintain)\b[^.!?\n;,]*")
    if hit:
        add("responsibilities", "Responsibilities", text[hit[0]:hit[1]].strip(), hit[0], hit[1])

    hit = first(rf"\b(?:\d{{1,2}}|{NUMBER_WORDS})\s+(?:rounds? of revisions?|revision(?:s| rounds?)?)\b|\b(?:done|complete|accepted) when\b[^.!?\n;]*")
    if hit:
        add("definition_of_done", "Definition of done", text[hit[0]:hit[1]], hit[0], hit[1])

    people = r"(?:customers|students|visitors|users|members|patients|parents|staff|employees|managers|clients|sales team)"
    hit = first(rf"\b{people}\b(?:(?:,| and|;)? (?:{people}))*(?= (?:should|can|could|will|to|approve|be able)\b)")
    if not hit:
        hit = first(rf"\bfor (?:our |the )?(?:[\w-]+ ){{0,2}}?{people}\b")
        if hit:
            hit = (hit[0] + 4, hit[1])
    if hit:
        add("users", "Target users", text[hit[0]:hit[1]], hit[0], hit[1])

    hit = first(r"\b(?:goal|aim|purpose) is\b[^.!?\n;]*|\bto (?:book|sell|showcase|increase|collect|promote|generate|register)\b[^.!?\n;,]*")
    if hit:
        add("goal", "Goal", text[hit[0]:hit[1]], hit[0], hit[1])

    hit = first(r"\b(?:like|similar to|reference:?)\s+(?:https?://\S+|(?:www\.)?[\w-]+\.(?:com|in|io|org|net|co)\b)")
    if hit:
        add("design_reference", "Design reference", text[hit[0]:hit[1]].rstrip(".,"), hit[0],
            hit[0] + len(text[hit[0]:hit[1]].rstrip(".,")))

    for term in find_vague_terms(text):
        hit = first(rf"\b{re.escape(term)}\b")
        if not hit:
            continue
        cat: DecisionCategory = (
            "design_reference" if term in STYLE_WORDS
            else "deadline" if term in TIME_WORDS
            else "budget" if term in MONEY_WORDS
            else "other"
        )
        add(cat, f"Vague wording: {term}", text[hit[0]:hit[1]], hit[0], hit[1], "unclear",
            f"'{term}' is subjective/vague and needs a concrete definition.")

    return points


def find_vague_terms(text: str) -> List[str]:
    lower = text.lower()
    found = []
    for term in VAGUE_TERMS:
        if re.search(rf"\b{re.escape(term)}\b", lower):
            found.append(term)
    return found


def find_all_spans(text: str, phrase: str) -> List[Span]:
    if not phrase:
        return []
    spans: List[Span] = []
    pattern = re.compile(re.escape(phrase), re.IGNORECASE)
    for match in pattern.finditer(text):
        spans.append(Span(start=match.start(), end=match.end()))
    return spans


def build_decision_checklist(
    points: List[BriefPoint],
) -> Tuple[List[DecisionCheckItem], int]:
    """A decision is settled only when something is confirmed and nothing is still unclear."""
    checklist: List[DecisionCheckItem] = []

    for cat, title, risk_rank, _tier, _q, _why in DECISIONS_SPEC:
        cat_points = [p for p in points if p.category == cat]
        confirmed = [p for p in cat_points if p.status == "confirmed"]
        unclear = any(p.status == "unclear" for p in cat_points)
        undated = cat == "deadline" and any(p.open_detail for p in confirmed)
        settled = bool(confirmed) and not unclear and not undated
        status = "confirmed" if settled else "unclear" if cat_points and (confirmed or unclear) else "missing"
        checklist.append(
            DecisionCheckItem(category=cat, title=title, settled=settled, status=status, risk_rank=risk_rank)
        )

    return checklist, sum(item.settled for item in checklist)


FIELD_LABELS = {"pages": "Page count", "users": "Target users", "content": "Content owner",
                "definition_of_done": "Definition of done", "design_reference": "Design reference"}


def field_label(category: str) -> str:
    return FIELD_LABELS.get(category, category.replace("_", " ").capitalize())


def build_question_ladder(
    points: List[BriefPoint], checklist: List[DecisionCheckItem]
) -> List[LadderQuestion]:
    """One question for every Missing or Unclear item: scope, then acceptance, then style."""
    spec = {item[0]: item for item in DECISIONS_SPEC}
    found = []  # (tier_rank, risk_rank, order, fields)
    tier_rank = {"scope": 0, "acceptance_and_deadline": 1, "style": 2}
    covered = set()

    labels = {p.id: p.label for p in points}

    def add(category, question, why, point_id=None):
        _c, _t, rank, tier, _q, _w = spec.get(category, spec["features"])
        found.append((tier_rank[tier], rank, len(found), dict(
            category=category, tier=tier, question=question,
            why_it_matters=why, linked_point_id=point_id,
            label=labels.get(point_id) or field_label(category))))

    for pt in points:
        default = spec.get(pt.category)
        if pt.status == "unclear":
            if pt.conflict_with:
                add(pt.category, f'You mentioned both "{pt.value}" and "{pt.conflict_with}" for {pt.label.lower()}. Which one is right?',
                    "Two different answers cannot both be built.", pt.id)
            elif pt.quote and pt.proof_verified:
                add(pt.category, f'What specifically do you mean by "{pt.quote}"?',
                    pt.reason or "Vague terms lead to mismatched expectations.", pt.id)
            elif default:
                # Never repeat an unsupported claim back to the client.
                add(pt.category, default[4], default[5], pt.id)
            else:
                add(pt.category, "Is there anything else this project needs that we have not listed?",
                    "A point in the draft has no support in your message.", pt.id)
        elif pt.status == "missing":
            add(pt.category, default[4] if default else f"Could you tell us about: {pt.label}?",
                default[5] if default else "This has not been decided yet.", pt.id)
        elif pt.open_detail:
            add(pt.category, f'For "{pt.quote or pt.value}", could you confirm {pt.open_detail}?',
                "The request names it but leaves this detail open.", pt.id)
        else:
            continue
        covered.add(pt.category)

    for item in checklist:
        if not item.settled and item.category not in covered:
            if not any(p.category == item.category and p.status == "confirmed" for p in points):
                _c, _t, _r, _tier, question, why = spec[item.category]
                add(item.category, question, why)

    questions: List[LadderQuestion] = []
    asked = set()
    for _tier, _rank, _order, fields in sorted(found, key=lambda x: x[:3]):
        if fields["question"] in asked:
            continue
        asked.add(fields["question"])
        n = len(questions) + 1
        questions.append(LadderQuestion(id=f"q-{n}", priority=n, **fields))
    return questions
