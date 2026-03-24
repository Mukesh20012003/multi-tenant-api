import { Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { verifyApiKey } from '../utils/apiKey';
import { createErrorResponse } from '../utils/errorResponse';
import { AuthenticatedRequest } from '../types';

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawKey = req.headers['x-api-key'] as string;

    if (!rawKey) {
      res.status(401).json(
        createErrorResponse('MISSING_API_KEY', 'X-API-Key header is required')
      );
      return;
    }

    if (!rawKey.startsWith('mt_')) {
      res.status(401).json(
        createErrorResponse('INVALID_API_KEY_FORMAT', 'API key must start with mt_')
      );
      return;
    }

    const prefix = rawKey.substring(0, 11);
    console.log('[AUTH] Looking up key with prefix:', prefix);

    const candidateKeys = await prisma.apiKey.findMany({
      where: {
        keyPrefix: prefix,
        isActive: true,
      },
      include: {
        createdBy: true,
        tenant: true,
      },
    });

    console.log('[AUTH] Found candidates:', candidateKeys.length);

    if (candidateKeys.length === 0) {
      res.status(401).json(
        createErrorResponse('INVALID_API_KEY', 'API key is invalid or inactive')
      );
      return;
    }

    let matchedKey = null;
    for (const candidate of candidateKeys) {
      if (candidate.expiresAt && new Date() > candidate.expiresAt) {
        await prisma.apiKey.update({
          where: { id: candidate.id },
          data: { isActive: false },
        });
        continue;
      }

      console.log('[AUTH] Verifying key against hash...');
      const isValid = await verifyApiKey(rawKey, candidate.keyHash);
      console.log('[AUTH] Key valid:', isValid);

      if (isValid) {
        matchedKey = candidate;
        break;
      }
    }

    if (!matchedKey) {
      res.status(401).json(
        createErrorResponse('INVALID_API_KEY', 'API key is invalid or expired')
      );
      return;
    }

    req.tenantContext = {
      tenantId: matchedKey.tenantId,
      userId: matchedKey.createdByUserId,
      userRole: matchedKey.createdBy.role as 'OWNER' | 'MEMBER',
      apiKeyPrefix: matchedKey.keyPrefix,
    };

    console.log('[AUTH] Authenticated tenant:', matchedKey.tenant.name);
    next();
  } catch (error) {
    console.error('[AUTH] Error:', error);
    res.status(500).json(
      createErrorResponse('AUTH_ERROR', 'Authentication failed')
    );
  }
}