import { prisma } from '../../config/database';
import { computeChainHash } from '../../utils/auditHash';

interface CreateAuditParams {
  tenantId: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  previousValue?: any;
  newValue?: any;
  apiKeyPrefix?: string;
  ipAddress?: string;
}


export async function createAuditLog(params: CreateAuditParams): Promise<void> {
  const {
    tenantId,
    userId,
    action,
    resourceType,
    resourceId,
    previousValue,
    newValue,
    apiKeyPrefix,
    ipAddress,
  } = params;

  try {
    
    const lastEntry = await prisma.auditLog.findFirst({
      where: { tenantId },
      orderBy: { sequence: 'desc' },
      select: { chainHash: true, sequence: true },
    });

    const previousHash = lastEntry?.chainHash || null;
    const sequence = (lastEntry?.sequence || 0) + 1;
    const timestamp = new Date().toISOString();

    
    const chainHash = computeChainHash(
      {
        tenantId,
        userId: userId || null,
        action,
        resourceType,
        resourceId: resourceId || null,
        previousValue: previousValue || null,
        newValue: newValue || null,
        apiKeyPrefix: apiKeyPrefix || null,
        ipAddress: ipAddress || null,
        sequence,
        timestamp,
      },
      previousHash
    );

    
    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: userId || null,
        action,
        resourceType,
        resourceId: resourceId || null,
        previousValue: previousValue || null,
        newValue: newValue || null,
        apiKeyPrefix: apiKeyPrefix || null,
        ipAddress: ipAddress || null,
        chainHash,
        previousHash,
        sequence,
        createdAt: new Date(timestamp),
      },
    });
  } catch (error) {
    console.error('[AUDIT] Failed to create audit log:', error);
    
  }
}