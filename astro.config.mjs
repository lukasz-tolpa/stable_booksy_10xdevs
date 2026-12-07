// @ts-check
import { fileURLToPath } from "node:url";
import { defineConfig, envField } from "astro/config";
import { transformWithEsbuild } from "vite";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";
import { isInSitemap, sitemapUrl } from "./src/lib/seo/robots.ts";

// Skrypty `is:inline` prototypu strony głównej idą do HTML-a bez przetwarzania. W gotowym kodzie serwera każdy taki
// skrypt stoi w napisie szablonu Astro: wtyczka znajduje te napisy parserem Rollupa i minifikuje treść każdego
// `<script>` bez atrybutów przez esbuild. Komentarze i wcięcia zostają w źródle, a skrypt zostaje w tym samym miejscu
// dokumentu, więc wykonuje się w tej samej chwili przed pierwszym malowaniem. JSON-LD ma atrybut `type` — bez zmian.
// Surowa kopia szablonu (drugi argument `__template`, z ukośnikami przed `\``) nie parsuje się jako skrypt i zostaje
// bez zmian: do HTML-a idzie kopia przetworzona.
/** @returns {import("vite").Plugin} */
const minifyInlineScripts = () => ({
  name: "minify-inline-scripts",
  apply: "build",
  async renderChunk(code, chunk) {
    if (!chunk.moduleIds.some((id) => id.includes("/prototyp/strona-glowna/") && id.endsWith(".astro"))) return null;
    /** @type {{ start: number; end: number; value: string; raw: string | null }[]} */
    const found = [];
    /** @param {unknown} node */
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      const { type, value, start, end } = /** @type {Record<string, unknown>} */ (node);
      if (typeof start === "number" && typeof end === "number") {
        if (type === "Literal" && typeof value === "string" && value.includes("</script>")) {
          found.push({ start, end, value, raw: null });
        } else if (type === "TemplateElement" && value && typeof value === "object") {
          const { cooked, raw } = /** @type {Record<string, unknown>} */ (value);
          if (typeof cooked === "string" && typeof raw === "string" && cooked.includes("</script>")) {
            found.push({ start, end, value: cooked, raw });
          }
        }
      }
      for (const child of Object.values(node)) {
        if (Array.isArray(child)) for (const item of /** @type {unknown[]} */ (child)) walk(item);
        else walk(child);
      }
    };
    walk(this.parse(code));
    const SCRIPT = /<script>([\s\S]*?)<\/script>/g;
    let next = code;
    for (const part of found.sort((a, b) => b.start - a.start)) {
      const source = next.slice(part.start, part.end);
      // Tylko napisy, których granice parser podał dokładnie: literał w cudzysłowie albo surowy fragment szablonu.
      if (part.raw === null ? !/^["']/.test(source) : source !== part.raw) continue;
      const bodies = [...part.value.matchAll(SCRIPT)].map((match) => match[1]);
      if (bodies.length === 0) continue;
      /** @type {string[]} */
      let small;
      try {
        small = await Promise.all(
          bodies.map(async (body) => (await transformWithEsbuild(body, "inline.js", { minify: true })).code.trim()),
        );
      } catch {
        continue;
      }
      let index = 0;
      const value = part.value.replace(SCRIPT, () => `<script>${small[index++]}</script>`);
      const text =
        part.raw === null
          ? JSON.stringify(value)
          : value.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
      next = next.slice(0, part.start) + text + next.slice(part.end);
    }
    return next === code ? null : { code: next, map: null };
  },
});

// https://astro.build/config
export default defineConfig({
  site: "https://stable-booksy.tolpa-lukasz97.workers.dev",
  output: "server",
  // Mapa strony: strona główna i jej podstrony, pod adresami kanonicznymi — reguły i testy w src/lib/seo/robots.ts.
  integrations: [
    react(),
    sitemap({ filter: isInSitemap, serialize: (item) => ({ ...item, url: sitemapUrl(item.url) }) }),
  ],
  vite: {
    plugins: [tailwindcss(), minifyInlineScripts()],
    server: {
      // Worktree agentów podpinają node_modules głównego checkoutu (scripts/agent-worktree.mjs) —
      // bez tego wykluczenia serwer obserwuje kolejne kopie zależności i pada na EMFILE.
      watch: { ignored: ["**/.claude/worktrees/**"] },
    },
    resolve: {
      // Zależności przeglądarkowe jsPDF (PDF rozliczenia, spec #100) — poza paczką workera.
      alias: Object.fromEntries(
        ["html2canvas", "canvg", "dompurify"].map((name) => [
          name,
          fileURLToPath(new URL("./src/lib/settlements/pdf/browser-only.ts", import.meta.url)),
        ]),
      ),
    },
  },
  adapter: cloudflare(),
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      // Poczta (src/lib/mail): lokalnie i w CI Mailpit, na produkcji Resend. Gdy są oba, wygrywa Mailpit. Bez
      // konfiguracji aplikacja nie wysyła.
      MAILPIT_URL: envField.string({ context: "server", access: "secret", optional: true }),
      RESEND_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
