/**
 * /simulator — duplicate of the real, backend-wired forecast simulator.
 * Truthfulness fix (2026-08-16): this page previously computed a fake
 * revenue projection as spend * 12.4, displayed a hardcoded fabricated
 * "Confidence Score: 94.2%" that came from no model, and a static AI
 * recommendation quote that was never generated. `/forecast` already
 * implements this capability for real, wired to POST /api/forecast/scenario.
 * Rather than maintain a third fake copy of the same feature (see also the
 * identical fix applied to /prediction-sim), this route now serves the real
 * implementation.
 */
export { default } from '@/app/(dashboard)/forecast/page';
