import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { cors: { origin: "https://www.owlbear.rodeo" } },
  preview: { cors: { origin: "https://www.owlbear.rodeo" } },
  build: { rollupOptions: { input: { settings: "index.html", background: "background.html" } } },
});
