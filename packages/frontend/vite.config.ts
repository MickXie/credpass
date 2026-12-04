import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      // Backend (Registrar / Vault / RPC proxy). The RPC proxy avoids https -> http mixed content.
      "/api": { target: process.env.BACKEND_URL ?? "http://127.0.0.1:8787", rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["snarkjs"] },
});
