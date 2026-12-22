import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/**
 * Converts Vite's output HTML to classic non-ESM script loading so Adobe CEP
 * (Chromium file:// protocol) executes the bundle cleanly with zero CORS errors.
 */
function cepClassicBundle(): Plugin {
  return {
    name: "cep-classic-bundle",
    closeBundle() {
      const htmlPath = path.resolve(__dirname, "../extension/client/index.html");
      if (!fs.existsSync(htmlPath)) return;
      let html = fs.readFileSync(htmlPath, "utf8");
      html = html.replace(
        /<script[^>]*type="module"[^>]*src="([^"]+)"[^>]*><\/script>/gi,
        '<script defer src="$1"></script>'
      );
      html = html.replace(/\s+crossorigin(="[^"]*")?/gi, "");
      if (html.includes('<script defer src="./assets/app.js"></script>')) {
        html = html.replace('<script defer src="./assets/app.js"></script>', "");
        html = html.replace("</body>", '  <script src="./assets/app.js"></script>\n</body>');
      }
      fs.writeFileSync(htmlPath, html, "utf8");
    },
  };
}

export default defineConfig({
  base: "./",
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  plugins: [react(), cepClassicBundle()],
  build: {
    outDir: path.resolve(__dirname, "../extension/client"),
    emptyOutDir: true,
    cssCodeSplit: false,
    target: "es2018",
    rollupOptions: {
      output: {
        format: "iife",
        entryFileNames: "assets/app.js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith(".css")) {
            return "assets/style.css";
          }
          return "assets/[name][extname]";
        },
        inlineDynamicImports: true,
      },
    },
  },
});
