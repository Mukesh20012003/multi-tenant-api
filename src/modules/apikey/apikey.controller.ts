import { Router, Response } from 'express';
import { authorize } from '../../middleware/authorize';
import { AuthenticatedRequest } from '../../types';
import { tenantScope } from '../../utils/tenantScope';
import { generateApiKey, hashApiKey } from '../../utils/apiKey';
import { createErrorResponse } from '../../utils/errorResponse';
import { createAuditLog } from '../audit/audit.service';
import { queueEmail } from '../email/email.service';
import { prisma } from '../../config/database';

const router = Router();


router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { tenantId } = req.tenantContext!;
    const keys = await tenantScope.apiKeys.findMany(tenantId, {
      select: {
        id: true,
        keyPrefix: true,
        label: true,
        isActive: true,
        expiresAt: true,
        createdAt: true,
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    res.json({ data: keys });
  } catch (error) {
    res.status(500).json(createErrorResponse('FETCH_ERROR', 'Failed to fetch API keys'));
  }
});


router.post(
  '/rotate',
  authorize('OWNER'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const { tenantId, userId, apiKeyPrefix } = req.tenantContext!;

      const { rawKey, prefix } = generateApiKey();
      const keyHash = await hashApiKey(rawKey);
      const gracePeriodEnd = new Date(Date.now() + 15 * 60 * 1000);

      const oldKey = await tenantScope.apiKeys.findFirst(tenantId, {
        where: { keyPrefix: apiKeyPrefix, isActive: true },
      });

      if (oldKey) {
        await tenantScope.apiKeys.update(tenantId, oldKey.id, {
          expiresAt: gracePeriodEnd,
        });
      }

      const newKey = await tenantScope.apiKeys.create(tenantId, {
        keyHash,
        keyPrefix: prefix,
        label: `rotated-${new Date().toISOString()}`,
        createdByUserId: userId,
      });

      
      await createAuditLog({
        tenantId,
        userId,
        action: 'API_KEY_ROTATED',
        resourceType: 'api_key',
        resourceId: newKey.id,
        previousValue: { oldKeyPrefix: apiKeyPrefix },
        newValue: { newKeyPrefix: prefix, oldKeyExpiresAt: gracePeriodEnd.toISOString() },
        apiKeyPrefix,
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
      });

      
      const owner = await prisma.user.findFirst({
        where: { id: userId, tenantId },
      });
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
      });

      if (owner && tenant) {
        await queueEmail({
          tenantId,
          recipient: owner.email,
          templateName: 'API_KEY_ROTATED',
          variables: {
            ownerName: owner.name,
            tenantName: tenant.name,
            oldKeyPrefix: apiKeyPrefix,
            newKeyPrefix: prefix,
            expiresAt: gracePeriodEnd.toISOString(),
            rotatedBy: owner.name,
            ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
          },
        });
      }

      res.status(201).json({
        data: {
          newKey: {
            prefix,
            rawKey,
            message: 'Save this API key now. It cannot be retrieved again.',
          },
          oldKey: {
            prefix: apiKeyPrefix,
            expiresAt: gracePeriodEnd.toISOString(),
            message: 'Old key will remain valid for 15 minutes.',
          },
        },
      });
    } catch (error) {
      console.error('Key rotation error:', error);
      res.status(500).json(createErrorResponse('ROTATION_ERROR', 'Failed to rotate API key'));
    }
  }
);

export default router;