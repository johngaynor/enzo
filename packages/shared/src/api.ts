import { z } from "zod";
import { isDay } from "./days.ts";

/** A calendar day as it travels over HTTP: a real day, written as YYYY-MM-DD. */
export const DaySchema = z.string().refine(isDay, "A day is a real date written as YYYY-MM-DD");

/** The id of a goal, a deliverable, a task or a row of their history: a whole number from 1. */
export const IdSchema = z.number().int().positive();

/** A moment as it travels over HTTP: an ISO string in UTC, such as 2027-03-10T09:00:00.000Z. */
export const MomentSchema = z.iso.datetime();

/** A title that someone typed. The spaces around it are dropped, and something must be left. */
export const TitleInputSchema = z.string().trim().min(1, "A title can't be empty");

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

/**
 * The codes the server's own plumbing sends, `aiOff` and `overMonthlyLimit`, which the web app
 * branches on, and the last four, which POST /api/transcriptions sends. Features add their own,
 * such as `day_frozen`.
 */
export const API_ERROR_CODES = {
  invalidInput: "invalid_input",
  notFound: "not_found",
  conflict: "conflict",
  hostNotAllowed: "host_not_allowed",
  badRequest: "bad_request",
  internal: "internal",
  aiOff: "ai_off",
  overMonthlyLimit: "over_monthly_limit",
  recordingTooLarge: "recording_too_large",
  notAWav: "not_a_wav",
  transcriptionNotSetUp: "transcription_not_set_up",
  transcriptionFailed: "transcription_failed",
} as const;

/** What GET /api/health answers. */
export const HealthSchema = z.object({
  ok: z.literal(true),
  today: DaySchema,
  todayIsOpen: z.boolean(),
});
export type Health = z.infer<typeof HealthSchema>;
