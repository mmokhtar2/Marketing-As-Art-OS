import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAA_SYSTEMS } from "../components/registry";
import { PRODUCT_NAME } from "../lib/brand";
import {
  AI_MODELS, API_HOSTS, CLAIMS, DECISION_CAPABILITIES, ENGINE_MODULES, VALIDATION_GATES,
} from "../lib/claims";

const root = join(__dirname, "..");
const repo = join(root, "..");
const backend = join(repo, "Backend");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function walk(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (["node_modules", "__pycache__", "tests", "ordi-demo"].includes(e.name)) return [];
    const full = join(dir, e.name);
    if (e.isDirectory()) return walk(full, ext);
    return ext.test(e.name) ? [full] : [];
  });
}
const text = (files: string[]) => files.map((f) => readFileSync(f, "utf8")).join("\n");

/** Everything a visitor or a signed-in user can read, comments and embedded images removed. */
const surfaces: [string, string][] = [
  ...walk(join(root, "public"), /\.html$/),
  ...walk(join(root, "app"), /\.tsx?$/),
  ...walk(join(root, "components"), /\.tsx?$/),
  ...walk(join(root, "lib"), /\.ts$/),
]
  // An archived design export that no route serves.
  .filter((f) => !f.endsWith("landing page.html"))
  .map((f) => {
    let body = readFileSync(f, "utf8").replace(/data:[A-Za-z0-9/+;=,.-]{200,}/g, "");
    if (/\.tsx?$/.test(f)) body = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    return [f.slice(root.length + 1).replace(/\\/g, "/"), body];
  });

describe("claims registry matches the code", () => {
  it("systems, connectors and routes", () => {
    expect(CLAIMS.systems).toBe(MAA_SYSTEMS.length);
    const catalog = read("lib/platforms.ts").split(/^export const PLATFORMS/m)[1].split(/^\];/m)[0];
    expect(CLAIMS.connectors).toBe(catalog.match(/\bid: '[a-z0-9_]+'/g)!.length);
    const hrefs = new Set(read("components/Sidebar.tsx").match(/href: "\/[^"]*"/g));
    hrefs.delete('href: "/admin"');
    hrefs.delete('href: "/upgrade"');
    expect(CLAIMS.routes).toBe(hrefs.size);
  });

  it("never hard-codes a connected platform, and both pages share one status loader", () => {
    expect(read("lib/platforms.ts")).not.toContain("authType: 'connected'");
    for (const page of ["app/ecosystem-connect/page.tsx", "app/(dashboard)/settings/integrations/page.tsx"]) {
      expect(read(page), page).toContain("fetchConnectedTiles(");
      expect(read(page), page).toContain("@/lib/platforms");
    }
  });

  it("engines, models, APIs and gates exist in the backend", () => {
    for (const m of ENGINE_MODULES) expect(existsSync(join(backend, "app/engines", `${m}.py`)), m).toBe(true);
    const source = text(walk(backend, /\.py$/));
    for (const id of AI_MODELS) expect(source.includes(id), id).toBe(true);
    for (const host of API_HOSTS) expect(source.includes(host), host).toBe(true);
    expect(new Set(API_HOSTS).size).toBe(API_HOSTS.length);
    const gates = readFileSync(join(backend, "app/skb/gates.py"), "utf8");
    for (const g of VALIDATION_GATES) expect(gates.includes(`"${g}"`), g).toBe(true);
  });

  it("strategies, decision models, departments and KPIs", () => {
    const corpus = JSON.parse(readFileSync(join(backend, "app/engines/strategy_corpus_data.json"), "utf8"));
    expect(CLAIMS.referenceStrategies).toBe(Object.keys(corpus).length);
    for (const c of DECISION_CAPABILITIES) expect(existsSync(join(repo, "ordi/capabilities", c)), c).toBe(true);
    const impact = read("public/our-intelligence-impact.html.html");
    const data = JSON.parse(impact.match(/^const DATA\s*=\s*(\[.*\]);?\s*$/m)![1]) as { kp: unknown[] }[];
    expect(CLAIMS.departments).toBe(data.length);
    expect(CLAIMS.kpis).toBe(data.reduce((n, d) => n + d.kp.length, 0));
  });
});

// "<number> <noun>" anywhere a user can read, in English or Arabic.
const nouns: [string, RegExp, number][] = [
  ["AI models", /(\d+)\+? (?:leading |NVIDIA )?(?:AI )?[Mm]odels(?<!decision models)|(\d+) نموذج(?:اً)? (?:ذكاء|للذكاء)/g, CLAIMS.aiModels],
  ["engines", /(\d+)\+? [Ee]ngines\b|(\d+) محر[ّ]?ك/g, CLAIMS.engines],
  ["systems", /(\d+)\+? [Ss]ystems\b/g, CLAIMS.systems],
  ["connectors", /(\d+)\+? [Cc]onnectors\b|(\d+) موص[ّ]?ل/gi, CLAIMS.connectors],
  ["routes", /(\d+)\+? [Rr]outes\b|(\d+) مسار/g, CLAIMS.routes],
  ["languages", /(\d+)\+? (?:native )?[Ll]anguages\b/g, CLAIMS.languages],
  ["APIs", /(\d+)\+? (?:[Ll]ive |LIVE |[Ii]ntegrated |INTEGRATED )?(?:APIs\b|APIS\b|data sources)|(\d+) واجهة برمجية/g, CLAIMS.integratedApis],
  ["strategies", /(\d+)\+? [Rr]eference strategies/g, CLAIMS.referenceStrategies],
  ["gates", /(\d+)\+? (?:[Vv]alidation )?gates\b|(\d+) بوابات/g, CLAIMS.validationGates],
  ["decision models", /(\d+)\+? [Dd]ecision models|(\d+) نماذج قرار/gi, CLAIMS.decisionModels],
  ["departments", /(\d+)\+? departments\b/g, CLAIMS.departments],
  ["KPIs", /(\d+)\+? KPIs\b/g, CLAIMS.kpis],
];
const tiles: Record<string, number> = {
  "AI models": CLAIMS.aiModels, Engines: CLAIMS.engines, Systems: CLAIMS.systems,
  Connectors: CLAIMS.connectors, Routes: CLAIMS.routes, Languages: CLAIMS.languages,
  "Integrated APIs": CLAIMS.integratedApis, "Reference strategies": CLAIMS.referenceStrategies,
  "Validation gates": CLAIMS.validationGates, "Decision models": CLAIMS.decisionModels,
  Departments: CLAIMS.departments, KPIs: CLAIMS.kpis,
};
/** Claims the code cannot back. None may come back in any wording. */
const banned: RegExp[] = [
  /\d[\d,]*\+ (?:proprietary )?(?:methodolog|documents|APIs|live|LIVE)/,
  /1,000\+(?!\s*(?:rows|صف))/,
  /(?:[Ff]ive|5) (?:in-house )?(?:machine[- ]learning |ML )layers|\bML layers\b|طبقات (?:من )?التعل/,
  /\b(?:[Tt]en|[Ff]ive|[Ee]ight|[Tt]welve|[Ee]leven|[Nn]ineteen) (?:validation )?(?:gates|engines|models)\b/,
  /الخمسة عشر|خمس طبقات|عشر بوابات/,
];

describe("public and in-app copy", () => {
  it.each(surfaces)("%s", (file, body) => {
    // "Top 3 Systems" is a ranking, not a claim about how many there are.
    const copy = body.replace(/Top \d+ /g, "").replace(/\s+/g, " ");
    const wrong: string[] = [];
    for (const [, re, want] of nouns)
      for (const m of copy.matchAll(new RegExp(`(?<![A-Za-z0-9.])(?:${re.source})`, "gi"))) {
        const n = Number(m[1] ?? m[2]);
        // "Other 11 departments" is the remainder of a chart.
        if (n !== want && !copy.slice(0, m.index).endsWith("Other ") && !m[0].startsWith("2 gate")) wrong.push(m[0]);
      }
    for (const m of copy.matchAll(/data-count="(\d+)"[^>]*>[^<]*<\/b>\s*<span[^>]*>([^<]*)</g))
      if (tiles[m[2]] !== Number(m[1])) wrong.push(`${m[1]} ${m[2]}`);
    for (const m of copy.matchAll(/\[(\d+),'([^']+)'\]/g))
      if (m[2] in tiles && Number(m[1]) !== tiles[m[2]]) wrong.push(`${m[1]} ${m[2]}`);
    for (const re of banned) if (re.test(copy)) wrong.push(copy.match(re)![0]);
    expect(wrong, file).toEqual([]);
  });

  it.each(surfaces)("%s uses the one product name", (file, body) => {
    // The legal entity keeps its registered name.
    const old = body.match(/BIAAAIOS|MAA OS(?! Neutral)|MAA AI|(?<!Marketing )As Art AI|Marketing As Art(?! AI LLC)/);
    expect(old?.[0], file).toBeUndefined();
    expect(PRODUCT_NAME).toBe("BIAA AI OS");
  });
});

describe("app pages use the one product name", () => {
  const pages = ["app/privacy/page.tsx", "app/terms/page.tsx", "app/login/page.tsx", "app/faq/page.tsx", "app/layout.tsx"];
  it.each(pages)("%s", (f) => {
    const body = readFileSync(join(__dirname, "..", f), "utf8");
    // The legal entity keeps its registered name.
    expect(body.match(/Marketing as Art|MAA OS|MAA AI|BIAAAIOS|Marketing As Art(?! AI LLC)/)?.[0], f).toBeUndefined();
  });
});

describe("no hard-coded model count in a stat tile", () => {
  it("a ['<number>','… Models'] tile must come from CLAIMS", () => {
    const hits = surfaces.filter(([, t]) => /\[\s*'\d+'\s*,\s*'(?:NVIDIA |AI )?Models'/.test(t)).map(([n]) => n);
    expect(hits).toEqual([]);
  });
});

describe("plans and FAQ promise only what exists", () => {
  const read = (p: string) => require("fs").readFileSync(require("path").join(__dirname, "..", p), "utf8");
  const text = [read("lib/plans.ts"), read("app/faq/page.tsx")].join("\n");
  it("never promises team seats, invites or multi-user access", () => {
    expect(text).not.toMatch(/team seats?|seats|invite|multi-?user|collaborators?/i);
  });
  it("never says unqualified 'Unlimited' (usage is bounded by the ATU budget)", () => {
    expect(text).not.toMatch(/unlimited/i);
  });
  it("enterprise-only extras are marked by agreement", () => {
    for (const k of ["White-label", "SSO / Azure AD", "Dedicated infrastructure"]) {
      expect(text).toMatch(new RegExp(k + "[^']*by agreement"));
    }
  });
});
