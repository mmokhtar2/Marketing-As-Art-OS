# Phase 5C, UI: the demo pages' three tabs

`/demo/ordi/<industry>/?tab=dashboard|decisions|report`. Dashboard is the default. The pages stay static: no API
route, worker call, sign-in or stored data.

| Tab | Content |
|---|---|
| Dashboard | One headline tile per result; forecast line with 80% and 95% bands; allocation bars; schedule timeline; route table; risk percentiles; model measures; treatment interval; for optimisations the simple-rule comparison, the three settings, constraints and the ±10% strip |
| Decisions | The plain summary; for optimisations a recommended option with its trade-offs; a Decision Trace; a "Send for human review" button that only marks the page; the industry's stored refusals |
| Report | The page as before, byte for byte the same markup |

A bare `#section` address from before the tabs still opens the Report tab at that section.

## The truth rule

`Frontend/lib/ordi-demo/view-model.ts` (`buildViewModel(sample)`) is the only source of the new tabs' content. Every
number is a figure with a derivation (`value`, `percent`, `count`, `min`, `max`, `key`) and the stored paths it uses;
every stored sentence or name carries its path. The components write both into the markup (`data-num`, `data-text`).

`Frontend/__tests__/ordi-trace.ts` reads the markup back for all ten industries, loads the files of `docs/ordi/`,
recomputes each figure with its own arithmetic, and reports any digit that is not traced, in text or in a spoken
attribute. Bar lengths and chart coordinates are geometry and are not covered.

Words the tabs write themselves carry no digits, and the causal wording and "your current process" guards apply to
them.

## Themes

The site is dark only. A light theme is defined for these pages alone (`components/ordi/ordi-theme.css`) and follows
the visitor's system setting. In dark mode the pages now have a translucent backdrop, so that text stays readable over
the animated background; the Report tab's markup is unchanged but it looks darker than before.

## Measured (local production build)

| | Before | After |
|---|---:|---:|
| JavaScript named by a demo page, kB (gzip) | 832.8 (245.5) | 835.8 (246.7) |
| CSS, kB (gzip) | 102.2 (17.4) | 104.3 (18.1) |
| HTML, insurance, kB (gzip) | 240.2 (24.1) | 548.5 (53.9) |
| HTML, financial services, kB (gzip) | 370.4 (33.6) | 754.6 (70.9) |
| HTML, SaaS, kB (gzip) | 156.9 (18.0) | 329.0 (36.6) |

No chart library is loaded: the charts are SVG and CSS. The HTML roughly doubles because all three tabs are in the
page.

Chromium, ten industries, three tabs, 1280 and 375 px, dark and light (120 views): no sideways scroll, no clipped or
truncated text found, no console error from the page, keyboard tab movement and the disabled button's explanation
work, and the review button sends no non-GET request. Third-party requests were blocked.

axe-core on the same views: one rule remains, `region` (moderate, best practice), on the labelled tab panel. Colour
contrast and duplicate landmark names were found and fixed. Contrast over the moving background cannot be measured by
axe.

Screenshots: `screenshots/phase5c/`.
