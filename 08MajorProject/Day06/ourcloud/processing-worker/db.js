import mongoose from 'mongoose';

// The worker reads and updates the SAME "videos" collection as the Gateway.
// (Same shape as gateway/db.js. Later we'll move shared models into one package.)
const videoSchema = new mongoose.Schema({
  cloudName: String,
  publicId: String,
  status: String,
  totalSize: Number,
  chunkSize: Number,
  totalChunks: Number,
  uploadTokenHash: String,
  chunks: [{ n: Number, size: Number, sha256: String, _id: false }],
  lastActivityAt: Date,
  source: Object,         // what ffprobe found: width, height, fps, duration, codec, hasAudio
  renditions: Array,      // one entry per quality: name, size, segments, bandwidth, codecs
  error: String,          // why processing failed
  readyAt: Date,
}, { timestamps: true });

export const Video = mongoose.model('Video', videoSchema);

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  console.log('Connected to MongoDB');
}