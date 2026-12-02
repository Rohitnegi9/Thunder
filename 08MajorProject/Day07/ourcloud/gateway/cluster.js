import { createClient } from 'redis';
import { createCluster } from '../shared/cluster.js';

export const redis = createClient({ url: process.env.REDIS_URL });
redis.on('error', (error) => console.log(`Redis error: ${error.message}`));

export const cluster = createCluster({ redis, internalToken: process.env.INTERNAL_TOKEN });

export async function connectRedis() {
  await redis.connect();
  console.log('Connected to Redis');
}