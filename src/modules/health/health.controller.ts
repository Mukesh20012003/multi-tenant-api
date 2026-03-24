import { Router, Request, Response } from 'express';
import { prisma } from '../../config/database';
import { redis, isRedisConnected } from '../../config/redis';
import { internalAuth } from '../../middleware/internalAuth';
import { getAverageResponseTime } from '../../middleware/responseTime';
import { getQueueStats } from '../../queues/emailQueue';
import { createErrorResponse } from '../../utils/errorResponse';

const router = Router();


router.use(internalAuth);


router.get('/', async (_req: Request, res: Response): Promise<void> => {
  try {
    
    let dbStatus = 'unhealthy';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'healthy';
    } catch {
      dbStatus = 'unhealthy';
    }

    
    let redisStatus = 'unhealthy';
    try {
      if (isRedisConnected()) {
        await redis.ping();
        redisStatus = 'healthy';
      }
    } catch {
      redisStatus = 'unhealthy';
    }

    
    const queueStats = await getQueueStats();

    
    const avgResponseTime = await getAverageResponseTime();

    
    const isHealthy = dbStatus === 'healthy';

    res.status(isHealthy ? 200 : 503).json({
      data: {
        status: isHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        components: {
          api: 'healthy',
          database: dbStatus,
          redis: redisStatus,
        },
        queue: {
          pending: queueStats.pending,
          failed: queueStats.failed,
          completed: queueStats.completed,
        },
        performance: {
          averageResponseTimeMs: avgResponseTime,
          window: '60 seconds',
        },
      },
    });
  } catch (error) {
    console.error('[HEALTH] Error:', error);
    res.status(500).json(
      createErrorResponse('HEALTH_CHECK_ERROR', 'Failed to perform health check')
    );
  }
});


router.get('/metrics', async (_req: Request, res: Response): Promise<void> => {
  try {
    
    const tenants = await prisma.tenant.findMany({
      select: { id: true, name: true, slug: true },
    });

    const now = new Date();
    const billingPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const metricsData = [];

    for (const tenant of tenants) {
      
      let totalRequests = 0;
      let rateLimitBreaches = 0;
      let endpointBreakdown: Record<string, string> = {};

      if (isRedisConnected()) {
        try {
          const metricsHash = await redis.hgetall(`metrics:${tenant.id}:${billingPeriod}`);
          totalRequests = parseInt(metricsHash.total_requests || '0', 10);
          rateLimitBreaches = parseInt(metricsHash.rate_limit_breaches || '0', 10);

          endpointBreakdown = await redis.hgetall(`metrics:${tenant.id}:${billingPeriod}:endpoints`);
        } catch {
          
        }
      }

      
      const emailStats = await prisma.emailLog.groupBy({
        by: ['status'],
        where: {
          tenantId: tenant.id,
          createdAt: {
            gte: new Date(`${billingPeriod}-01`),
          },
        },
        _count: { id: true },
      });

      const emailCounts: Record<string, number> = {};
      let totalEmails = 0;
      let sentEmails = 0;

      for (const stat of emailStats) {
        emailCounts[stat.status] = stat._count.id;
        totalEmails += stat._count.id;
        if (stat.status === 'SENT') sentEmails = stat._count.id;
      }

      const emailSuccessRate = totalEmails > 0
        ? Math.round((sentEmails / totalEmails) * 100)
        : 100;

      metricsData.push({
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
        },
        billingPeriod,
        requests: {
          total: totalRequests,
          byEndpoint: endpointBreakdown,
          rateLimitBreaches,
        },
        email: {
          total: totalEmails,
          byStatus: emailCounts,
          successRate: `${emailSuccessRate}%`,
        },
      });
    }

    res.json({ data: metricsData });
  } catch (error) {
    console.error('[METRICS] Error:', error);
    res.status(500).json(
      createErrorResponse('METRICS_ERROR', 'Failed to fetch metrics')
    );
  }
});

export default router;