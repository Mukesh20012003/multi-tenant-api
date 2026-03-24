import { Router, Request, Response } from 'express';
import { prisma } from '../../config/database';
import { generateApiKey, hashApiKey } from '../../utils/apiKey';
import { createErrorResponse } from '../../utils/errorResponse';
import { createAuditLog } from '../audit/audit.service';

const router = Router();

router.post('/register', async (req: Request, res: Response): Promise<void> => {
  try {
    const { tenantName, tenantSlug, ownerName, ownerEmail } = req.body;

    if (!tenantName || !tenantSlug || !ownerName || !ownerEmail) {
      res.status(400).json(
        createErrorResponse(
          'VALIDATION_ERROR',
          'Missing required fields',
          { required: ['tenantName', 'tenantSlug', 'ownerName', 'ownerEmail'] }
        )
      );
      return;
    }

    const existingTenant = await prisma.tenant.findUnique({
      where: { slug: tenantSlug },
    });

    if (existingTenant) {
      res.status(409).json(
        createErrorResponse('TENANT_EXISTS', 'A tenant with this slug already exists')
      );
      return;
    }

    const { rawKey, prefix } = generateApiKey();
    const keyHash = await hashApiKey(rawKey);

    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: tenantName, slug: tenantSlug },
      });

      const owner = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: ownerEmail,
          name: ownerName,
          role: 'OWNER',
        },
      });

      const apiKey = await tx.apiKey.create({
        data: {
          tenantId: tenant.id,
          keyHash,
          keyPrefix: prefix,
          label: 'default',
          createdByUserId: owner.id,
        },
      });

      return { tenant, owner, apiKey };
    });

    
    await createAuditLog({
      tenantId: result.tenant.id,
      userId: result.owner.id,
      action: 'TENANT_CREATED',
      resourceType: 'tenant',
      resourceId: result.tenant.id,
      newValue: { name: tenantName, slug: tenantSlug },
      apiKeyPrefix: prefix,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    });

    
    await createAuditLog({
      tenantId: result.tenant.id,
      userId: result.owner.id,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: result.owner.id,
      newValue: { email: ownerEmail, name: ownerName, role: 'OWNER' },
      apiKeyPrefix: prefix,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    });

    
    await createAuditLog({
      tenantId: result.tenant.id,
      userId: result.owner.id,
      action: 'API_KEY_CREATED',
      resourceType: 'api_key',
      resourceId: result.apiKey.id,
      newValue: { prefix, label: 'default' },
      apiKeyPrefix: prefix,
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    });

    res.status(201).json({
      data: {
        tenant: {
          id: result.tenant.id,
          name: result.tenant.name,
          slug: result.tenant.slug,
        },
        owner: {
          id: result.owner.id,
          email: result.owner.email,
          name: result.owner.name,
          role: result.owner.role,
        },
        apiKey: {
          prefix,
          rawKey,
          message: 'Save this API key now. It cannot be retrieved again.',
        },
      },
    });
  } catch (error) {
    console.error('Tenant registration error:', error);
    res.status(500).json(
      createErrorResponse('REGISTRATION_ERROR', 'Failed to register tenant')
    );
  }
});

export default router;