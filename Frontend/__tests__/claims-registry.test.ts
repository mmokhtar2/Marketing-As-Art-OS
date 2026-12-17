import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAA_SYSTEMS } from "../components/registry";
import { AI_MODELS, CLAIMS, ENGINE_MODULES } from "../lib/claims";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const backend = join(root, "..", "Backend");

function pythonSources(dir: string): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((e) => {
      const full = join(dir, e.name);
      if (e.isDirectory()) return pythonSources(full);
      return e.name.endsWith(".py") ? readFileSync(full, "utf8") : "";
    })
    .join("\n");
}

describe("claims registry matches the code", () => {
  it("systems, connectors and routes", () => {
    expect(CLAIMS.systems).toBe(MAA_SYSTEMS.length);
    const catalog = read("app/ecosystem-connect/page.tsx").split(/^const PLATFORMS/m)[1].split(/^\];/m)[0];
    expect(CLAIMS.connectors).toBe(catalog.match(/\bid: '[a-z0-9_]+'/g)!.length);
    const hrefs = new Set(read("components/Sidebar.tsx").match(/href: "\/[^"]*"/g));
    hrefs.delete('href: "/admin"');
    hrefs.delete('href: "/upgrade"');
    expect(CLAIMS.routes).toBe(hrefs.size);
  });

  it("engines and models exist in the backend", () => {
    for (const m of ENGINE_MODULES) expect(existsSync(join(backend, "app/engines", `${m}.py`)), m).toBe(true);
    const source = readFileSync(join(backend, "main.py"), "utf8") + pythonSources(join(backend, "app"));
    for (const id of AI_MODELS) expect(source.includes(id), id).toBe(true);
  });

  // "<number> <noun>" anywhere on a public page must be the registry's number.
  const nouns: [RegExp, number][] = [
    [/(\d+)\+? (?:leading )?AI [Mm]odels/g, CLAIMS.aiModels],
    [/(\d+)\+? [Ee]ngines\b/g, CLAIMS.engines],
    [/(\d+)\+? [Ss]ystems\b/g, CLAIMS.systems],
    [/(\d+)\+? [Cc]onnectors\b/gi, CLAIMS.connectors],
    [/(\d+)\+? [Rr]outes\b/g, CLAIMS.routes],
    [/(\d+)\+? [Ll]anguages\b/g, CLAIMS.languages],
  ];
  const tiles: Record<string, number> = {
    "AI models": CLAIMS.aiModels, "AI Models": CLAIMS.aiModels, Engines: CLAIMS.engines,
    Systems: CLAIMS.systems, Connectors: CLAIMS.connectors, Routes: CLAIMS.routes, Languages: CLAIMS.languages,
  };
  const pages = readdirSync(join(root, "public")).filter((f) => f.endsWith(".html"));

  it.each(pages)("%s", (page) => {
    // "Top 3 Systems" is a ranking, not a claim about how many there are.
    const html = read(`public/${page}`).replace(/data:[A-Za-z0-9/+;=,.-]{200,}/g, "").replace(/Top \d+ /g, "");
    const wrong: string[] = [];
    for (const [re, want] of nouns)
      for (const m of html.matchAll(re)) if (Number(m[1]) !== want) wrong.push(m[0]);
    for (const m of html.matchAll(/data-count="(\d+)"[^>]*>[^<]*<\/b>\s*<span[^>]*>([^<]*)</g))
      if (m[2] in tiles && Number(m[1]) !== tiles[m[2]]) wrong.push(`${m[1]} ${m[2]}`);
    for (const m of html.matchAll(/\[(\d+),'(AI models|Engines|Systems|Connectors|Routes|Languages)'/g))
      if (Number(m[1]) !== tiles[m[2]]) wrong.push(`${m[1]} ${m[2]}`);
    expect(wrong).toEqual([]);
  });
});
