export interface EnvConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  isDeployedEnv: boolean;
  mongoUri: string;
  clientUrl: string;
  corsOrigins: string[];
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  jwtPublicKey?: string;
  jwksUri?: string;
  xpServiceUrl?: string;
  xpServiceToken?: string;
}

export function getEnvConfig(): EnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const isDeployedEnv = isProduction || nodeEnv === 'staging';

  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').trim();
  const extraOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5174,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const corsOrigins = Array.from(new Set([clientUrl, ...extraOrigins]));

  return {
    port: Number(process.env.PORT) || 5002,
    nodeEnv,
    isProduction,
    isDeployedEnv,
    mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devcraft_guided_workspace',
    clientUrl,
    corsOrigins,
    jwtSecret: process.env.JWT_SECRET || 'devcraft-guided-dev-secret-change-in-prod',
    jwtIssuer: process.env.JWT_ISSUER || 'devcraft-auth',
    jwtAudience: process.env.JWT_AUDIENCE || 'devcraft-services',
    jwtPublicKey: process.env.JWT_PUBLIC_KEY?.replace(/\\n/g, '\n').trim() || undefined,
    jwksUri: process.env.JWKS_URI?.trim() || undefined,
    xpServiceUrl: process.env.XP_SERVICE_URL?.trim() || undefined,
    xpServiceToken: process.env.XP_SERVICE_TOKEN?.trim() || undefined,
  };
}
