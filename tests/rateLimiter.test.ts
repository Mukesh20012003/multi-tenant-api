import Redis from 'ioredis';



let redis: Redis;

beforeAll(async () => {
  redis = new Redis({
    host: '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

 
  await new Promise<void>((resolve) => {
    if (redis.status === 'ready') {
      resolve();
    } else {
      redis.on('ready', () => resolve());
    }
  });
});

afterAll(async () => {
  
  const keys = await redis.keys('test:ratelimit:*');
  if (keys.length > 0) {
    await redis.del(...keys);
  }
  await redis.quit();
});


async function checkSlidingWindow(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; current: number; remaining: number }> {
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

  return {
    allowed: current <= limit,
    current,
    remaining,
  };
}

describe('Sliding Window Rate Limiter', () => {
  beforeEach(async () => {
   
    const keys = await redis.keys('test:ratelimit:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  });

  test('should allow requests within the limit', async () => {
    const key = 'test:ratelimit:allow';
    const limit = 5;
    const windowMs = 60000;

   
    for (let i = 0; i < 5; i++) {
      const result = await checkSlidingWindow(key, limit, windowMs);
      expect(result.allowed).toBe(true);
      expect(result.current).toBe(i + 1);
      expect(result.remaining).toBe(limit - (i + 1));
    }
  });

  test('should block requests exceeding the limit', async () => {
    const key = 'test:ratelimit:block';
    const limit = 3;
    const windowMs = 60000;

    
    for (let i = 0; i < 3; i++) {
      const result = await checkSlidingWindow(key, limit, windowMs);
      expect(result.allowed).toBe(true);
    }

    
    const blocked = await checkSlidingWindow(key, limit, windowMs);
    expect(blocked.allowed).toBe(false);
    expect(blocked.current).toBe(4);
    expect(blocked.remaining).toBe(0);
  });

  test('should track remaining count correctly', async () => {
    const key = 'test:ratelimit:remaining';
    const limit = 10;
    const windowMs = 60000;

    const result1 = await checkSlidingWindow(key, limit, windowMs);
    expect(result1.remaining).toBe(9);

    const result2 = await checkSlidingWindow(key, limit, windowMs);
    expect(result2.remaining).toBe(8);

    const result3 = await checkSlidingWindow(key, limit, windowMs);
    expect(result3.remaining).toBe(7);
  });

  test('should use sliding window (not fixed window)', async () => {
    const key = 'test:ratelimit:sliding';
    const limit = 5;
    const windowMs = 2000; 

    
    for (let i = 0; i < 4; i++) {
      await checkSlidingWindow(key, limit, windowMs);
    }

    
    await new Promise((resolve) => setTimeout(resolve, 1000));

    
    const result = await checkSlidingWindow(key, limit, windowMs);
    expect(result.allowed).toBe(true);
    expect(result.current).toBe(5);

    
    const blocked = await checkSlidingWindow(key, limit, windowMs);
    expect(blocked.allowed).toBe(false);

    
    await new Promise((resolve) => setTimeout(resolve, 1500));

    
    const afterSlide = await checkSlidingWindow(key, limit, windowMs);
    expect(afterSlide.allowed).toBe(true);
    
    expect(afterSlide.current).toBeLessThanOrEqual(limit);
  });

  test('should reset after window expires completely', async () => {
    const key = 'test:ratelimit:reset';
    const limit = 3;
    const windowMs = 1000; 

    
    for (let i = 0; i < 3; i++) {
      await checkSlidingWindow(key, limit, windowMs);
    }

    
    const blocked = await checkSlidingWindow(key, limit, windowMs);
    expect(blocked.allowed).toBe(false);

    
    await new Promise((resolve) => setTimeout(resolve, 1200));

   
    const afterReset = await checkSlidingWindow(key, limit, windowMs);
    expect(afterReset.allowed).toBe(true);
    expect(afterReset.current).toBe(1);
    expect(afterReset.remaining).toBe(2);
  });

  test('should handle different keys independently', async () => {
    const key1 = 'test:ratelimit:tenant1';
    const key2 = 'test:ratelimit:tenant2';
    const limit = 3;
    const windowMs = 60000;

    
    for (let i = 0; i < 3; i++) {
      await checkSlidingWindow(key1, limit, windowMs);
    }

    
    const blocked = await checkSlidingWindow(key1, limit, windowMs);
    expect(blocked.allowed).toBe(false);

    
    const allowed = await checkSlidingWindow(key2, limit, windowMs);
    expect(allowed.allowed).toBe(true);
    expect(allowed.current).toBe(1);
  });

  test('should handle burst protection (50 req in 5 seconds)', async () => {
    const key = 'test:ratelimit:burst';
    const limit = 50;
    const windowMs = 5000;

    
    for (let i = 0; i < 50; i++) {
      const result = await checkSlidingWindow(key, limit, windowMs);
      expect(result.allowed).toBe(true);
    }

    
    const blocked = await checkSlidingWindow(key, limit, windowMs);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });
});