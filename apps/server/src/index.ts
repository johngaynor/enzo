import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";

// The server listens on this computer only unless ENZO_HOST says otherwise.
// Enzo has no sign-in, so widen it only to an address on a private network.
const host = process.env.ENZO_HOST ?? "127.0.0.1";
const port = Number(process.env.ENZO_PORT ?? 4317);
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));

const app = await buildApp({ webRoot });
await app.listen({ host, port });
console.log(`Enzo is running at http://${host}:${port}`);
