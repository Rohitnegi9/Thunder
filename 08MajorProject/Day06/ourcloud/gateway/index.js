import express from 'express';
import { connectDb } from './db.js';
import { connectKafka } from './kafka.js';
import { accountsRouter } from './routes/accounts.js';
import { filesRouter } from './routes/files.js';
import { uploadsRouter } from './routes/uploads.js';
import { startCleanupJob } from './cleanup.js';

await connectDb();
await connectKafka();

const app = express();

// Upload routes FIRST: chunks must arrive as a raw stream,
// before any JSON body parser (in accountsRouter) could touch them.
app.use(uploadsRouter);
app.use(filesRouter);
app.use(accountsRouter);

startCleanupJob();

app.listen(process.env.PORT, () => {
  console.log(`Gateway running on http://localhost:${process.env.PORT}`);
});