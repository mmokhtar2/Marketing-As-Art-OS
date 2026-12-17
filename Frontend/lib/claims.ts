/**
 * The only source of the product's public counts.
 *
 * Each value is checked by __tests__/claims-registry.test.ts against the code it
 * counts, and every public page is checked against these values. Change the
 * product first, then this file. Never raise a number to match marketing copy.
 */
export const AI_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b",
  "nvidia/nemotron-3-super-120b-a12b",
  "nvidia/nemotron-3.5-bolt-e4b",
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3.5-content-safety",
  "nvidia/parakeet-1.1b-rnnt-multilingual-asr",
  "nvidia/magpie-tts-multilingual",
  "meta/llama-3.2-11b-vision-instruct",
  "meta/llama-3.2-90b-vision-instruct",
  "meta-llama/llama-3.3-70b-instruct",
  "openai/gpt-oss-20b",
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "black-forest-labs/flux.1-dev",
  "black-forest-labs/FLUX.1-schnell",
  "gemini-flash-free",
  "gemini-embedding-2",
  "whisper-large-v3-turbo",
  "z-ai/glm-5.3",
] as const;

export const ENGINE_MODULES = [
  "content", "crm_engine", "intelligence", "lead_gen_engine", "lead_scoring_engine",
  "persona_engine", "prediction", "rlhf_engine", "scheduler_engine",
  "seo_analytics_engine", "strategy",
] as const;

/** Languages the interface actually ships in. */
export const LANGUAGES = ["en", "ar"] as const;

export const CLAIMS = {
  aiModels: AI_MODELS.length,
  aiVendors: 7,
  engines: ENGINE_MODULES.length,
  systems: 9,
  connectors: 23,
  routes: 28,
  languages: LANGUAGES.length,
} as const;
