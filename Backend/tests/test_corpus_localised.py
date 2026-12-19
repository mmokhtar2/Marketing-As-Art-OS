"""Live 2026-12-19: MENA wording from the corpus blocked a non-Gulf brand's strategy."""
from app.engines.strategy import localise_corpus


def test_gulf_framing_only_stays_for_gulf_brands():
    text = "Apply the MENA emotional trigger framework in the GCC."
    assert localise_corpus(text, ["Germany"]) == "Apply the target-market emotional trigger framework in the target-market."
    assert localise_corpus(text, ["UAE"]) == text
    assert localise_corpus(text, []) == text
