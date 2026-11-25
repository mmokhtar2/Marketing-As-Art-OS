"""Data sufficiency core (plan section 5) and the dataset hash recorded with every result."""
import pytest

from ordi.core.audit import dataset_hash
from ordi.core.sufficiency import Requirement, evaluate


def test_meeting_every_minimum_is_sufficient():
    result = evaluate([Requirement("points", actual=24, minimum=24, floor=12)])
    assert result.level == "sufficient"
    assert result.checks[0].passed is True


def test_between_floor_and_minimum_is_limited():
    result = evaluate([Requirement("points", actual=12, minimum=24, floor=12)])
    assert result.level == "limited"
    assert result.checks[0].passed is False


def test_below_floor_is_insufficient():
    result = evaluate([Requirement("points", actual=11, minimum=24, floor=12)])
    assert result.level == "insufficient"


def test_without_a_floor_anything_below_minimum_is_insufficient():
    assert evaluate([Requirement("labelled_rows", actual=499, minimum=500)]).level == "insufficient"


def test_the_worst_requirement_decides_and_each_check_says_what_was_needed():
    result = evaluate([
        Requirement("labelled_rows", actual=900, minimum=500),
        Requirement("positives", actual=4, minimum=30),
    ])
    assert result.level == "insufficient"
    assert [c.passed for c in result.checks] == [True, False]
    assert "4" in result.checks[1].detail and "30" in result.checks[1].detail


def test_no_requirements_is_an_error_not_a_pass():
    with pytest.raises(ValueError):
        evaluate([])


def test_dataset_hash_ignores_key_order_but_not_values_or_row_order():
    a = dataset_hash([{"x": 1, "y": 2}, {"x": 3, "y": 4}])
    assert a == dataset_hash([{"y": 2, "x": 1}, {"y": 4, "x": 3}])
    assert a != dataset_hash([{"x": 1, "y": 2}, {"x": 3, "y": 5}])
    assert a != dataset_hash([{"x": 3, "y": 4}, {"x": 1, "y": 2}])
    assert len(a) == 64
