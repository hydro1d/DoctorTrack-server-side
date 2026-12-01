import type { Response } from 'express';

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  [key: string]: unknown;
}

export interface ApiResponsePayload<T> {
  success: boolean;
  message: string;
  data: T | null;
  meta: ApiMeta | null;
  errors: Record<string, string[]> | unknown | null;
}

export function sendSuccess<T>(
  res: Response,
  {
    statusCode = 200,
    message = 'Success',
    data = null,
    meta = null,
  }: {
    statusCode?: number;
    message?: string;
    data?: T | null;
    meta?: ApiMeta | null;
  }
): Response<ApiResponsePayload<T>> {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta,
    errors: null,
  });
}

export function sendError(
  res: Response,
  {
    statusCode = 500,
    message = 'Internal server error',
    errors = null,
  }: {
    statusCode?: number;
    message?: string;
    errors?: Record<string, string[]> | unknown | null;
  }
): Response<ApiResponsePayload<null>> {
  return res.status(statusCode).json({
    success: false,
    message,
    data: null,
    meta: null,
    errors,
  });
}
