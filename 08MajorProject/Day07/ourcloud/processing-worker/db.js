import mongoose from 'mongoose';
import { defineModels } from '../shared/models.js';

export const { Video, Blob } = defineModels(mongoose);

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  console.log('Connected to MongoDB');
}