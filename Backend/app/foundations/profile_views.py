"""Audience and Brand DNA shaping (PLAN.md W11, W12; checks AU1-AU4, BD1-BD5).

Structure and arithmetic are decided here; the model supplies wording.
"""
from __future__ import annotations

import re
from typing import Any, Optional

import colorsys

from . import markets as _markets
from . import pilot_guards as _pg

PERSONA_FIELDS = ("motivations", "objections", "purchase_triggers", "price_tier", "messaging_angle",
                  "ranked_channels", "device_behaviour", "inputs_used", "pain_points")
MAX_INPUT_SHARE = 0.40
INTERNAL_TARGETING = re.compile(r"\b\d{2}\s*-\s*\d{2}\s+(generation|demographic|demo|bracket|cohort|segment)\b", re.I)


def _check(cid: str, name: str, evidence: list, critical: bool = True) -> dict:
    return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": critical,
            "evidence": [str(e)[:200] for e in evidence[:5]]}


# ───────────────────────── Audience ─────────────────────────
def persona_prompt_rules(age_range: Optional[tuple], canonical_markets: list[str]) -> str:
    rules = ["One persona must be the product's CORE user: set \"segment\": \"core user\" and put the main "
             "activity the product is used for in \"core_activity\" (the main thing customers use THIS brand's "
             "product for, taken from the inputs above), and mention it in that persona's motivations."]
    if age_range:
        lo, hi = age_range
        young_hi = min(hi, max(lo + 6, 24) if lo <= 24 else lo + (hi - lo) // 3)
        rules.append(f"At least one persona must be aged {lo}-{young_hi}.")
    if canonical_markets:
        specific = [m for m in canonical_markets if m.lower() != "global"] or canonical_markets
        rules.append('Each persona has "market": exactly one of ' + ", ".join(canonical_markets)
                     + '. Spread the personas across ' + ", ".join(specific)
                     + ' (do not give every persona the same market); put the city in "location".')
    return "\n".join(rules)


def _age(p: dict) -> Optional[int]:
    m = re.search(r"(\d{1,2})", str(p.get("age") or p.get("age_range") or ""))
    return int(m.group(1)) if m else None


def shape_personas(parsed: dict, canonical_markets: list[str], conflicts: list) -> dict:
    personas = [p for p in (parsed.get("personas") or []) if isinstance(p, dict)]
    counts: dict[str, int] = {}
    for p in personas:
        if p.get("device_behavior") and not p.get("device_behaviour"):
            p["device_behaviour"] = p["device_behavior"]
        if canonical_markets and not p.get("market"):
            p["market"] = _markets.canonical_name(str(p.get("location") or "")) or None
        if p.get("market") and canonical_markets:
            name = _markets.canonical_name(str(p["market"])) or str(p["market"])
            p["market"] = name if name.lower() in {m.lower() for m in canonical_markets} else None
        for cat in p.get("inputs_used") or []:
            counts[str(cat)] = counts.get(str(cat), 0) + 1
    total = sum(counts.values())
    parsed["input_weights"] = {k: round(v / total, 3) for k, v in counts.items()} if total else {}
    parsed["input_weight_method"] = ("share of all persona input references; no single input may exceed "
                                     f"{MAX_INPUT_SHARE:.0%}")
    parsed["input_conflicts"] = list(conflicts or [])
    parsed["personas"] = personas
    return parsed


def persona_checks(parsed: dict, age_range: Optional[tuple], canonical_markets: list[str]) -> list[dict]:
    ps = parsed.get("personas") or []
    au1 = [] if 4 <= len(ps) <= 5 else [f"{len(ps)} personas"]
    ages = [_age(p) for p in ps]
    if age_range:
        lo, hi = age_range
        au1 += [f"{p.get('name')}: age {a} outside {lo}-{hi}" for p, a in zip(ps, ages) if a is None or not lo <= a <= hi]
        if lo <= 24 and not any(a is not None and a <= max(lo + 6, 24) for a in ages):
            au1.append("no persona in the youngest age band")
    core = [p for p in ps if str(p.get("segment", "")).lower() == "core user"]
    if not core:
        au1.append("no persona is marked as the product's core user")
    elif not any(str(p.get("core_activity") or "").strip() for p in core):
        au1.append("the core user persona does not name the product's main activity (core_activity)")
    au2 = [f"{p.get('name')} missing {[f for f in PERSONA_FIELDS if not p.get(f)]}"
           for p in ps if any(not p.get(f) for f in PERSONA_FIELDS)]
    au3 = [f"{p.get('name')}: location '{p.get('location')}' is outside the brand's markets"
           for p in ps if canonical_markets and not p.get("market")]
    weights = parsed.get("input_weights") or {}
    au4 = ([f"{k} contributes {v:.0%}" for k, v in weights.items() if v > MAX_INPUT_SHARE]
           or ([] if weights else ["no input weights could be computed"]))
    # Reported pass/fail but NOT blocking: the Audience route already retries once
    # with these failures as correction text and, when its time budget is used
    # up, ships the best attempt with the failures listed (an existing,
    # deliberate behaviour). The failures are visible on the quality gate.
    return [_check("AU1", "4 to 5 personas inside the target age range, incl. the youngest band and the core user", au1, False),
            _check("AU2", "every persona has all required fields", au2, False),
            _check("AU3", "persona markets are inside the canonical market list", au3, False),
            _check("AU4", f"no single input contributes more than {MAX_INPUT_SHARE:.0%}", au4, False)]


# ───────────────────────── Brand DNA ─────────────────────────
def _rgb(h: str):
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _lum(h: str) -> float:
    lin = [v / 255 / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in _rgb(h)]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast_ratio(a: str, b: str) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def colour_pairings(colours: list[str]) -> tuple[list[dict], list[dict]]:
    """Every foreground/background pair of the brand colours with its WCAG
    contrast ratio. Allowed for text at 4.5:1 or better; banned below that."""
    valid = [c for c in colours if re.fullmatch(r"#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", str(c).strip())]
    allowed, banned = [], []
    for fg in valid:
        for bg in valid:
            if fg == bg:
                continue
            ratio = round(contrast_ratio(fg, bg), 2)
            row = {"foreground": fg, "background": bg, "contrast_ratio": ratio,
                   "rule": "WCAG AA body text needs 4.5:1"}
            (allowed if ratio >= 4.5 else banned).append(row)
    return allowed, banned


def colour_name(h: str) -> str:
    """A plain word for a hex colour (black, white, grey, red, blue ...), so the role map reads as sentences."""
    try:
        r, g, b = (v / 255 for v in _rgb(h))
    except Exception:
        return str(h)
    hue, light, sat = colorsys.rgb_to_hls(r, g, b)
    if light < 0.12:
        return "black"
    if light > 0.92:
        return "white"
    if sat < 0.12:
        return "light grey" if light > 0.6 else ("mid grey" if light > 0.35 else "dark grey")
    deg = hue * 360
    word = ("red" if deg < 15 or deg >= 345 else "orange" if deg < 45 else "yellow" if deg < 70 else "green" if deg < 160
            else "teal" if deg < 190 else "blue" if deg < 255 else "purple" if deg < 295 else "pink")
    return ("dark " if light < 0.3 else "light " if light > 0.7 else "") + word


def colour_role_map(colours: list[str]) -> dict:
    """The colour rules in plain language: which colour plays which role, which text-on-background pairs are
    safe to use, and which pairs to avoid. Contrast is computed (WCAG), never guessed by the model."""
    valid = list(dict.fromkeys(str(c).strip() for c in colours
                               if re.fullmatch(r"#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", str(c).strip())))
    if not valid:
        return {}
    order = sorted(valid, key=_lum)
    roles = []
    for i, c in enumerate(order):
        role = ("primary" if i == 0 else "secondary" if i == len(order) - 1 else "accent" if i == 1 else "neutral")
        if len(order) == 1:
            role = "primary"
        roles.append({"colour": c, "name": colour_name(c), "role": role})
    allowed, banned = colour_pairings(valid)
    use = [{"text": a["foreground"], "on": a["background"], "ratio": a["contrast_ratio"],
            "plain": f"{colour_name(a['foreground']).capitalize()} text on {colour_name(a['background'])} is easy to read."}
           for a in allowed]
    avoid = [{"text": b["foreground"], "on": b["background"],
              "plain": f"Do not put {colour_name(b['foreground'])} text on {colour_name(b['background'])}: it is hard to read."}
             for b in banned]
    summary = []
    if use:
        best = sorted(use, key=lambda u: -u["ratio"])[:3]
        summary.append("Use for text: " + "; ".join(f"{u['text']} on {u['on']}" for u in best) + ".")
    if avoid:
        summary.append(f"Keep {len(avoid)} pairing{'s' if len(avoid) != 1 else ''} out of text (they are hard to read); "
                       "use those colours for shapes, borders and backgrounds only.")
    return {"roles": roles, "text_on_background": use, "never_for_text": avoid, "summary": summary}


_DISPARAGE = re.compile(r"\b(inferior|worse|weak\w*|fails?|failing|poor\w*|overpriced|lack\w*|outdated|cheap\w*|"
                        r"unlike|better\s+than|alternative\s+to|instead\s+of|rather\s+than|versus|vs\.?|"
                        r"lagging|behind|struggl\w+|stuck|mediocre|bland|generic)\b", re.I)
_SENT_SPLIT = re.compile(r"(?<=[.!?])\s+")


def enforce_positioning(dna: dict, brand_name: str, competitor_names: list[str], supported: set,
                        fallback_text: str) -> list[str]:
    """Positioning never contrasts with, or disparages, a competitor unless the Fact Sheet supports what is said,
    and is always phrased as the brand's own strength. Sentences that fail are removed; if nothing is left the
    brand's own strength statement (`fallback_text`) is used. Returns internal flags."""
    flags: list[str] = []
    names = [n for n in competitor_names if n]
    pat = _pg._name_pattern(names)
    key = lambda n: re.sub(r"[^a-z0-9]", "", str(n).lower())
    ok_names = {key(n) for n in supported}
    for field in ("positioning_statement", "competitive_advantage"):
        text = dna.get(field)
        if not isinstance(text, str) or not text.strip() or not pat:
            continue
        kept = []
        for sent in _SENT_SPLIT.split(text.strip()):
            m = pat.search(sent)
            if not m:
                kept.append(sent)
                continue
            if key(m.group(1)) in ok_names and not _DISPARAGE.search(sent):
                kept.append(sent)
            else:
                flags.append(f"removed competitor contrast from {field}: {sent[:80]}")
        new = " ".join(kept).strip()
        if not new:
            new = fallback_text
        dna[field] = new
    return flags


def shape_brand_dna(dna: dict, slogan: str, colours: list[str], competitor_names: list[str],
                    competitor_facts: dict, brand_name: str = "", product: str = "") -> dict:
    dna["slogan"] = slogan or dna.get("slogan") or ""
    dna["primary_slogan"] = dna["slogan"]
    dna["tagline_alternatives"] = [t for t in (dna.get("tagline_alternatives") or [])
                                   if isinstance(t, dict) and t.get("text") and t.get("rationale")]
    allowed, banned = colour_pairings(colours)
    dna["allowed_pairings"], dna["banned_pairings"] = allowed, banned
    dna["colour_role_map"] = colour_role_map(colours)

    diffs = []
    for d in dna.get("key_differentiators") or []:
        if not isinstance(d, dict) or not d.get("text"):
            continue
        proofs = [p for p in (d.get("proof_points") or []) if isinstance(p, dict)]
        sourced = next((p for p in proofs if p.get("url")), None)
        if sourced:
            diffs.append({"text": d["text"], "source_url": sourced["url"], "reasoning": sourced.get("reasoning") or ""})
        else:
            why = next((p.get("reasoning") for p in proofs if p.get("reasoning")), None)
            diffs.append({"text": d["text"], "inferred": True,
                          "reasoning": why or "Inferred from the brand's own inputs; no external source was read."})
    for d in diffs:
        d["text"] = _pg.strip_bullet(d["text"])
        # one template everywhere: claim + (source link | Inferred + one-line reason)
        d["source_label"] = d["source_url"] if d.get("source_url") else f"Inferred: {d['reasoning']}"
    dna["differentiators"] = diffs

    supported = {e.get("name") or "" for e in (competitor_facts or {}).values()
                 if isinstance(e, dict) and e.get("fetch_status") == "sourced" and e.get("positioning_claim")}
    own = (brand_name or "This brand")
    strength = (f"{own} stands for {slogan}" if slogan else
                f"{own} is built around {product}" if product else f"{own} has a clear point of view in its category")
    dna["positioning_flags"] = enforce_positioning(dna, brand_name, competitor_names, supported, strength.rstrip(".") + ".")

    # BD5: anything said about a competitor points at the Fact Sheet field it comes from
    statements = []
    by_name = {re.sub(r"[^a-z0-9]", "", str(e.get("name", "")).lower()): e
               for e in (competitor_facts or {}).values() if isinstance(e, dict)}
    for name in competitor_names:
        entry = by_name.get(re.sub(r"[^a-z0-9]", "", name.lower()))
        if entry:
            for fld in ("positioning_claim", "price_tier", "community_strength"):
                if entry.get(fld):
                    statements.append({"competitor": entry.get("name") or name, "statement": entry[fld],
                                       "fact_sheet_field": fld, "fetch_status": entry.get("fetch_status"),
                                       "source_url": entry.get("source_url")})
        else:
            statements.append({"competitor": name, "fact_sheet_field": "none yet",
                               "statement": "No Competitor Fact Sheet entry exists for this competitor yet; "
                                            "run a SWOT or Competitor Radar analysis to create one.",
                               "inferred": True})
    dna["competitor_statements"] = statements
    return dna


def brand_dna_checks(dna: dict, slogan: str, colours: list[str]) -> list[dict]:
    blob = str(dna)
    vg = dna.get("voice_guide") if isinstance(dna.get("voice_guide"), dict) else {}
    bd1 = ([] if not slogan or dna.get("slogan") == slogan else ["the primary slogan is not the brand's own slogan"]) \
        + ([] if dna.get("tagline_alternatives") else ["no tagline alternative with a rationale"])
    bd2 = [f"voice guide has {len(vg.get(k) or [])} {k}" for k in ("dos", "donts") if len(vg.get(k) or []) < 5] \
        + ([f"{len(vg.get('sample_captions') or [])} sample captions"] if len(vg.get("sample_captions") or []) < 3 else []) \
        + [m.group(0) for m in INTERNAL_TARGETING.finditer(blob)]
    bd3 = [f"{c} missing from the colour map" for c in colours if str(c).upper() not in blob.upper()]
    if len(colours) >= 2 and not (dna.get("allowed_pairings") or dna.get("banned_pairings")):
        bd3.append("no colour pairings")
    diffs = dna.get("differentiators") or []
    bd4 = ([] if diffs else ["no differentiators"]) + [
        str(d)[:80] for d in diffs if not (d.get("source_url") or (d.get("inferred") and d.get("reasoning")))]
    return [_check("BD1", "primary slogan is the brand's own; alternatives carry a rationale", bd1),
            _check("BD2", "voice guide: 5 do, 5 don't, 3 captions, no internal targeting phrases", bd2),
            _check("BD3", "all brand colours in the role map with computed pairings", bd3),
            _check("BD4", "every differentiator has a source or an inferred label with reasoning", bd4)]


# ───────────────────── verified-complete fallback personas ─────────────────────
REQUIRED_PERSONA_FIELDS = ("name", "motivations", "objections", "pain_points", "purchase_triggers", "price_tier",
                           "messaging_angle", "ranked_channels", "device_behavior", "inputs_used")


def persona_complete(p: Any) -> bool:
    """A persona is shown only when every required field is present and non-empty."""
    if not isinstance(p, dict):
        return False
    for f in REQUIRED_PERSONA_FIELDS:
        v = p.get(f)
        if f == "device_behavior":
            v = v or p.get("device_behaviour")
        if not v or (isinstance(v, (list, tuple)) and not [x for x in v if str(x).strip()]):
            return False
        if isinstance(v, str) and not v.strip():
            return False
    return True


def _pick(vals: list, i: int, n: int = 2) -> list:
    vals = [str(v).strip() for v in vals if str(v).strip()]
    if not vals:
        return []
    return [vals[(i + k) % len(vals)] for k in range(min(n, len(vals)))]


def fallback_personas(*, industry: str, product: str, markets: list, age_range: Optional[tuple],
                      categories: dict, need: int, existing: list, has_core_user: bool) -> list[dict]:
    """Complete personas built only from the Brand Profile and the audience inputs, used when generation could not
    produce enough complete ones. Nothing is invented about people: each persona is a labelled segment whose
    motivations, objections and channels are the brand's own stated inputs, rotated so the segments differ.
    Returns fewer than `need` when the inputs are too thin to build a complete one."""
    def vals(label: str) -> list:
        return [str(v).strip() for v in (categories.get(label) or []) if str(v).strip()]

    segments = vals("Customer type") or vals("Business type")
    taken = {str(p.get("name", "")).lower() for p in existing if isinstance(p, dict)}
    segments = [s for s in segments if s.lower() not in taken]
    generic = ["Core customer", "Considered buyer", "New-to-brand buyer", "Loyal repeat buyer"]
    segments += [g for g in generic if g.lower() not in taken and g not in segments]
    drivers, pains, goals = vals("Customer drivers"), vals("Pain points"), vals("Goals")
    channels, buying, tech = vals("Channels"), vals("Buying behavior"), vals("Technographics")
    product = product or industry or "the product"
    out: list[dict] = []
    for i, seg in enumerate(segments):
        if len(out) >= need:
            break
        motivations = _pick(drivers or goals, i) or [f"Wants {product} that fits the {industry or 'category'}"]
        pain = _pick(pains, i) or [f"Finding the right {product} without wasting time or money"]
        objections = _pick(pains[::-1] or buying, i) or [f"Not sure {product} is worth the price"]
        triggers = _pick(goals or drivers, i + 1) or [f"A clear reason to choose {product} now"]
        used = [lbl for lbl, v in (("Customer type", vals("Customer type")), ("Customer drivers", drivers),
                                   ("Pain points", pains), ("Goals", goals), ("Channels", channels),
                                   ("Buying behavior", buying), ("Technographics", tech)) if v]
        for core in ("Industry", "Product or service", "Target customers"):
            if len(used) >= 3:
                break
            used.append(core)
        p = {"name": seg, "occupation": "Segment from your audience inputs", "motivations": motivations,
             "objections": objections, "pain_points": pain, "purchase_triggers": triggers,
             "price_tier": (_pick(buying, i, 1) or ["Matches the price position of your offer"])[0],
             "messaging_angle": f"Speak to {seg.lower()} about what {product} does for them",
             "ranked_channels": _pick(channels, i, 3) or ["Your primary platform"],
             "device_behavior": (_pick(tech, i, 1) or ["Not specified in your inputs"])[0],
             "content_preferences": f"Clear, specific content about {product}",
             "day_in_the_life": f"{seg} comparing options for {product} before choosing.",
             "inputs_used": used, "built_from": "brand profile"}
        if age_range:
            p["age"] = (age_range[0] + age_range[1]) // 2
        if markets:
            p["market"] = markets[i % len(markets)]
            p["location"] = markets[i % len(markets)]
        if not has_core_user and not out:
            p["segment"], p["core_activity"] = "core user", product
        out.append(p)
    return [p for p in out if persona_complete(p)]
