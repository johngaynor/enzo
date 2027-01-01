import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    // Writes src/routeTree.gen.ts from the files in src/routes. It must come before react().
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      addExtensions: true,
      // A test may sit beside its route file without becoming a route.
      routeFileIgnorePattern: "\\.test\\.",
      quoteStyle: "double",
      semicolons: true,
    }),
    react(),
    // Compiles @enzo/ui/styles.css, which holds the theme and every component's classes.
    tailwindcss(),
  ],
  server: {
    // In development the web app runs by itself and hands /api to the server.
    // Don't set changeOrigin: the server checks that Origin and Host agree.
    // The port is the one in the server's `dev` script. The real server has 4317.
    proxy: { "/api": "http://127.0.0.1:4318" },
  },
});
