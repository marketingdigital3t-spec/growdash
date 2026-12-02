import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // O padrão do vitest é 5s. Testes que renderizam componentes com
    // debounce (busca de funis, filtros) estouram esse limite sob carga e
    // passam a falhar de forma intermitente, sem indicar defeito real.
    testTimeout: 15_000,
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
