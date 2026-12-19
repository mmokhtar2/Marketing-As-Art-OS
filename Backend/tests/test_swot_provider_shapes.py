"""Live 2026-12-19: Groq answered SWOT quadrants with the items' opening braces
missing, every reply was thrown away, and the quality gate blocked an empty SWOT."""
import pytest

import main

ITEM = '"text":"Niche focus on the UAE","source":"inferred","reasoning":"one line"'


@pytest.mark.parametrize("reply", [
    '{"strengths":[' + ITEM + '},{' + ITEM + '}]}',        # first brace missing (as logged)
    '{"weaknesses": [' + ITEM + '}, ' + ITEM + '}]}',      # every opening brace missing
    '{"strengths":[' + ITEM + ',' + ITEM + ']}',           # no item braces at all
])
def test_items_with_missing_braces_are_recovered(reply):
    (items,) = main.parse_json_response(reply).values()
    assert len(items) == 2 and all(i["text"] == "Niche focus on the UAE" for i in items)


def test_good_json_is_untouched():
    assert main.parse_json_response('{"a":["text",{"text":"x"}]}') == {"a": ["text", {"text": "x"}]}


def test_prose_is_still_refused():
    with pytest.raises(ValueError):
        main.parse_json_response("Sorry, I cannot help with that.")
