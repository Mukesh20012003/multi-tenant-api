import { Response, NextFunction } from 'express';
import { redis, isRedisConnected } from '../config/redis';
import { AuthenticatedRequest } from '../types';

export async function metricsTracker(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.tenantContext || !isRedisConnected()) {
    next();
    return;
  }

  const { tenantId } = req.tenantContext;
  const method = req.method.toUpperCase();
  const path = req.path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/$/, '');
  const endpoint = `${method}:${path}`;

  const now = new Date();
  const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  try {
    const pipeline = redis.pipeline();
    pipeline.hincrby(`metrics:${tenantId}:${billingPeriod}`, 'total_requests', 1);
    pipeline.hincrby(`metrics:${tenantId}:${billingPeriod}:endpoints`, endpoint, 1);
    pipeline.expire(`metrics:${tenantId}:${billingPeriod}`, 7776000);
    pipeline.expire(`metrics:${tenantId}:${billingPeriod}:endpoints`, 7776000);
    await pipeline.exec();
  } catch {
    
  }

  res.on('finish', async () => {
    if (res.statusCode === 429 && isRedisConnected()) {
      try {
        await redis.hincrby(`metrics:${tenantId}:${billingPeriod}`, 'rate_limit_breaches', 1);
      } catch {
        
      }
    }
  });

  next();
}