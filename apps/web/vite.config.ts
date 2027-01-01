import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // In development the web app runs by itself and hands /api to the server.
    proxy: { "/api": "http://127.0.0.1:4317" },
  },
});
