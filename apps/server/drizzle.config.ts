import { defineConfig } from "drizzle-kit";

// Only `npm run db:generate` reads this. It compares the schema with the
// migrations and writes the next migration. It never touches a database.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
});
