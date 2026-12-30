import { Response } from 'express';
import { reportError } from 'node-server-engine';
import { GatewayError } from 'payments';

/** A refusal the caller should see, with its status code. */
export class HttpError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

/**
 * Answers a failed request. A refusal carries its own message; anything else is
 * reported to the log and answered with `fallback`, never with its details.
 */
export function sendFailure(
  res: Response,
  error: unknown,
  fallback: string
): void {
  if (error instanceof HttpError || error instanceof GatewayError) {
    res.status(error.statusCode).json({ message: error.message });
    return;
  }
  reportError(error);
  res.status(500).json({ message: fallback });
}
