"""Rejects any explanation claim the result does not back (plan sections 2 and 7).

The plain summary goes through the same checks (summary_problems).

Four checks, each of which alone rejects the text:
  1. every number outside a quotation appears in the result;
  2. every quoted name appears in the result;
  3. every line is one of the sentences that this result supports (ordi.core.explain.lines). This is what stops
     a correct number being attached to the wrong thing, or an unbacked claim that uses no number at all;
  4. causal words appear only on a result that earned them (ordi.core.wording).
"""
from __future__ import annotations

import re
from typing import Any

from ordi.core import wording

_QUOTED = re.compile(r"“([^”]*)”")
_NUMBER = re.compile(r"(?<![\w.])-?\d+(?:\.\d+)?")


def _walk(value: Any, strings: set, numbers: set) -> None:
    from ordi.core.explain import clean, number

    if isinstance(value, dict):
        for item in value.values():
            _walk(item, strings, numbers)
    elif isinstance(value, (list, tuple)):
        for item in value:
            _walk(item, strings, numbers)
    elif isinstance(value, str):
        strings.add(clean(value))
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        numbers.add(number(value))


def _unbacked(texts: list[str], result: dict[str, Any], supported: set) -> list[str]:
    """What is wrong with these sentences for this result."""
    strings: set = set()
    numbers: set = set()
    # The written texts are excluded, so a text can never vouch for itself.
    _walk({k: v for k, v in result.items() if k not in ("explanation", "plain_summary")}, strings, numbers)
    found = []
    earned = wording.earned(result)
    for line in texts:
        if not earned:
            found += [f"causal wording is not allowed: {term}" for term in wording.causal_terms(line)]
        found += [f"unknown name: {name}" for name in _QUOTED.findall(line) if name not in strings]
        found += [f"number not in the result: {n}" for n in _NUMBER.findall(_QUOTED.sub("", line))
                  if n not in numbers]
        if line not in supported:
            found.append(f"unsupported statement: {line[:120]}")
    return found


def problems(text: str, result: dict[str, Any]) -> list[str]:
    """Why `text` may not be shown for `result`. An empty list means it may."""
    from ordi.core.explain import lines

    if not text or not text.strip():
        return ["empty explanation"]
    return _unbacked(text.split("\n"), result, set(lines(result)))


def summary_problems(result: dict[str, Any]) -> list[str]:
    """Why the result's plain summary may not be shown. It must be exactly the templated one: no free text."""
    from ordi.core import summary

    given = result.get("plain_summary")
    if not given:
        return ["empty summary"]
    try:
        expected = summary.build(result)
    except (KeyError, IndexError, TypeError, StopIteration) as missing:
        return [f"the result lacks what its summary needs: {type(missing).__name__}"]
    if expected is None:
        return ["this result supports no summary"]
    found = [] if given == expected else ["the summary is not the one the templates give"]
    for part in summary.PARTS:
        found += _unbacked(list(given.get(part) or []), result, set(expected[part]))
    return found + [f"comparison wording is not allowed: {term}" for term in wording.framing(result)]
