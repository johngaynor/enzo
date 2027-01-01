import { QueryClient } from "@tanstack/react-query";
import { HttpError } from "./http.ts";

/** Builds the cache of server data. `main.tsx` makes one, and each test makes its own. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Enzo's server is on the home network. The browser's "online" signal
        // says nothing about whether it can be reached, so never wait on it.
        networkMode: "always",
        // An answer such as 404 won't change on a second try. No answer might.
        retry: (failureCount, error) => !(error instanceof HttpError) && failureCount < 2,
      },
      mutations: { networkMode: "always" },
    },
  });
}
