import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { isProd } from '../config/env';
import { AppError } from '../utils/AppError';
import { sendError } from '../utils/apiResponse';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): Response {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors ?? null,
    });
  }

  if (err instanceof ZodError) {
    const formatted: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const path = issue.path.join('.') || 'general';
      if (!formatted[path]) formatted[path] = [];
      formatted[path].push(issue.message);
    }
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed',
      errors: formatted,
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const formatted: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(err.errors)) {
      formatted[key] = [value.message];
    }
    return sendError(res, {
      statusCode: 400,
      message: 'Database validation error',
      errors: formatted,
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, {
      statusCode: 400,
      message: `Invalid ${err.path}: ${String(err.value)}`,
      errors: { [err.path]: ['Invalid identifier format'] },
    });
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: number }).code === 11000
  ) {
    const keyValue = (err as { keyValue?: Record<string, unknown> }).keyValue ?? {};
    const fields = Object.keys(keyValue);
    const fieldName = fields[0] ?? 'field';
    return sendError(res, {
      statusCode: 409,
      message: `A record with this ${fieldName} already exists.`,
      errors: { [fieldName]: [`This ${fieldName} is already in use.`] },
    });
  }

  const message =
    err instanceof Error && !isProd
      ? err.message
      : 'An unexpected internal error occurred.';

  if (!isProd && err instanceof Error) {
    console.error('[Unhandled Error]', err);
  }

  return sendError(res, {
    statusCode: 500,
    message,
    errors: null,
  });
}
