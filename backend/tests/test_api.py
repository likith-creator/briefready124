import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi.testclient import TestClient

import main

SAMPLE = "Hi, we need a modern website built quickly before the annual conference."
REPLY = "I need five pages, a payment gateway and an admin dashboard."


@pytest.fixture(autouse=True)
def no_key_no_limit(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    main._hits.clear()


client = TestClient(main.app)


def analyze(text, mode="rules_only"):
    r = client.post("/api/analyze", json={"text": text, "mode": mode})
    assert r.status_code == 200, r.text
    return r.json()


def merge(points, reply):
    r = client.post("/api/merge", json={"points": points, "reply": reply, "mode": "rules_only"})
    assert r.status_code == 200, r.text
    return r.json()["diffs"]


def js_slice(text, span):
    return text.encode("utf-16-le")[span["start"] * 2 : span["end"] * 2].decode("utf-16-le")


# Proof Lens: every quoted point highlights the right text
@pytest.mark.parametrize("text", [
    SAMPLE,
    "🚀🎉 Need a sleek online store ASAP with login,\ncheckout and payments. Budget ₹40,000.",
    "Happy to chat. We want an app for our students, 3 screens, by 12 Jan.",
])
def test_every_quoted_point_highlights_its_quote(text):
    data = analyze(text)
    quoted = [p for p in data["points"] if p["quote"]]
    assert quoted
    for p in quoted:
        assert p["spans"], p
        assert js_slice(data["original_text"], p["spans"][0]).lower() == p["quote"].lower()


def test_quote_is_matched_on_whole_words_only():
    data = analyze("We are happy to appoint you.")
    assert not [p for p in data["points"] if p["category"] == "deliverable"]


# Question Ladder: every Missing or Unclear item has a ranked question
def test_ladder_covers_everything_and_is_ordered():
    data = analyze(SAMPLE)
    linked = {q["linked_point_id"] for q in data["questions"]}
    asked = {q["category"] for q in data["questions"]}
    assert all(p["id"] in linked for p in data["points"] if p["status"] != "confirmed")
    assert all(d["category"] in asked for d in data["decisions"] if not d["settled"])
    tiers = [["scope", "acceptance_and_deadline", "style"].index(q["tier"]) for q in data["questions"]]
    assert tiers == sorted(tiers)


def test_intercepted_claims_are_never_repeated_to_the_client():
    data = analyze("Build a modern website quickly.", "simulate_hallucination")
    assert sum(e["action"] == "INTERCEPTED" for e in data["audit_log"]) == 2
    assert not any("$5,000" in q["question"] or "5 pages" in q["question"] for q in data["questions"])


def test_recompute_drops_answered_question():
    data = analyze(SAMPLE)
    points = data["points"]
    for p in points:
        if p["category"] == "design_reference":
            p.update(status="confirmed", value="Like stripe.com", source="user")
    r = client.post("/api/recompute", json={"original_text": data["original_text"], "points": points}).json()
    assert not any(q["category"] == "design_reference" for q in r["questions"])
    assert r["settled_count"] == data["settled_count"] + 1


# Reply Merge: the worked example in the product PDF
def test_reply_merge_pdf_example():
    data = analyze(SAMPLE)
    diffs = merge(data["points"], REPLY)
    by_label = {d["after"]["label"]: d for d in diffs}
    assert by_label["Page count"]["tag"] == "new"
    assert by_label["Page count"]["after"]["value"] == "five"
    assert by_label["Payments"]["after"]["status"] == "confirmed"
    assert "provider" in by_label["Payments"]["after"]["open_detail"]
    assert by_label["Admin dashboard"]["tag"] == "new"
    assert not any(d["after"]["category"] == "design_reference" for d in diffs)


def test_adding_a_feature_never_overwrites_another():
    data = analyze("We need a website with login.")
    diffs = merge(data["points"], "Also add a blog and search.")
    assert [d["tag"] for d in diffs] == ["new", "new"]
    ids = [p["id"] for p in data["points"]] + [d["after"]["id"] for d in diffs]
    assert len(ids) == len(set(ids))


def test_contradiction_is_a_conflict():
    data = analyze("We need five pages.")
    (diff,) = merge(data["points"], "Actually keep it to one page.")
    assert diff["tag"] == "conflict"


def test_concrete_date_resolves_vague_deadline():
    data = analyze("Need a website ASAP.")
    (diff,) = merge(data["points"], "The deadline is Friday.")
    assert diff["tag"] == "resolved"


def test_same_reply_twice_changes_nothing():
    data = analyze("We need a website with login.")
    first = merge(data["points"], "Add a blog.")
    again = merge(data["points"] + [first[0]["after"]], "Add a blog.")
    assert [d["tag"] for d in again] == ["unchanged"]


# Reliability
@pytest.mark.parametrize("body", [{"text": ""}, {"text": "   "}, {"text": "x" * 4001}, {}])
def test_bad_input_is_rejected(body):
    assert client.post("/api/analyze", json=body).status_code == 422


@pytest.mark.parametrize("text", ["?", "😀😀😀", "a" * 4000, "<script>alert(1)</script>", "((([[["])
def test_odd_input_does_not_crash(text):
    analyze(text)


def test_auto_without_key_says_so():
    data = analyze(SAMPLE, "auto")
    assert data["engine_used"] == "rules_only"
    assert data["warnings"]


def test_model_failure_falls_back(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setattr(main, "_call_groq", lambda *a: (_ for _ in ()).throw(RuntimeError()))
    assert analyze(SAMPLE, "auto")["engine_used"] == "rules_only"


def test_one_bad_ai_point_does_not_discard_the_rest():
    points = main._parse_points({"points": [
        {"category": "nonsense", "label": "x", "status": "confirmed"},
        {"category": "goal", "label": "Goal", "value": "sell", "status": "Confirmed"},
    ]})
    assert [p.category for p in points] == ["goal"]


def test_rate_limit(monkeypatch):
    monkeypatch.setattr(main, "RATE_LIMIT", 2)
    codes = [client.post("/api/analyze", json={"text": "hi", "mode": "rules_only"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_ai_mode_keeps_open_detail_and_vague_words(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setattr(main, "_call_groq", lambda *a: main._parse_points({"points": [
        {"category": "features", "label": "Payments", "value": "UPI", "quote": "UPI payment",
         "status": "confirmed", "open_detail": "the provider"}]}))
    data = analyze("Ek modern app chahiye with UPI payment", "auto")
    assert data["engine_used"] == "groq"
    assert data["points"][0]["open_detail"] == "the provider"
    assert any(p["label"] == "Vague wording: modern" for p in data["points"])


def test_ai_empty_answer_is_accepted():
    assert main._parse_points({"points": []}) == []


def test_goal_that_repeats_features_is_dropped():
    points = main._parse_points({"points": [
        {"category": "features", "label": "Payments", "quote": "pay fees online", "status": "confirmed"},
        {"category": "goal", "label": "Goal", "quote": "pay fees online and see a list", "status": "confirmed"},
        {"category": "goal", "label": "Goal", "quote": "to get more members", "status": "confirmed"},
    ]})
    kept = main._drop_echoed_goal(points)
    assert [p.quote for p in kept if p.category == "goal"] == ["to get more members"]


def test_vague_words_survive_a_broad_ai_quote(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setattr(main, "_call_groq", lambda *a: main._parse_points({"points": [
        {"category": "deliverable", "label": "Deliverable", "quote": "modern website quickly", "status": "confirmed"}]}))
    categories = {p["category"] for p in analyze("Build a modern website quickly.", "auto")["points"]}
    assert {"deliverable", "design_reference", "deadline"} <= categories


def test_responsibilities_kept_if_ai_omits_them(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "x")
    monkeypatch.setattr(main, "_call_groq", lambda *a: [])
    data = analyze("We have a domain already, you handle hosting and deployment.", "auto")
    assert any(p["category"] == "responsibilities" and p["proof_verified"] for p in data["points"])


def test_deadline_value_drops_the_lead_in():
    (point,) = [p for p in analyze("Deadline is Friday.")["points"] if p["category"] == "deadline"]
    assert point["value"] == "Friday"
    assert point["quote"] == "Deadline is Friday"


# Client answer link
def sheet(questions, answers):
    lines = ["BriefReady answers"]
    for i, (q, a) in enumerate(zip(questions, answers), 1):
        lines += [f"Q{i} [{q['category']} | {q['label']}] {q['question']}", f"A: {a}"]
    return "\n".join(lines)


def test_answers_land_on_the_right_field_with_proof():
    data = analyze("We need a website with payments. 😀")
    by_label = {q["label"]: q for q in data["questions"]}
    qs = [by_label["Payments"], by_label["Budget"], by_label["Deadline"]]
    reply = sheet(qs, ["UPI and cards", "40k", "not sure yet"])
    diffs = {d["after"]["label"]: d for d in merge(data["points"], reply)}
    assert diffs["Payments"]["tag"] == "resolved"
    assert diffs["Payments"]["after"]["value"] == "payments: UPI and cards"
    assert diffs["Budget"]["after"]["status"] == "confirmed"
    assert diffs["Deadline"]["after"]["status"] == "unclear"
    for d in diffs.values():
        assert js_slice(reply, d["after"]["spans"][0]) == d["after"]["quote"]


def test_question_wording_is_never_treated_as_the_clients_words():
    data = analyze("We need a website.")
    q = next(q for q in data["questions"] if q["label"] == "Goal")
    (diff,) = merge(data["points"], sheet([q], ["sell cakes"]))
    assert diff["after"]["quote"] == "sell cakes"
