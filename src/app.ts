import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { getEnvConfig } from './config/env';
import { issueSessionToken } from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimiters';
import { requestLogger } from './middleware/requestLogger';
import { guidedRouter } from './routes/guidedRoutes';

export function createApp() {
  const app = express();
  const env = getEnvConfig();

  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  // 1. Security Headers via Helmet
  app.use(helmet());

  // 2. Global Rate Limiter
  app.use('/api', apiRateLimiter);

  // 3. CORS Configuration (browser origin filter; never replaces JWT checks)
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          return cb(null, true);
        }
        if (!env.isProduction && origin.startsWith('http://localhost:')) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Idempotency-Key',
        'X-Request-Id',
        'X-DevCraft-Request',
      ],
    })
  );

  // 4. Body Parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // 5. Structured Request-ID Logging
  app.use(requestLogger);

  // 6. Liveness & Readiness Probes (matches platform Docker Compose standard)
  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'devcraft-guided-backend' });
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'devcraft-guided-backend' });
  });

  app.get('/api/ready', (_req, res) => {
    const isDbConnected = mongoose.connection.readyState === 1;
    if (!isDbConnected) {
      res.status(503).json({ status: 'not_ready' });
      return;
    }
    res.status(200).json({ status: 'ready' });
  });

  // 7. Core Domain Routes
  app.post('/api/auth/session', issueSessionToken);
  app.use('/api/guided', guidedRouter);

  // Root Informational Endpoint
  app.get('/', (_req, res) => {
    res.json({
      name: 'DevCraft Guided Coding Workspace Microservice API',
      status: 'Active',
      healthCheck: '/api/health',
      readinessCheck: '/api/ready',
    });
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
}

export const app = createApp();
