import { Router, Response } from 'express';
import { AuthenticatedRequest } from '../../types';
import { tenantScope } from '../../utils/tenantScope';
import { verifyChainEntry } from '../../utils/auditHash';
import { createErrorResponse } from '../../utils/errorResponse';
import { prisma } from '../../config/database';

const router = Router();


router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId } = req.tenantContext!;
    const {
      userId,
      action,
      resourceType,
      startDate,
      endDate,
      cursor,
      limit: limitStr,
    } = req.query;

    const limit = Math.min(parseInt(limitStr as string, 10) || 20, 100);

    
    const where: any = { tenantId };

    if (userId) where.userId = userId as string;
    if (action) where.action = action as string;
    if (resourceType) where.resourceType = resourceType as string;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    
    const queryArgs: any = {
      where,
      orderBy: { sequence: 'desc' as const },
      take: limit + 1, 
      select: {
        id: true,
        userId: true,
        action: true,
        resourceType: true,
        resourceId: true,
        previousValue: true,
        newValue: true,
        apiKeyPrefix: true,
        ipAddress: true,
        chainHash: true,
        sequence: true,
        createdAt: true,
      },
    };

    if (cursor) {
      queryArgs.cursor = { id: cursor as string };
      queryArgs.skip = 1; 
    }

    const entries = await prisma.auditLog.findMany(queryArgs);

    
    const hasMore = entries.length > limit;
    const data = hasMore ? entries.slice(0, limit) : entries;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    res.json({
      data,
      pagination: {
        nextCursor,
        hasMore,
        limit,
      },
    });
  } catch (error) {
    console.error('[AUDIT] Query error:', error);
    res.status(500).json(
      createErrorResponse('FETCH_ERROR', 'Failed to fetch audit logs')
    );
  }
});


router.get('/verify', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId } = req.tenantContext!;

    
    const entries = await prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { sequence: 'asc' },
    });

    if (entries.length === 0) {
      res.json({
        data: {
          intact: true,
          totalEntries: 0,
          message: 'No audit log entries found for this tenant.',
        },
      });
      return;
    }

    let expectedPreviousHash: string | null = null;
    let brokenAt: any = null;

    for (const entry of entries) {
      const result = verifyChainEntry(entry, expectedPreviousHash);

      if (!result.valid) {
        brokenAt = {
          entryId: entry.id,
          sequence: entry.sequence,
          action: entry.action,
          timestamp: entry.createdAt,
          storedHash: entry.chainHash,
          expectedHash: result.expectedHash,
        };
        break;
      }

      
      expectedPreviousHash = entry.chainHash;
    }

    if (brokenAt) {
      res.json({
        data: {
          intact: false,
          totalEntries: entries.length,
          message: 'Audit log chain has been tampered with!',
          brokenAt,
        },
      });
    } else {
      res.json({
        data: {
          intact: true,
          totalEntries: entries.length,
          message: 'Audit log chain is intact. No tampering detected.',
          lastVerifiedSequence: entries[entries.length - 1].sequence,
        },
      });
    }
  } catch (error) {
    console.error('[AUDIT] Verify error:', error);
    res.status(500).json(
      createErrorResponse('VERIFY_ERROR', 'Failed to verify audit chain')
    );
  }
});

export default router;