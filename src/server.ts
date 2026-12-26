import 'dotenv/config';
import mongoose from 'mongoose';
import { app } from './app';
import { getEnvConfig } from './config/env';

async function startServer() {
  const { port, mongoUri } = getEnvConfig();

  try {
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');
  } catch (err) {
    console.warn('MongoDB connection warning (running without DB until Mongo is up):', err);
  }

  app.listen(port, () => {
    console.log(`DevCraft Guided Backend listening on http://localhost:${port}`);
  });
}

startServer();
