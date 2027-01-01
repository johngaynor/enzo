import { API_ERROR_CODES } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { AppError } from "./domain/errors.ts";

/** The names that always mean "this computer". */
export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;

// A host name or an IPv4 address, or an IPv6 address in brackets, then an optional port.
const HOST_PATTERN = /^([a-z0-9.-]+|\[[0-9a-f:.]+\])(?::(\d{1,5}))?$/;

/**
 * The host name in a Host header, in small letters and without its port.
 * Null when the header is missing or is anything but a plain name and port.
 */
export function hostNameOf(hostHeader: string | undefined): string | null {
  const match = HOST_PATTERN.exec((hostHeader ?? "").toLowerCase());
  return match?.[1] ?? null;
}

/**
 * A name from the settings, in the form that `hostNameOf` gives: small letters,
 * and brackets round an IPv6 address. Null when it isn't a bare name, such as
 * one with a port, a scheme or a path.
 */
export function normalizeHostName(name: string): string | null {
  const trimmed = name.trim().toLowerCase();
  const bracketed = trimmed.includes(":") && !trimmed.startsWith("[") ? `[${trimmed}]` : trimmed;
  const match = HOST_PATTERN.exec(bracketed);
  return match && match[2] === undefined ? (match[1] ?? null) : null;
}

/** The host and port a page was loaded from, as its Origin header gives them. */
function originHostOf(originHeader: string): string | null {
  try {
    return new URL(originHeader).host.toLowerCase() || null;
  } catch {
    return null;
  }
}

/**
 * Enzo has no sign-in, so the server answers only when both of these hold.
 *
 * 1. The request is addressed to a name on the list. This stops a DNS
 *    rebinding attack, where another site's name is pointed at this computer.
 * 2. When the browser says which page sent the request, that page was loaded
 *    from this same address and port. This stops a page on another site, or
 *    on another port of this computer, from sending a write.
 *
 * Names are compared whole. The scheme is not compared, so the check still
 * holds if HTTPS is ever put in front of the server.
 */
export function addHostCheck(app: FastifyInstance, allowedHosts: readonly string[]): void {
  const allowed = new Set(allowedHosts.map((name) => name.toLowerCase()));

  app.addHook("onRequest", async (request) => {
    const hostHeader = request.headers.host;
    const host = hostNameOf(hostHeader);
    if (host === null || !allowed.has(host)) {
      throw refused();
    }
    const origin = request.headers.origin;
    if (origin !== undefined && originHostOf(origin) !== hostHeader?.toLowerCase()) {
      throw refused();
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
