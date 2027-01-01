import { NativeConnection, Worker } from '@temporalio/worker';
import { createClient } from 'redis';
import { activities } from './activities';
import { queue } from './domain';

async function main() {
  const redis = createClient({
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    disableOfflineQueue: true,
  });
  redis.on('error', (err) => console.error('Redis connection', err.message));
  await redis.connect();
  try {
    const connection = await NativeConnection.connect({
      address: process.env.TEMPORAL_ADDRESS || '127.0.0.1:7233',
    });
    try {
      const worker = await Worker.create({
        connection,
        taskQueue: queue,
        workflowsPath: require.resolve('./workflows'),
        activities: activities(redis),
      });
      await worker.run();
    } finally {
      await connection.close();
    }
  } finally {
    redis.destroy();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
