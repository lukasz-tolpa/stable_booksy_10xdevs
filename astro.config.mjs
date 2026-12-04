// @ts-check
import { fileURLToPath } from "node:url";
import { defineConfig, envField } from "astro/config";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";
import { isInSitemap, sitemapUrl } from "./src/lib/seo/robots.ts";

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
    plugins: [tailwindcss()],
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
    },
  },
});
