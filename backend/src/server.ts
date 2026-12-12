import { app } from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';

async function start() {
  try {
    await connectDatabase();
    const server = app.listen(env.PORT, () => console.info(`ViralLens API listening on port ${env.PORT}`));
    const shutdown = (signal: string) => {
      console.info(`${signal} received; shutting down`);
      server.close(() => { void import('mongoose').then(({ default: mongoose }) => mongoose.disconnect()).finally(() => process.exit(0)); });
      setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch {
    process.exitCode = 1;
  }
}

void start();
