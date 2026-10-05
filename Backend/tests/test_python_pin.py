"""T11: one Python version, stated the same way in every place that chooses it.

Render does not read runtime.txt (a Heroku convention). It takes the version
from the PYTHON_VERSION environment variable, then a .python-version file at
the repository root, then its own default (3.14.x for services created after
11 February 2026). So render.yaml must set PYTHON_VERSION, and it must match
runtime.txt and the version CI tests on.
"""
import re
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent


def _render_python_version() -> str | None:
    text = (BACKEND / "render.yaml").read_text(encoding="utf-8")
    m = re.search(r"-\s*key:\s*PYTHON_VERSION\s*\n\s*value:\s*['\"]?([0-9.]+)['\"]?", text)
    return m.group(1) if m else None


def _runtime_txt() -> str:
    return (BACKEND / "runtime.txt").read_text(encoding="utf-8").strip().removeprefix("python-")


def _ci_python_versions() -> list[str]:
    text = (REPO / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    return re.findall(r"python-version:\s*['\"]?([0-9.]+)['\"]?", text)


def test_render_yaml_pins_python_through_the_variable_render_reads():
    assert _render_python_version() is not None


def test_render_runtime_and_ci_state_the_same_full_version():
    pinned = _runtime_txt()
    assert re.fullmatch(r"\d+\.\d+\.\d+", pinned), "Render needs a fully qualified version"
    assert _render_python_version() == pinned
    assert _ci_python_versions() == [pinned]
