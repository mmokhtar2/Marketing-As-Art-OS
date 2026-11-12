# Baseline (Phase 1, no fixes applied)

Run: `evals/runs\20261112-213202\results.csv` on branch `plan/maa-os-checks-and-fixes` (main at d81784f). Command: `pytest evals -q --runs=1`.

**84 check ids: 12 failing, 72 blocked, 0 passing.**

Status per check id: FAIL = at least one case failed; BLOCKED = could not run (hard external constraint), never counted as a pass.

## Blocked: why

- `PILOT_GYMSHARK_PASSWORD` is not set, so no check that needs a pilot login could run. Same for the second synthetic brand (`PILOT_SECOND_EMAIL`, `PILOT_SECOND_PASSWORD`, `PILOT_SECOND_BRAND_ID`), which does not exist yet.
- [JUDGE] checks also need `JUDGE_BASE_URL`, `JUDGE_API_KEY`, `JUDGE_MODEL`; browser checks need `MAA_FRONTEND_URL` and the `playwright` package.
- To run them: set those variables in your own terminal, then `pytest evals -q --runs=3` from the repo root.

## Results

| Check | Status | Cases (fail/blocked/pass) | First evidence |
|---|---|---|---|
| AF1 | FAIL | 1/0/0 | ['Frontend\\app\\(dashboard)\\vision-lab\\page.tsx:208: const [isAutoFixing, setIsAutoFixing] = useState(false);', 'Fr...────────────', 'Frontend\\app\\(dashboard)\\visio |
| AF2 | FAIL | 1/0/0 | 17 references, e.g. ['Backend\\tests\\test_image_generation_mode.py:20: but then no auto-fix/follow-up creative" -- the follow-up creative', 'Frontend\\app\\(dashboard)\\ |
| AF3 | BLOCKED | 0/2/0 | MAA_FRONTEND_URL not set for the real-browser check |
| AU1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| AU2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| AU3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| AU4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| BD1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| BD2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| BD3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| BD4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| BD5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA2 | BLOCKED | 0/12/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA3 | BLOCKED | 0/12/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA4 | BLOCKED | 0/12/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA6 | BLOCKED | 0/4/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA7 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CA8 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| CR6 | BLOCKED | 0/2/0 | covered by CR1 for Gymshark |
| CR7 | BLOCKED | 0/4/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| EM1 | FAIL | 37/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM2 | FAIL | 1/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM3 | FAIL | 3/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM4 | FAIL | 7/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM5 | FAIL | 5/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM6 | FAIL | 5/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM7 | FAIL | 1/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| EM8 | FAIL | 1/0/0 | no server-side validator app.services.email_policy: No module named 'app.services.email_policy' |
| G1 | BLOCKED | 0/8/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G2 | BLOCKED | 0/14/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G4 | BLOCKED | 0/14/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G5 | BLOCKED | 0/8/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G6 | BLOCKED | 0/6/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G7 | BLOCKED | 0/8/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G8 | BLOCKED | 0/6/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G9 | BLOCKED | 0/14/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| G10 | BLOCKED | 0/14/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| IN1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| IN2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| IN3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| MO1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| MO2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| MO3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| MO4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| MO5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| RS1 | BLOCKED | 0/96/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| RS2 | FAIL | 1/0/1 | health endpoint does not check configured model ids against the providers' live /models lists assert ([]) |
| ST1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST6 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST7 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| ST8 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| SW1 | BLOCKED | 0/8/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| SW2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| SW3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| SW4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG2 | BLOCKED | 0/4/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG5 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG6 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG7 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG8 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG9 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG10 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VG11 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VL1 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VL2 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VL3 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VL4 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
| VL5 | FAIL | 1/0/0 | BANDED IN BROWSER label on the Visual Lab page assert 'BANDED IN BROWSER' not in "'USE CLIENT...>\n );\n}\n" 'BANDED IN BROWSER' is contained here: " PREFIX="BANDED IN BR |
| VL6 | BLOCKED | 0/2/0 | env var PILOT_GYMSHARK_PASSWORD is not set |
