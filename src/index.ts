import { createApp } from './app';
import { connectDB, disconnectDB } from './config/db';
import { env } from './config/env';
import { ensureDemoData } from './utils/ensureDemoData';

async function bootstrap() {
  try {
    await connectDB();
    console.log('Connected to MongoDB');

    if (process.env.DISABLE_DEMO_SEED !== 'true') {
      await ensureDemoData();
    }

    const app = createApp();
    const server = app.listen(env.PORT, () => {
      console.log(`DoctTrackAppoint API server running on http://localhost:${env.PORT}`);
    });

    const shutdown = async (signal: string) => {
      console.log(`\nReceived ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

void bootstrap();
