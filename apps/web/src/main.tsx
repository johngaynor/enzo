import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { createChat } from "./api/chat.ts";
import { createConnection } from "./api/connection.ts";
import { createQueryClient } from "./api/queryClient.ts";
import { startLook } from "./look.ts";
import { createAppRouter } from "./router.tsx";
// The design system's one stylesheet. The web app has no styles of its own.
import "@enzo/ui/styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html has no #root element");
}

startLook();

const connection = createConnection();
const queryClient = createQueryClient({ connection });
const chat = createChat({ connection, queryClient });
const router = createAppRouter({ queryClient, connection, chat, now: () => new Date() });

createRoot(root).render(
  <StrictMode>
    <App router={router} />
  </StrictMode>,
);
