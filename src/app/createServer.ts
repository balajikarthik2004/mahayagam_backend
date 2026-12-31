import {
  Server,
  middleware,
  reportDebug,
  type SecretManagerOptions
} from 'node-server-engine';
import * as endpoints from 'endpoints';
import { securityMiddleware } from './security';

reportDebug.setNameSpace('mahayagam:booking');

/** An on/off setting that has a default for production and one for elsewhere. */
const flag = (value: string | undefined, fallback: boolean): boolean =>
  value ? value === 'true' : fallback;

/** Creates the HTTP server with every endpoint. */
export function createServer(): Server {
  const production = process.env.NODE_ENV === 'production';

  // Secrets come from the environment, or from Google Secret Manager when on.
  const secretManager: SecretManagerOptions = {
    enabled: flag(process.env.SECRET_MANAGER_ENABLED, false),
    projectId: process.env.GCP_PROJECT_ID,
    cache: true,
    fallbackToEnv: true,
    secrets: [
      'SQL_PASSWORD',
      'RAZORPAY_KEY_ID',
      'RAZORPAY_KEY_SECRET',
      'MSG91_AUTH_KEY'
    ]
  };

  return new Server({
    globalMiddleware: [
      ...securityMiddleware(),
      // Public liveness check alongside the engine's default /heartbeat.
      middleware.healthCheck('/health'),
      // Off in production: it would publish the shape of every staff route.
      ...(flag(process.env.API_DOCS_ENABLED, !production)
        ? [middleware.swaggerDocs()]
        : [])
    ],
    endpoints: Object.values(endpoints),
    // This port is open to the internet; metrics stay on SECONDARY_PORT.
    primaryPortOperationalRoutes: false,
    secretManager
  });
}
