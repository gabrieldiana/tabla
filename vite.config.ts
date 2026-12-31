import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import path from "node:path";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  // Server functions read process.env; Vite only exposes VITE_* values to the browser.
  for (const [name, value] of Object.entries(loadEnv(mode, process.cwd(), "")))
    process.env[name] ??= value;
  return {
    server: { port: 3020 },
    resolve: {
      alias: { "@": path.resolve(import.meta.dirname, "src") },
      dedupe: [
        "react",
        "react-dom",
        "@tanstack/react-query",
        "@tanstack/react-router",
        "@tanstack/react-start",
      ],
    },
    plugins: [
      tailwindcss(),
      // src/server.ts wraps the default server entry with our SSR error page.
      tanstackStart({ server: { entry: "server" } }),
      ...(command === "build" ? [nitro()] : []),
      react(),
    ],
  };
});
