"""Build the per-check table for evals/FINAL.md from live results.csv files only.

    python -m evals.make_final <run-dir-name> [<run-dir-name> ...]

Each run dir is evals/runs/<name>/results.csv (written by `pytest evals/<file> --runs=N`). A check's status is taken
over every row (brand x run) in the dirs given: PASS only when all rows pass, FAIL when any row fails, BLOCKED when
nothing failed but something could not run. The evidence is the first non-pass evidence, else the pass count.
Nothing here invents a result: a check with no row in the given dirs is not listed.
"""
from __future__ import annotations

import csv
import sys
from collections import OrderedDict
from pathlib import Path

RUNS = Path(__file__).parent / "runs"


def load(names):
    rows = []
    for n in names:
        with open(RUNS / n / "results.csv", newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                r["_dir"] = n
                rows.append(r)
    return rows


def summarise(rows):
    by = OrderedDict()
    for r in rows:
        by.setdefault(r["check"], []).append(r)
    out = []
    for cid, rs in by.items():
        st = [r["status"] for r in rs]
        status = "FAIL" if "FAIL" in st else ("BLOCKED" if "BLOCKED" in st else "PASS")
        n_pass = st.count("PASS")
        bad = next((r for r in rs if r["status"] != "PASS"), None)
        ev = (f"{n_pass}/{len(rs)} rows passed" if bad is None
              else f"{bad['brand'] or 'all'} run {bad['run'] or '-'}: {bad['evidence'][:160] or bad['status']}")
        brands = sorted({r["brand"] for r in rs if r["brand"]})
        out.append((cid, rs[0]["engine"], status, f"{n_pass}/{len(rs)}", ",".join(brands) or "-", ev.replace("|", "/").replace("\n", " ")))
    return out


def table(rows):
    lines = ["| Check | File | Status | Rows passed | Brands | Evidence |", "|---|---|---|---|---|---|"]
    for cid, eng, status, frac, brands, ev in summarise(rows):
        lines.append(f"| {cid} | {eng} | {status} | {frac} | {brands} | {ev} |")
    return "\n".join(lines)


MANIFEST = Path(__file__).parent / "final_runs.txt"
FINAL = Path(__file__).parent / "FINAL.md"
START, END = "<!-- LIVE-RESULTS-START -->", "<!-- LIVE-RESULTS-END -->"

# Every check id of PLAN.md section 5, in catalogue order.
ALL_IDS = ([f"G{i}" for i in range(1, 11)] + [f"EM{i}" for i in range(1, 9)] + [f"CR{i}" for i in range(1, 8)]
           + [f"BD{i}" for i in range(1, 6)] + [f"AU{i}" for i in range(1, 5)] + [f"SW{i}" for i in range(1, 5)]
           + [f"IN{i}" for i in range(1, 4)] + [f"ST{i}" for i in range(1, 9)] + [f"MO{i}" for i in range(1, 6)]
           + [f"CA{i}" for i in range(1, 9)] + [f"VG{i}" for i in range(1, 12)] + [f"VL{i}" for i in range(1, 7)]
           + [f"AF{i}" for i in range(1, 4)] + ["RS1", "RS2"])
NEED = 3


def final_tag():
    """`#final-pass <tag>` in final_runs.txt: only runs of that pass ran on the final code and count toward the 3."""
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        if line.startswith("#final-pass "):
            return line.split(None, 1)[1].strip()
    return ""


def pass_tag(stage_key):
    """Stage key `final.strategy` belongs to pass `final`; a key with no dot (the first pass) belongs to `p1`."""
    return stage_key.split(".", 1)[0] if "." in stage_key else "p1"


def _outcome(statuses):
    return "FAIL" if "FAIL" in statuses else ("BLOCKED" if "BLOCKED" in statuses else "PASS")


def audit(stages):
    """runs[(check, brand)] = [(pass index, pass tag, run no, outcome, [folders])] in time order. Within a pass the stage
    keys (one per file, or per engine for RS1) are combined by (check, brand, run no) and the worst outcome counts, so
    run 2 of RS1 is a pass only when every engine passed its run 2."""
    passes = OrderedDict()
    final = final_tag()
    for key, dirs in stages.items():
        tag = pass_tag(key)
        if tag == final:
            # final-code pass: every folder listed for a stage is its own invocation, so its run numbers are offset
            # (three invocations of a file that has no run number are three runs, not one)
            rows = [dict(r, _dir=d, _off=100 * k) for k, d in enumerate(dirs) for r in load([d])]
        else:
            latest = {}
            for d in dirs:
                fresh = {}
                for r in load([d]):
                    fresh.setdefault(r["check"], []).append(dict(r, _dir=d, _off=0))
                latest.update(fresh)
            rows = [r for rs in latest.values() for r in rs]
        passes.setdefault(tag, []).extend(rows)
    runs = {}
    for idx, (tag, rows) in enumerate(passes.items()):
        grouped = OrderedDict()
        for r in rows:
            run_no = (int(r["run"]) if str(r["run"]).isdigit() else 1) + r["_off"]
            grouped.setdefault((r["check"], r["brand"] or "-", run_no), []).append(r)
        for (cid, brand, run_no), rs in grouped.items():
            runs.setdefault((cid, brand), []).append(
                (idx, tag, run_no, _outcome([r["status"] for r in rs]), sorted({r["_dir"] for r in rs})))
    for v in runs.values():
        v.sort(key=lambda x: (x[0], x[2]))
    return runs


def _trail(seq):
    n = 0
    for entry in reversed(seq):
        if entry[3] != "PASS":
            break
        n += 1
    return n


def _brand_cell(seq, final):
    """(text, trailing consecutive passes on the final code, latest outcome on the final code or None)"""
    if not seq:
        return "not run", 0, None
    counted = [x for x in seq if x[1] == final]
    if not counted:                              # only runs on earlier code: shown, not counted, no verdict
        earlier = f"PASS x{_trail(seq)}" if seq[-1][3] == "PASS" else seq[-1][3]
        return f"not run on final code (earlier code: {earlier})", 0, None
    n, last = _trail(counted), counted[-1][3]
    return (f"PASS x{n}" if last == "PASS" else last), n, last


def audit_table(stages):
    final, runs = final_tag(), audit(stages)
    lines = ["| Check | Gymshark | Second brand | Consecutive live passes (need 3) | Evidence folder | Status |",
             "|---|---|---|---|---|---|"]
    tally = {"PASS": 0, "FAIL": 0, "BLOCKED": 0, "INCOMPLETE": 0, "NOT RUN": 0}
    for cid in ALL_IDS:
        brandless = bool(runs.get((cid, "-")))
        if brandless:
            g = _brand_cell(runs[(cid, "-")], final)
            cells = [g, ("n/a (no brand)", g[1], g[2])]
        else:
            cells = [_brand_cell(runs.get((cid, b), []), final) for b in ("gymshark", "second")]
        (g_txt, g_n, g_last), (s_txt, s_n, s_last) = cells
        lasts = [x for x in (g_last, s_last) if x]
        n = min(g_n, s_n)
        entries = [e for k, v in runs.items() if k[0] == cid for e in v]
        use = [e for e in entries if e[1] == final] or entries
        folders = sorted({d for e in use for d in e[4]})
        if not lasts:
            status = "NOT RUN"
        elif "FAIL" in lasts:
            status = "FAIL"
        elif n >= NEED and len(lasts) == 2 and all(x == "PASS" for x in lasts):
            status = "PASS"
        elif "BLOCKED" in lasts:
            status = "BLOCKED"
        else:
            status = "INCOMPLETE"
        tally[status] += 1
        shown = status if status != "INCOMPLETE" else f"PASS x{n}, needs {NEED - n} more"
        lines.append(f"| {cid} | {g_txt} | {s_txt} | {n} | {', '.join(folders[-3:]) or '-'} | {shown} |")
    summary = (f"**{len(ALL_IDS)} check ids in PLAN.md section 5: {tally['PASS']} PASS (3 consecutive live passes for both "
               f"brands on the final code), {tally['INCOMPLETE']} incomplete (fewer than 3), {tally['FAIL']} FAIL, "
               f"{tally['BLOCKED']} BLOCKED, {tally['NOT RUN']} not run on the final code.** "
               f"Final-code pass tag: `{final or 'not set yet'}`.")
    return summary + "\n\n" + "\n".join(lines)


def final_pass_table(stages):
    """The final-code pass, stage by stage: folders and how many rows passed / failed / were blocked."""
    final = final_tag()
    lines = ["### Final-code pass (`--runs=3`, one file or engine at a time)", ""]
    mine = [(k, d) for k, d in stages.items() if pass_tag(k) == final and final]
    if not mine:
        return "\n".join(lines + ["No final-code run is recorded yet."])
    lines += ["| Stage | Folders (one per invocation) | PASS | FAIL | BLOCKED |", "|---|---|---|---|---|"]
    for key, dirs in mine:
        c = {"PASS": 0, "FAIL": 0, "BLOCKED": 0}
        for d in dirs:
            for r in load([d]):
                c[r["status"]] = c.get(r["status"], 0) + 1
        lines.append(f"| {key.split('.', 1)[1]} | {', '.join(dirs)} | {c['PASS']} | {c['FAIL']} | {c['BLOCKED']} |")
    return "\n".join(lines)


def manifest():
    """final_runs.txt: `<stage> <run-dir> [<run-dir> ...]` per line; a later line for the same stage replaces the earlier."""
    stages = OrderedDict()
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if parts and not parts[0].startswith("#"):
            stages[parts[0]] = parts[1:]
    return stages


def write_final():
    stages = manifest()
    rows = []
    for dirs in stages.values():
        latest = {}  # a later run dir re-running a check id (after a fix) replaces the earlier rows for that id
        for d in dirs:
            fresh = {}
            for r in load([d]):
                fresh.setdefault(r["check"], []).append(r)
            latest.update(fresh)
        rows += [r for rs in latest.values() for r in rs]
    s = summarise(rows)
    n = {k: sum(1 for x in s if x[2] == k) for k in ("PASS", "FAIL", "BLOCKED")}
    block = [START,
             f"**{len(s)} check ids with a live result: {n['PASS']} pass, {n['FAIL']} fail, {n['BLOCKED']} blocked.** "
             f"(Generated by `python -m evals.make_final --write` from `evals/final_runs.txt`; a check not listed has not run yet.)",
             "", "Stages and the run folders (`evals/runs/<folder>/results.csv`) behind them:", ""]
    block += [f"- {k}: {', '.join(v)}" for k, v in stages.items()]
    block += ["", "### Audit: every check id of PLAN.md section 5", "", audit_table(stages),
              "", final_pass_table(stages),
              "", "### Per-stage rows (first pass, earlier code)", "", table(rows), END]
    text = FINAL.read_text(encoding="utf-8")
    new = "\n".join(block)
    if START in text:
        head, rest = text.split(START, 1)
        tail = rest.split(END, 1)[1]
        text = head + new + tail
    else:
        text = text.rstrip() + "\n\n## Live results\n\n" + new + "\n"
    FINAL.write_text(text, encoding="utf-8")
    print(f"wrote {FINAL}: {n}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--write"]:
        write_final()
    else:
        print(table(load(sys.argv[1:])))
