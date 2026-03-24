import { Request, Response, NextFunction } from 'express';
import { env } from '../config/environment';
import { createErrorResponse } from '../utils/errorResponse';


export function internalAuth(req: Request, res: Response, next: NextFunction): void {
  const key = req.headers['x-internal-key'] as string;

  if (!key) {
    res.status(401).json(
      createErrorResponse('MISSING_INTERNAL_KEY', 'X-Internal-Key header is required')
    );
    return;
  }

  if (key !== env.INTERNAL_API_KEY) {
    res.status(403).json(
      createErrorResponse('INVALID_INTERNAL_KEY', 'Internal API key is invalid')
    );
    return;
  }

  next();
}