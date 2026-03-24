import { Request, Response, NextFunction } from 'express';
import { redis, isRedisConnected } from '../config/redis';

export function responseTimeTracker(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();

  res.on('finish', async () => {
    if (!isRedisConnected()) return;

    const duration = Date.now() - startTime;
    const now = Date.now();

    try {
      const key = 'metrics:response_times';
      const member = `${now}:${duration}`;
      await redis.zadd(key, now, member);
      await redis.zremrangebyscore(key, 0, now - 60000);
      await redis.expire(key, 120);
    } catch {
      
    }
  });

  next();
}

export async function getAverageResponseTime(): Promise<number> {
  if (!isRedisConnected()) return 0;

  try {
    const now = Date.now();
    const key = 'metrics:response_times';
    const entries = await redis.zrangebyscore(key, now - 60000, now);

    if (entries.length === 0) return 0;

    const totalDuration = entries.reduce((sum, entry) => {
      const duration = parseInt(entry.split(':')[1], 10);
      return sum + (isNaN(duration) ? 0 : duration);
    }, 0);

    return Math.round(totalDuration / entries.length);
  } catch {
    return 0;
  }
}