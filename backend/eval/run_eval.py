"""Run the test requests and report misses.

Usage, from the backend folder:  python eval/run_eval.py        (rules mode)
                                 python eval/run_eval.py auto   (AI mode, needs GROQ_API_KEY)
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import main  # noqa: E402  (loads .env)
from proof_lock import apply_proof_lock  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
mode = "auto" if "auto" in sys.argv else "rules_only"
cases = json.load(open(os.path.join(os.path.dirname(__file__), "cases.json"), encoding="utf-8"))
totals = {}
unsupported = fallbacks = 0

for case in cases:
    points, engine, _ = main._extract(case["text"], mode)
    points, _, _ = apply_proof_lock(case["text"], points)
    found = {p.category for p in points}
    missed = [c for c in case["want"] if c not in found]
    wrong = [c for c in case["avoid"] if c in found]
    unsupported += sum(p.status == "confirmed" and not p.proof_verified for p in points)
    fallbacks += mode == "auto" and not engine.startswith("groq")
    t = totals.setdefault(case["split"], [0, 0, 0, 0])
    t[0] += not missed and not wrong
    t[1] += 1
    t[2] += len(case["want"]) - len(missed)
    t[3] += len(case["want"])
    if missed or wrong:
        print(f"#{case['id']} missed={missed} wrong={wrong}: {case['text']}")
    if mode == "auto":
        time.sleep(8)  # stay inside the free plan's per-minute token limit

print(f"\nMode: {mode}")
for split, (ok, n, hit, want) in totals.items():
    print(f"{split}: {ok}/{n} requests fully correct, {hit}/{want} expected items found")
print(f"Confirmed points without a matching quote: {unsupported}")
if fallbacks:
    print(f"WARNING: AI was not used for {fallbacks} requests, so these are not AI results.")
