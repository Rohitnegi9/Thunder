import mongoose from 'mongoose';
import { defineModels } from '../shared/models.js';

export const { Account, ApiKey, Video, Blob } = defineModels(mongoose);

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  await Promise.all([Video.init(), Blob.init()]);   // make sure unique indexes exist
  console.log('Connected to MongoDB');
}