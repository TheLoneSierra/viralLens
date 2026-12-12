import mongoose from 'mongoose';
import { env } from './env';

let connectionPromise: Promise<typeof mongoose> | undefined;

export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;
  if (connectionPromise) return connectionPromise;
  connectionPromise = mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  try {
    const connection = await connectionPromise;
    console.info(`MongoDB connected: ${connection.connection.host}`);
    return connection;
  } catch (error) {
    connectionPromise = undefined;
    console.error('MongoDB connection failed:', error instanceof Error ? error.message : error);
    throw error;
  }
}

mongoose.connection.on('disconnected', () => {
  connectionPromise = undefined;
  console.warn('MongoDB disconnected');
});
mongoose.connection.on('error', (error) => console.error('MongoDB connection error:', error.message));
