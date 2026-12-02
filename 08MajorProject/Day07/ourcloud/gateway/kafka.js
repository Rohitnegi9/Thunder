import { Kafka } from 'kafkajs';
import { redis } from './cluster.js';

const kafka = new Kafka({ clientId: 'gateway', brokers: [process.env.KAFKA_BROKER] });
const producer = kafka.producer();

export async function connectKafka() {
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({
    topics: [
      { topic: 'video.uploaded', numPartitions: 3 },   // → processing workers
      { topic: 'blob.check', numPartitions: 3 },       // → repair workers (Modules 9–11)
    ],
  });
  await admin.disconnect();
  await producer.connect();
  console.log('Connected to Kafka');
}

export async function publish(topic, key, value) {
  await producer.send({ topic, messages: [{ key, value: JSON.stringify(value) }] });
}

// "Please check and repair this blob". At most once a minute per blob,
// so a popular video on a dead node doesn't flood the queue.
export async function requestCheck(key) {
  const first = await redis.set(`check:${key}`, '1', { NX: true, EX: 60 }).catch(() => null);
  if (first) await publish('blob.check', key, { key }).catch(() => {});
}