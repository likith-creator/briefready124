# Testing

## Automated
30 back-end tests (`cd backend && pytest -q tests`) and a browser test of the main journeys (`e2e/browser_test.py`).

## Test requests
25 written client messages in `backend/eval/cases.json`, each listing what must and must not be found.
20 were used to improve the rules; 5 were held back. Run with `python eval/run_eval.py` from `backend`.
The check is whether each expected category is found, not whether every value is worded correctly.

| Rules-only mode | Before fixes | After fixes |
|---|---|---|
| Main: requests fully correct | 13 / 20 | 18 / 20 |
| Main: expected items found | 37 / 49 | 46 / 49 |
| Held back: requests fully correct | 3 / 5 | 3 / 5 |
| Held back: expected items found | 7 / 10 | 8 / 10 |
| Confirmed points without a matching quote | 0 | 0 |

Known misses: Hinglish feature wording (rules mode is English only) and some phrasings such as
"buy it from our site" or "register for events".

| AI mode (first run, 26 Dec) | Result |
|---|---|
| Main: requests fully correct | 18 / 20 |
| Main: expected items found | 45 / 49 |
| Held back: requests fully correct | 3 / 5 |
| Held back: expected items found | 7 / 10 |
| Confirmed points without a matching quote | 0 |

After this run, vague-word flagging was fixed and the AI instructions were clarified using the misses,
including two from the held-back set, so later held-back scores are not an untouched check.

| AI mode (second run, 27 Dec, after fixes) | Result |
|---|---|
| Main: requests fully correct | 19 / 20 |
| Main: expected items found | 48 / 49 |
| Held back (two were used for fixes): requests fully correct | 5 / 5 |
| Held back: expected items found | 10 / 10 |
| Confirmed points without a matching quote | 0 |

The one miss (who handles hosting) was then fixed in code and covered by an automated test.
AI answers can vary between runs.

## User trials
Not yet done.
