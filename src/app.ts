import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/environment';
import { connectDatabase } from './config/database';
import { redis } from './config/redis';
import { applyAuditTriggers } from './config/applyTriggers';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { rateLimitMiddleware, publicRateLimitMiddleware } from './middleware/rateLimiter';
import { responseTimeTracker } from './middleware/responseTime';
import { metricsTracker } from './middleware/metricsTracker';
import { authenticate } from './middleware/authenticate';

import tenantRoutes from './modules/tenant/tenant.controller';
import userRoutes from './modules/user/user.controller';
import apiKeyRoutes from './modules/apikey/apikey.controller';
import auditRoutes from './modules/audit/audit.controller';
import healthRoutes from './modules/health/health.controller';


import './queues/emailQueue';

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(responseTimeTracker);


app.get('/', (_req, res) => {
  res.json({
    message: 'Multi-Tenant API is running',
    timestamp: new Date().toISOString(),
  });
});

app.use('/tenants', publicRateLimitMiddleware, tenantRoutes);


app.use('/health', healthRoutes);
app.get('/metrics', healthRoutes);


app.use('/users', authenticate, rateLimitMiddleware, metricsTracker, userRoutes);
app.use('/api-keys', authenticate, rateLimitMiddleware, metricsTracker, apiKeyRoutes);
app.use('/audit', authenticate, rateLimitMiddleware, metricsTracker, auditRoutes);


app.use(notFoundHandler);
app.use(errorHandler);

async function bootstrap(): Promise<void> {
  await connectDatabase();
  await new Promise((resolve) => setTimeout(resolve, 2000));
  console.log(` Redis status: ${redis.status}`);
  await applyAuditTriggers();

  app.listen(env.PORT, () => {
    console.log(` Server running on port ${env.PORT}`);
    console.log(` Environment: ${env.NODE_ENV}`);
    console.log(` Email worker started`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;