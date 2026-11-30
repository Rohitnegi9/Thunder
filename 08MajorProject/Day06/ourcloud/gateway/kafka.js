import { Kafka } from 'kafkajs';

const kafka = new Kafka({ clientId: 'gateway', brokers: [process.env.KAFKA_BROKER] });
const producer = kafka.producer();

export async function connectKafka() {
  // Create the topic once, with 3 partitions so up to 3 workers can process in parallel
  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({ topics: [{ topic: 'video.uploaded', numPartitions: 3 }] }); // no-op if it exists
  await admin.disconnect();

  await producer.connect();
  console.log('Connected to Kafka');
}

// Publish one event. The key (publicId) keeps all events of one video in the same partition.
export async function publish(topic, key, value) {
  await producer.send({ topic, messages: [{ key, value: JSON.stringify(value) }] });
}