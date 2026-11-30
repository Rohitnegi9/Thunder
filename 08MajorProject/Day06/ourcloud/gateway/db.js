import mongoose from 'mongoose';

// One account = one customer (e.g. Aman's company)
const accountSchema = new mongoose.Schema({
  cloudName: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  tokenVersion: { type: Number, default: 0 },
}, { timestamps: true });

// One account can have MANY api keys, each with its own role
const apiKeySchema = new mongoose.Schema({
  apiKey: { type: String, required: true, unique: true },
  secretEncrypted: { type: String, required: true },
  cloudName: { type: String, required: true },
  role: { type: String, enum: ['admin', 'upload', 'read'], required: true },
  status: { type: String, enum: ['active', 'revoked'], default: 'active' },
  lastUsedAt: Date,
}, { timestamps: true });

// One record per video: the upload manifest AND, after processing, what was produced
const videoSchema = new mongoose.Schema({
  cloudName: { type: String, required: true },
  publicId: { type: String, required: true },
  status: {
    type: String,
    enum: ['UPLOADING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED'],
    default: 'UPLOADING',
  },

  totalSize: { type: Number, required: true },
  chunkSize: { type: Number, required: true },
  totalChunks: { type: Number, required: true },
  uploadTokenHash: String,
  chunks: [{ n: Number, size: Number, sha256: String, _id: false }],
  lastActivityAt: Date,

  // Filled in by the processing worker
  source: Object,      // width, height, fps, duration, codec, hasAudio
  renditions: Array,   // one entry per quality
  error: String,       // why processing failed
  readyAt: Date,
}, { timestamps: true });

// THE CLAIM: only one video per (cloudName, publicId)
videoSchema.index({ cloudName: 1, publicId: 1 }, { unique: true });

export const Account = mongoose.model('Account', accountSchema);
export const ApiKey = mongoose.model('ApiKey', apiKeySchema);
export const Video = mongoose.model('Video', videoSchema);

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  await Video.init();
  console.log('Connected to MongoDB');
}