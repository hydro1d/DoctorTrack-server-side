import mongoose from 'mongoose';
import { env } from './env';

export async function connectDB(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(uri, {
    autoIndex: true,
  });
  return conn;
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
