# Proof index

One row per task. Status is one of `DONE`, `PARTIAL`, `BLOCKED`. This is the copy on `integration/launch-1`; it lists every task whose proof file is on this branch. Each task branch carried its own snapshot of this file, so every merge into `integration/launch-1` conflicted on this file only; each conflict was resolved by keeping one row per task, with the status from that task's own proof file.

| Task | Title | Status | Branch | Date | Proof |
|---|---|---|---|---|---|
| T01 | Fix the sign-up confirmation and password-reset links | DONE | `task/T01-sign-up-confirmation-r2` | 2026-10-05 | [T01.md](T01.md) |
| T02 | Instant sign-up notification to the founder | DONE | `task/T02-founder-notify-final` (= `task/T02-founder-notify-b` + name/link fix; supersedes `task/T02-founder-notify` and `-proof`) | 2026-10-06 | [T02.md](T02.md) |
| T03 | Review-mode onboarding: waiting screen and approval | DONE | `task/T03-review-mode-r2` | 2026-10-06 | [T03.md](T03.md) |
| T04 | Workspace build tools, no empty pages, customer emails | DONE | `task/T04-workspace-build-r2` | 2026-10-06 | [T04.md](T04.md) |
| T05 | Hide or label everything that has no working backend | DONE | `task/T05-roadmap-labels` | 2026-10-05 | [T05.md](T05.md) |
| T06 | Remove claims the code cannot back | DONE | `task/T06-remove-unbacked-claims-r2` | 2026-10-05 | [T06.md](T06.md) |
| T07 | Automation picker and post buttons tell the truth | DONE | `task/T07-truthful-actions` | 2026-10-05 | [T07.md](T07.md) |
| T08 | One verified set of product numbers | DONE | `task/T08-verified-claims-r2` | 2026-10-06 | [T08.md](T08.md) |
| T09 | One source for the version label, and clean start-up | DONE | `task/T09-version-label-r2` | 2026-10-06 | [T09.md](T09.md) |
| T10 | Fix lint and make it blocking | DONE | `task/T10-blocking-lint` | 2026-10-05 | [T10.md](T10.md) |
| T11 | Pin one Python version | PARTIAL | `task/T11-pin-python` | 2026-10-05 | [T11.md](T11.md) |
| T12 | Browser end-to-end tests in CI | DONE | `task/T12-e2e-ci-r2` | 2026-10-06 | [T12.md](T12.md) |
| T38 | Telegram as a two-way channel between the founder and the platform | DONE | `task/T38-telegram-channel-r2` | 2026-10-06 | [T38.md](T38.md) |
| T40 | Remove the dead browser-test workflow | DONE | `task/T40-remove-dead-playwright-workflow` | 2026-10-11 | [T40.md](T40.md) |
| T39 | The review gate must refuse when it cannot check | DONE | `task/T39-review-gate-fail-closed` | 2026-10-11 | [T39.md](T39.md) |
| T37 | Fix a defect found in live testing: build-brand-dna | DONE | `task/T37-build-brand-dna` | 2026-10-10 | [T37-build-brand-dna.md](T37-build-brand-dna.md) |
