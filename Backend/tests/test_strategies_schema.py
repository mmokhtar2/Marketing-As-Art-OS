"""The production `strategies` table has no brand_name column; plans are keyed by brand_id."""
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parents[1] / "main.py").read_text(encoding="utf-8")
OPS = (Path(__file__).resolve().parents[1] / "app" / "api" / "ops.py").read_text(encoding="utf-8")


def test_strategies_are_never_written_or_filtered_by_brand_name():
    assert not re.search(r'db_insert_async\("strategies",\s*\{[^}]*"brand_name"', SRC, re.S)
    assert not re.search(r'table\("strategies"\)[^\n]*\n?[^\n]*eq\("brand_name"', SRC)
    assert "strategy_title,brand_name" not in OPS


def test_strategies_insert_uses_real_columns():
    m = re.search(r'db_insert_async\("strategies",\s*\{(.*?)\}\)', SRC, re.S)
    assert m and '"brand_id": brand_id' in m.group(1) and '"strategy_data"' in m.group(1)
