import crypto from 'crypto';


export function computeChainHash(
  entryData: {
    tenantId: string;
    userId?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    previousValue?: any;
    newValue?: any;
    apiKeyPrefix?: string | null;
    ipAddress?: string | null;
    sequence: number;
    timestamp: string;
  },
  previousHash: string | null
): string {
  const payload = JSON.stringify({
    tenantId: entryData.tenantId,
    userId: entryData.userId || null,
    action: entryData.action,
    resourceType: entryData.resourceType,
    resourceId: entryData.resourceId || null,
    previousValue: entryData.previousValue || null,
    newValue: entryData.newValue || null,
    apiKeyPrefix: entryData.apiKeyPrefix || null,
    ipAddress: entryData.ipAddress || null,
    sequence: entryData.sequence,
    timestamp: entryData.timestamp,
    previousHash: previousHash || 'GENESIS',
  });

  return crypto.createHash('sha256').update(payload).digest('hex');
}


export function verifyChainEntry(
  entry: {
    id: string;
    tenantId: string;
    userId: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    previousValue: any;
    newValue: any;
    apiKeyPrefix: string | null;
    ipAddress: string | null;
    sequence: number;
    chainHash: string;
    previousHash: string | null;
    createdAt: Date;
  },
  expectedPreviousHash: string | null
): { valid: boolean; expectedHash: string } {
  const recomputedHash = computeChainHash(
    {
      tenantId: entry.tenantId,
      userId: entry.userId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      previousValue: entry.previousValue,
      newValue: entry.newValue,
      apiKeyPrefix: entry.apiKeyPrefix,
      ipAddress: entry.ipAddress,
      sequence: entry.sequence,
      timestamp: entry.createdAt.toISOString(),
    },
    expectedPreviousHash
  );

  return {
    valid: recomputedHash === entry.chainHash,
    expectedHash: recomputedHash,
  };
}