# Marketing As Art — permanent project rules

The product architecture and visual design are **FROZEN**. No redesigns, no new screens, no new features, no changes to the approved visual identity. Work continues as production hardening and localization only.

## Absolute content restrictions

These apply to every surface that can reach a user: UI, homepage, platform, navigation, onboarding, ARIA, search, notifications, audit logs, governance, tooltips, help text, empty and error states, reports, exports, User Guide, demo content, user-surfaceable metadata, and both languages.

1. **Never state a feature count.** Not `114`, not "114 features", not any total, and not a substitute count claim. Communicate capability and intelligence instead.
2. **Never use the phrase "Arabic Native"** — not as a capability, badge, feature, or marketing claim. Arabic is presented simply as a supported product language.
3. **Never name a specific scientific institution** — no universities, research institutions, laboratories, academic bodies, named research organizations or centres — as proof, reference, example, authority, credibility claim, citation, sample content, or AI output. Describe the scientific concept itself without naming an institution.

## Brand naming

Always **Marketing As Art**, written in full. Never abbreviated to "MAA" in user-facing content. The official circular logo (`brand/logo-mark.png`) is the sole brand mark — no alternative or abbreviated marks.

## Truthfulness rules

- Disconnected means disconnected. Simulated means simulated. Unverified means unverified.
- No fabricated intelligence, evidence, scientific authority, model claims or performance figures.
- No invented ROI, revenue lift, conversion improvement or performance percentages. Impact is described in categories (better decisions, faster execution, stronger governance, continuous learning) until real measured customer outcomes exist.
- Where backend intelligence is unavailable, never imply a disconnected capability is operational.

## Arabic localization

`baseline/ARABIC-TERMINOLOGY.md` is the authoritative terminology source (Modern Standard Arabic). No ad-hoc translations. Arabic must read as professional, concise, native enterprise product language — never literal translation from English. "Marketing As Art" is never translated. Latin-script technical identifiers stay only where the dictionary permits.

Localization mechanism: dictionary keyed by exact English source string, applied by a DOM walker, with a MutationObserver covering static content, JS-generated content, toasts, modals, drawers, confirmation dialogs, notifications, audit rows, state blocks, dynamic counters, mobile titles and lazily mounted screens. EN→AR must restore the original English source; AR→EN must never reverse-translate. Count composites preserve their numbers.

**Coverage rule:** a screen with even one unintended user-facing English string is **not** complete. Never inflate coverage.

## Sequence

`HARDEN → CONNECT → VALIDATE → LAUNCH`

Localization tranches: 1 shared chrome ✓ · 2 gateway + onboarding · 3 war room · 4 intelligence · 5 execution + operations · 6 administration · final EN/AR QA · final production QA.

The animated User Guide is a **separate deliverable started only after the UI localization and final production QA are complete**, and must not modify the frozen product.

## Slogans

The 18 rotating slogans need original MSA Arabic creative copy — paired intentionally with the English, not machine-translated. No AI clichés, generic marketing language, exaggerated scientific claims, institution names, feature counts or "Arabic Native".
