import type { NextFunction, Response } from 'express';
import { getEnvConfig } from '../config/env';
import type { RequestWithId } from './requestLogger';

interface HttpError extends Error {
  statusCode?: number;
  code?: number;
  issues?: unknown;
}

export function errorHandler(
  err: HttpError,
  req: RequestWithId,
  res: Response,
  _next: NextFunction
): void {
  const { isDeployedEnv, nodeEnv } = getEnvConfig();

  let statusCode = err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);
  let clientMessage = err.message || 'Internal Server Error';

  if (err?.code === 11000) {
    statusCode = 409;
    clientMessage = 'Resource with this identifier already exists.';
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    clientMessage = 'Invalid identifier format.';
  } else if (err?.name === 'ValidationError' || err?.name === 'ZodError') {
    statusCode = 400;
    clientMessage = err.message || 'Validation failed.';
  } else if (statusCode >= 500 && isDeployedEnv) {
    clientMessage = 'Internal Server Error';
  }

  const logEntry = {
    level: 'error',
    timestamp: new Date().toISOString(),
    requestId: req.requestId || null,
    method: req.method,
    path: req.originalUrl ? req.originalUrl.split('?')[0] : '',
    statusCode,
    message: err.message || 'Internal Server Error',
  };

  if (nodeEnv !== 'test') {
    console.error(JSON.stringify(logEntry));
  }

  res.status(statusCode).json({
    success: false,
    message: clientMessage,
    ...(req.requestId ? { requestId: req.requestId } : {}),
    ...(isDeployedEnv ? {} : { stack: err.stack }),
  });
}
