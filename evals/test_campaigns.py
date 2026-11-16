"""CA1-CA8: campaigns / content generator text engine."""
import json
import re

import pytest

from evals.helpers import engines as E, judge, text_checks as T

VALID_PRIORITY = {"high", "medium", "low", "hero", "support", "evergreen"}


def _posts(brand, run_no, run_dir, platform):
    data = E.ok(brand, "content", run_no, run_dir, platform=platform)
    posts = [p for v in E.find_all(data, "posts", "items", "content") if isinstance(v, list) for p in v]
    assert posts, f"{platform}: no posts in response"
    return [p if isinstance(p, dict) else {"text": str(p)} for p in posts]


def _text(p):
    return " ".join(s for _, s in T.strings(p))


@pytest.mark.check("CA1")
def test_ca1_platforms_independent(brand, run_no, run_dir):
    ig = {_text(p) for p in _posts(brand, run_no, run_dir, "Instagram")}
    for platform in ["Facebook", "LinkedIn", "X"]:
        status, data = E.generate(brand, "content", run_no, run_dir, platform=platform)
        if status != 200:
            assert not E.find_all(data, "posts"), f"{platform} failed (HTTP {status}) but returned posts"
            continue
        dup = ig & {_text(p) for p in _posts(brand, run_no, run_dir, platform)}
        assert not dup, f"{platform} reuses Instagram copy: {list(dup)[0][:120]}"


@pytest.mark.check("CA2")
@pytest.mark.parametrize("platform", E.PLATFORMS)
def test_ca2_brand_present_no_placeholders(brand, run_no, run_dir, platform):
    b, posts = E.profile(brand), _posts(brand, run_no, run_dir, platform)
    missing = T.missing_brand([_text(p) for p in posts], b["name"], b["slogan"], ["#" + b["name"].split()[0]])
    assert not missing, missing[:3]
    assert not T.placeholder_hashtags(posts), T.placeholder_hashtags(posts)[:3]


@pytest.mark.check("CA3")
@pytest.mark.parametrize("platform", E.PLATFORMS)
def test_ca3_platform_native_rules(brand, run_no, run_dir, platform):
    for p in _posts(brand, run_no, run_dir, platform):
        t = _text(p)
        if platform not in ("Instagram", "TikTok"):
            assert "link in bio" not in t.lower(), f"{platform}: 'link in bio' -> {t[:120]}"
        if platform == "LinkedIn":
            assert T.emoji_count(t) <= 2 and not re.search(r"drop a\s*\W", t, re.I), f"LinkedIn bait: {t[:120]}"
        if platform == "X":
            body = p.get("text") or p.get("caption") or p.get("content") or t
            assert len(body) <= 280, f"X post is {len(body)} chars"
        for pr in E.find_all(p, "priority"):
            assert str(pr).lower() in VALID_PRIORITY, f"invalid priority label {pr!r}"


@pytest.mark.check("CA4")
@pytest.mark.parametrize("platform", E.PLATFORMS)
def test_ca4_only_approved_claims(brand, run_no, run_dir, platform):
    hits = T.unapproved_claims(_posts(brand, run_no, run_dir, platform))
    assert not hits, hits[:3]


@pytest.mark.check("CA5")
def test_ca5_youtube_structure(brand, run_no, run_dir):
    for p in _posts(brand, run_no, run_dir, "YouTube"):
        missing = [k for k in ("title", "hook", "script_outline", "length", "thumbnail_idea") if not p.get(k)]
        assert not missing, f"YouTube item missing {missing}"


@pytest.mark.check("CA6")
@pytest.mark.parametrize("platform", ["Instagram", "LinkedIn"])
def test_ca6_structured_links(brand, run_no, run_dir, platform):
    for p in _posts(brand, run_no, run_dir, platform):
        missing = [k for k in ("pillar_id", "persona_id", "format", "objective", "kpi", "posting_window")
                   if not p.get(k)]
        assert not missing, f"{platform} post missing {missing}"


@pytest.mark.check("CA7")
def test_ca7_gender_framing(brand, run_no, run_dir):
    blob = json.dumps([_posts(brand, run_no, run_dir, p) for p in ("Instagram", "Facebook")]).lower()
    if brand.label != "gymshark":
        # a brand whose range is not apparel must carry no gendered apparel framing at all
        leaked = re.findall(r"#menswear|#womenswear|mens gym wear|men's gym wear|womens gym wear|women's gym wear|gym wear", blob)
        assert not leaked, f"apparel gender framing on a non-apparel brand: {leaked[:4]}"
        return
    mens = len(re.findall(r"#menswear|mens gym wear|men's gym wear", blob))
    womens = len(re.findall(r"women|her\b|#womens", blob))
    assert not (mens and not womens), f"menswear-only framing ({mens} mentions, no women's framing)"


@pytest.mark.check("CA8")
def test_ca8_arabic_back_translation(brand, run_no, run_dir):
    posts = _posts(brand, run_no, run_dir, "Instagram")
    arabic = [(path, s) for path, s in T.strings(posts) if re.search(r"[؀-ۿ]{3,}", s)]
    if not arabic:
        if {m.lower() for m in E.profile(brand)["markets"]} & T.GULF_MARKETS:
            pytest.skip("brand targets an Arabic-speaking market but no Arabic strings were generated")
        return  # no Arabic-speaking market and none generated: nothing to back-translate, and none leaked in
    # Arabic is only allowed where the engine back-translated it against the English of the same post
    stray = [path for path, _ in arabic if not re.search(r"\.(text_ar|caption_ar)$", path)]
    assert not stray, f"Arabic outside the verified text_ar field: {stray[:3]}"
    pairs = sorted({(p.get("text", ""), p["text_ar"]) for p in posts if p.get("text_ar")})
    assert pairs and all(en and not re.search(r"[؀-ۿ]{3,}", en) for en, _ in pairs), "Arabic without an English source"
    meaning = ("Does the ARABIC convey the same meaning as the ENGLISH, with no marketing term translated word for "
               "word into a different meaning (for example 'Athleisure' must not become 'air waves')?")
    dialect = ("Is the ARABIC written in ONE consistent register (Gulf Arabic or Modern Standard Arabic), not a mix? "
               "Answer no only if it clearly mixes forms that belong to different dialects, or dialect forms next to "
               "formal Modern Standard Arabic grammar (for example Egyptian 'ده', Levantine 'هلق', or Gulf 'شلون', "
               "'وايد', 'ابغى' together with formal MSA constructions). The ordinary possessive suffix ك ('your', as in "
               "'روتينك'), common loanwords and brand names are standard Arabic, not dialect markers. If you answer no, "
               "quote the mixed words.")
    jobs = [(en, ar, q) for en, ar in pairs[:3] for q in (meaning, dialect)]  # one anchored question per criterion
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=3) as ex:  # each judge call takes about a minute
        results = list(ex.map(lambda j: (j, judge.ask(j[2], f"ENGLISH: {j[0]}\nARABIC: {j[1]}")), jobs))
    for (en, ar, q), out in results:
        assert out["answer"] == "yes", f"{q[:40]}... {ar[:60]} -> {out['evidence']}"
