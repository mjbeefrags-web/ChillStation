import { defineConfig } from "vite";

// GitHub Pages serves the site at /<repo>/; a Festi station serves it at /.
export default defineConfig({
  base: process.env.SITE_BASE ?? "/",
  server: { port: 5174 },
  build: { outDir: "dist" },
});
