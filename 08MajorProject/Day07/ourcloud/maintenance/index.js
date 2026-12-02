import mongoose from 'mongoose';
import { Kafka } from 'kafkajs';
import { redis } from './cluster.js';
import { checkBlob } from './repair.js';
import { startMonitor } from './monitor.js';
import { startScrubber } from './scrubber.js';

const log = (msg) => console.log(`[maintenance] ${msg}`);
const PAUSE_MS = Number(process.env.REPAIR_PAUSE_MS || 300);   // rate limit: repairs never hog the disks

await mongoose.connect(process.env.MONGO_URL);
await redis.connect();

const kafka = new Kafka({ clientId: 'maintenance', brokers: [process.env.KAFKA_BROKER] });
const producer = kafka.producer();
await producer.connect();

async function requestCheck(key) {
  const first = await redis.set(`check:${key}`, '1', { NX: true, EX: 60 }).catch(() => null);
  if (first) await producer.send({ topic: 'blob.check', messages: [{ key, value: JSON.stringify({ key }) }] });
}

startMonitor({ requestCheck, log });
startScrubber({ requestCheck, log });

// Repair workers: take "blob.check" jobs one at a time
const consumer = kafka.consumer({ groupId: 'repair-workers', sessionTimeout: 60000 });
await consumer.connect();
await consumer.subscribe({ topic: 'blob.check', fromBeginning: true });
log('monitor, scrubber and repair worker running');

await consumer.run({
  eachMessage: async ({ message }) => {
    const { key } = JSON.parse(message.value.toString());
    try {
      await checkBlob(key, log);
    } catch (error) {
      log(`check of ${key} failed: ${error.message}`);
    } finally {
      await redis.del(`check:${key}`).catch(() => {});
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  },
});