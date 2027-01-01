import { API_ERROR_CODES } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "./domain/errors.ts";

/** The names that always mean "this computer". */
export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;

/** The host name in a Host header, without its port. Null when it can't be read. */
export function hostNameOf(hostHeader: string | undefined): string | null {
  if (!hostHeader) {
    return null;
  }
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** The host name in an Origin header. Null for `null` and anything unreadable. */
export function originHostNameOf(originHeader: string): string | null {
  try {
    return new URL(originHeader).hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Enzo has no sign-in, so every request must be addressed to a name on the
 * list, and must come from a page on that list when the browser says where it
 * came from. This stops a page on another site, and a DNS rebinding attack,
 * from reaching the server. Names are compared whole, and the port is ignored.
 */
export function addHostCheck(app: FastifyInstance, allowedHosts: readonly string[]): void {
  const allowed = new Set(allowedHosts.map((name) => name.toLowerCase()));

  app.addHook("onRequest", async (request) => {
    const host = hostNameOf(request.headers.host);
    if (host === null || !allowed.has(host)) {
      throw refused();
    }
    const origin = request.headers.origin;
    if (origin !== undefined) {
      const originHost = originHostNameOf(origin);
      if (originHost === null || !allowed.has(originHost)) {
        throw refused();
      }
    }
  });
}

function refused(): AppError {
  return new AppError(
    403,
    API_ERROR_CODES.hostNotAllowed,
    "Enzo doesn't answer requests for this address.",
  );
}
