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

/**
 * External API hosts the backend sends requests to. Sign-in-only hosts, our own
 * domains and links shown to users are not counted.
 */
export const API_HOSTS = [
  ...[
    "adexperiencereport", "analyticsadmin", "analyticsdata", "chromeuxreport", "datastudio",
    "firebaseml", "forms", "generativelanguage", "gmail", "googleads", "indexing", "kgsearch",
    "merchantapi", "people", "searchconsole", "sheets", "translation", "www",
  ].map((s) => `${s}.googleapis.com`),
  "integrate.api.nvidia.com", "ai.api.nvidia.com", "openrouter.ai", "api.groq.com",
  "api-inference.huggingface.co", "graph.facebook.com", "api.linkedin.com", "login.salesforce.com",
  "api.hubapi.com", "www.zohoapis", "api.resend.com", "api.telegram.org", "api.twilio.com",
  "api.stripe.com", "serpapi.com", "api.apify.com", "api.semrush.com", "api.dataforseo.com",
  "api.twitter.com", "api.pinterest.com", "open.tiktokapis.com", "business-api.tiktok.com",
  "a.klaviyo.com", "itunes.apple.com",
] as const;

/** Gates that can block or reroute an output. Calibration is recorded only, so it is not listed. */
export const VALIDATION_GATES = [
  "coverage_kcs", "objective_alignment", "standards_alignment", "authority_conflict",
  "feasibility_budget", "dba_presence", "schema_completeness", "factual_fidelity",
  "cep_distinctiveness",
] as const;

/** OR/DI capability folders under ordi/capabilities; what-if is the eighth model. */
export const DECISION_CAPABILITIES = [
  "allocate", "causal", "forecast", "predict", "route", "schedule", "simulate",
] as const;

export const CLAIMS = {
  aiModels: AI_MODELS.length,
  aiVendors: 7,
  engines: ENGINE_MODULES.length,
  systems: 9,
  connectors: 23,
  routes: 28,
  languages: LANGUAGES.length,
  integratedApis: API_HOSTS.length,
  referenceStrategies: 12,
  validationGates: VALIDATION_GATES.length,
  decisionModels: DECISION_CAPABILITIES.length + 1,
  departments: 18,
  kpis: 36,
} as const;
