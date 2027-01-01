import { z } from "zod";
import { isDay } from "./days.ts";

/** A calendar day as it travels over HTTP: a real day, written as YYYY-MM-DD. */
export const DaySchema = z.string().refine(isDay, "A day is a real date written as YYYY-MM-DD");

/** One thing wrong with what was sent. `path` names the field, such as `/title`. */
export const ApiIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});
export type ApiIssue = z.infer<typeof ApiIssueSchema>;

/**
 * The body of every answer from /api that isn't a success.
 * `error` is a sentence for a person. `code` is for the web app to branch on.
 * `issues` is present only when the input failed its check.
 */
export const ApiErrorSchema = z.object({
  error: z.string(),
  code: z.string(),
  issues: z.array(ApiIssueSchema).optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** The codes the server's own plumbing sends. Features add their own, such as `day_frozen`. */
export const API_ERROR_CODES = {
  invalidInput: "invalid_input",
  notFound: "not_found",
  conflict: "conflict",
  hostNotAllowed: "host_not_allowed",
  badRequest: "bad_request",
  internal: "internal",
} as const;

/** What GET /api/health answers. */
export const HealthSchema = z.object({
  ok: z.literal(true),
  today: DaySchema,
  todayIsOpen: z.boolean(),
});
export type Health = z.infer<typeof HealthSchema>;
