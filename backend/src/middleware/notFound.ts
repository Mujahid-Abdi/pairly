import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError';

/**
 * Handles requests to undefined routes by forwarding a 404 AppError.
 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}
