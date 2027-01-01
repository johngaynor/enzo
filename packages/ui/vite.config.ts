import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Only the gallery uses this. The package itself has no build step:
// the web app imports its source and compiles it.
export default defineConfig({
  plugins: [react(), tailwindcss()],
});
