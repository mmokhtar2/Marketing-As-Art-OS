/**
 * Optional features. Each defaults to OFF and is switched on by a build-time env var.
 *
 * IMAGE_GENERATION: generated visuals on posts (Instagram, Content Generator). Off means no visual slot, no
 * "Generate visual" / "Regenerate" / "Download" control and no failed-asset message anywhere. Keep it in step with
 * the backend flag IMAGE_GENERATION_ENABLED; turn both on only once an image provider works.
 * The component and its routes stay in the code base so the switch is the only change needed.
 */
export const IMAGE_GENERATION_ENABLED = process.env.NEXT_PUBLIC_IMAGE_GENERATION_ENABLED === 'true';
