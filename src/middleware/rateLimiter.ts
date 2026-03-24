import { Response, NextFunction } from 'express';
import { redis, isRedisConnected } from '../config/redis';
import { AuthenticatedRequest } from '../types';
import { createErrorResponse } from '../utils/errorResponse';

interface RateLimitResult {
  allowed: boolean;
  limit: number;
  current: number;
  remaining: number;
  resetInSeconds: number;
  tier: string;
}


async function checkSlidingWindow(
  key: string,
  limit: number,
  windowMs: number,
  tier: string
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = now - windowMs;

  const pipeline = redis.pipeline();
  pipeline.zremrangebyscore(key, 0, windowStart);
  const uniqueMember = `${now}:${Math.random().toString(36).substring(2, 8)}`;
  pipeline.zadd(key, now, uniqueMember);
  pipeline.zcard(key);
  pipeline.pexpire(key, windowMs);

  const results = await pipeline.exec();

  const current = (results?.[2]?.[1] as number) || 0;
  const remaining = Math.max(0, limit - current);
  const resetInSeconds = Math.ceil(windowMs / 1000);

  return {
    allowed: current <= limit,
    limit,
    current,
    remaining,
    resetInSeconds,
    tier,
  };
}

function setRateLimitHeaders(res: Response, result: RateLimitResult): void {
  res.setHeader('X-RateLimit-Limit', result.limit);
  res.setHeader('X-RateLimit-Remaining', result.remaining);
  res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + result.resetInSeconds);
}

function send429(res: Response, result: RateLimitResult): void {
  setRateLimitHeaders(res, result);
  res.status(429).json(
    createErrorResponse(
      'RATE_LIMIT_EXCEEDED',
      `Rate limit exceeded on ${result.tier} tier`,
      {
        tier: result.tier,
        limit: result.limit,
        current: result.current,
        retryAfterSeconds: result.resetInSeconds,
      }
    )
  );
}

const endpointLimits: Record<string, number> = {
  'POST:/tenants/register': 10,
  'GET:/users': 100,
  'POST:/users': 30,
  'PATCH:/users': 30,
  'DELETE:/users': 20,
  'GET:/api-keys': 50,
  'POST:/api-keys/rotate': 5,
  'GET:/audit': 100,
  'GET:/audit/verify': 10,
};

function getEndpointLimit(method: string, path: string): number {
  const normalizedPath = path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/$/, '');
  const key = `${method}:${normalizedPath}`;
  return endpointLimits[key] || 60;
}


export async function rateLimitMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.tenantContext) {
    next();
    return;
  }

  
  if (!isRedisConnected()) {
    console.log('[RATE-LIMIT] Redis not ready, skipping rate limit');
    next();
    return;
  }

  const { tenantId, apiKeyPrefix } = req.tenantContext;
  const method = req.method.toUpperCase();
  const path = req.path;

  try {
    
    const burstKey = `ratelimit:burst:${apiKeyPrefix}`;
    const burstResult = await checkSlidingWindow(burstKey, 50, 5000, 'burst');
    if (!burstResult.allowed) { send429(res, burstResult); return; }

    
    const normalizedPath = path
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
      .replace(/\/$/, '');
    const endpointLimit = getEndpointLimit(method, path);
    const endpointKey = `ratelimit:endpoint:${tenantId}:${method}:${normalizedPath}`;
    const endpointResult = await checkSlidingWindow(endpointKey, endpointLimit, 60000, 'endpoint');
    if (!endpointResult.allowed) { send429(res, endpointResult); return; }

    
    const globalKey = `ratelimit:global:${tenantId}`;
    const globalResult = await checkSlidingWindow(globalKey, 1000, 60000, 'global');
    if (!globalResult.allowed) { send429(res, globalResult); return; }

    
    const mostRestrictive = [burstResult, endpointResult, globalResult]
      .reduce((min, r) => (r.remaining < min.remaining ? r : min));
    setRateLimitHeaders(res, mostRestrictive);

    
    if (globalResult.current >= 800 && globalResult.current <= 805) {
      redis.set(
        `ratelimit:warning:${tenantId}`,
        JSON.stringify({ count: globalResult.current, timestamp: Date.now() }),
        'EX', 3600
      ).catch(() => {});
    }

    next();
  } catch (error) {
    console.error('[RATE-LIMIT] Error, allowing request:', error);
    next();
  }
}


export async function publicRateLimitMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isRedisConnected()) {
    next();
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  try {
    const key = `ratelimit:public:${ip}`;
    const result = await checkSlidingWindow(key, 20, 60000, 'public');

    if (!result.allowed) { send429(res, result); return; }
    setRateLimitHeaders(res, result);
    next();
  } catch (error) {
    console.error('[RATE-LIMIT] Public error, allowing request:', error);
    next();
  }
}