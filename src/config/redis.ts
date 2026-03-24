import Redis from 'ioredis';
import { env } from './environment';


export const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy(times: number) {
    if (times > 20) return null;
    return Math.min(times * 100, 3000);
  },
  connectTimeout: 10000,
  commandTimeout: 5000,
});

let isRedisReady = false;

redis.on('ready', () => {
  isRedisReady = true;
  console.log(' Redis ready');
});

redis.on('error', () => {
  
});

redis.on('close', () => {
  isRedisReady = false;
});

redis.on('reconnecting', () => {
  
});

export function isRedisConnected(): boolean {
  return isRedisReady && redis.status === 'ready';
}