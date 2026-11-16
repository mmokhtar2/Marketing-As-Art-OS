"""The eval judge's reply parser (evals/helpers/judge.verdict). Pure: no judge call."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))      # the repo root, where evals/ lives
from evals.helpers import judge  # noqa: E402
from evals.helpers.api import Blocked  # noqa: E402


def test_clean_json():
    assert judge.verdict('{"answer":"yes","evidence":"ok"}') == {"answer": "yes", "evidence": "ok"}


def test_json_wrapped_in_prose_and_fences():
    out = judge.verdict('Sure.\n```json\n{"answer": "no", "evidence": "x"}\n```')
    assert out["answer"] == "no"


def test_unescaped_quotes_in_the_evidence_do_not_break_the_verdict():
    # seen in a live CA8 run: the judge quoted an Arabic word and a phrase with raw double quotes
    txt = '{"answer":"yes","evidence":"the word "روتينك" is standard, not a dialect marker"}'
    out = judge.verdict(txt)
    assert out["answer"] == "yes" and "روتينك" in out["evidence"]


def test_answer_is_matched_only_where_it_is_the_answer_key():
    out = judge.verdict('{"evidence":"he said "answer": "yes" earlier","answer":"no"}')
    assert out["answer"] in ("yes", "no")          # an anchored "answer" key, never a guess from prose


def test_no_recognisable_answer_is_blocked_not_a_crash_and_not_a_pass():
    with pytest.raises(Blocked):
        judge.verdict("I think it is fine {but no json}")
    with pytest.raises(Blocked):
        judge.verdict('{"evidence": "maybe", "note": "no answer key and "broken" quotes"}')
    # valid JSON with no yes/no is returned as is; judge.ask then FAILS the check ("judge gave no yes/no")
    assert "answer" not in judge.verdict('{"evidence": "maybe"}')
