import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import type { Connection } from "./connection.ts";
import { UnreachableError } from "./http.ts";

/** How long an answer counts as fresh. Writes invalidate what they change, so this only saves repeat reads. */
export const FRESH_FOR_MS = 10_000;

export type QueryClientOptions = {
  /** Told when a read or a write gets no answer. */
  connection: Connection;
  /** How many times to ask again when there's no answer. Tests pass 0. */
  retries?: number;
};

/** Only no answer is worth a second try. An error or a wrong shape won't change. */
export function shouldRetry(failureCount: number, error: unknown, retries: number): boolean {
  return error instanceof UnreachableError && failureCount < retries;
}

/** Builds the cache of server data. `main.tsx` makes one, and each test makes its own. */
export function createQueryClient({ connection, retries = 1 }: QueryClientOptions): QueryClient {
  const noteFailure = (error: unknown) => {
    if (error instanceof UnreachableError) {
      connection.set(false);
    }
  };

  return new QueryClient({
    queryCache: new QueryCache({ onError: noteFailure }),
    mutationCache: new MutationCache({ onError: noteFailure }),
    defaultOptions: {
      queries: {
        // Enzo's server is on the home network. The browser's "online" signal
        // says nothing about whether it can be reached, so never wait on it.
        networkMode: "always",
        staleTime: FRESH_FOR_MS,
        retry: (failureCount, error) => shouldRetry(failureCount, error, retries),
      },
      mutations: { networkMode: "always" },
    },
  });
}
