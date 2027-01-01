import { API_ERROR_CODES } from "@enzo/shared";

/**
 * An error the server raises on purpose. Its message is written for a person
 * and is sent to the web app as it is, so never put SQL or a file path in one.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** The thing asked for doesn't exist. */
export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, API_ERROR_CODES.notFound, message);
  }
}

/** The change can't be made as things stand now. */
export class ConflictError extends AppError {
  constructor(message: string, code: string = API_ERROR_CODES.conflict) {
    super(409, code, message);
  }
}
