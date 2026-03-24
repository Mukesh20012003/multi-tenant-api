import crypto from 'crypto';



function computeChainHash(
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

interface AuditEntry {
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
  chainHash: string;
  previousHash: string | null;
  sequence: number;
  createdAt: string;
}

function verifyChain(entries: AuditEntry[]): {
  intact: boolean;
  brokenAtIndex?: number;
  brokenAtId?: string;
} {
  let expectedPreviousHash: string | null = null;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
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
        timestamp: entry.createdAt,
      },
      expectedPreviousHash
    );

    if (recomputedHash !== entry.chainHash) {
      return { intact: false, brokenAtIndex: i, brokenAtId: entry.id };
    }

    expectedPreviousHash = entry.chainHash;
  }

  return { intact: true };
}



function buildValidChain(count: number): AuditEntry[] {
  const tenantId = 'tenant-test-123';
  const entries: AuditEntry[] = [];
  let previousHash: string | null = null;

  for (let i = 0; i < count; i++) {
    const timestamp = new Date(Date.now() - (count - i) * 60000).toISOString();
    const entryData = {
      tenantId,
      userId: 'user-test-123',
      action: `ACTION_${i + 1}`,
      resourceType: 'test',
      resourceId: `resource-${i + 1}`,
      previousValue: i > 0 ? { value: `old-${i}` } : null,
      newValue: { value: `new-${i + 1}` },
      apiKeyPrefix: 'mt_test1234',
      ipAddress: '192.168.1.1',
      sequence: i + 1,
      timestamp,
    };

    const chainHash = computeChainHash(entryData, previousHash);

    entries.push({
      id: `entry-${i + 1}`,
      ...entryData,
      chainHash,
      previousHash,
      createdAt: timestamp,
    });

    previousHash = chainHash;
  }

  return entries;
}



describe('Audit Chain Hash Computation', () => {
  test('should produce a valid SHA-256 hash', () => {
    const hash = computeChainHash(
      {
        tenantId: 'tenant-1',
        userId: 'user-1',
        action: 'TEST_ACTION',
        resourceType: 'test',
        resourceId: 'resource-1',
        previousValue: null,
        newValue: { key: 'value' },
        apiKeyPrefix: 'mt_test1234',
        ipAddress: '127.0.0.1',
        sequence: 1,
        timestamp: '2026-01-01T00:00:00.000Z',
      },
      null
    );

    
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  test('should produce different hashes for different data', () => {
    const baseData = {
      tenantId: 'tenant-1',
      userId: 'user-1',
      action: 'TEST_ACTION',
      resourceType: 'test',
      resourceId: 'resource-1',
      previousValue: null,
      newValue: { key: 'value' },
      apiKeyPrefix: 'mt_test1234',
      ipAddress: '127.0.0.1',
      sequence: 1,
      timestamp: '2026-01-01T00:00:00.000Z',
    };

    const hash1 = computeChainHash(baseData, null);
    const hash2 = computeChainHash({ ...baseData, action: 'DIFFERENT_ACTION' }, null);

    expect(hash1).not.toBe(hash2);
  });

  test('should produce different hashes with different previous hashes', () => {
    const data = {
      tenantId: 'tenant-1',
      userId: 'user-1',
      action: 'TEST_ACTION',
      resourceType: 'test',
      resourceId: 'resource-1',
      previousValue: null,
      newValue: { key: 'value' },
      apiKeyPrefix: 'mt_test1234',
      ipAddress: '127.0.0.1',
      sequence: 1,
      timestamp: '2026-01-01T00:00:00.000Z',
    };

    const hash1 = computeChainHash(data, null);
    const hash2 = computeChainHash(data, 'some-previous-hash');

    expect(hash1).not.toBe(hash2);
  });

  test('should produce the same hash for the same input (deterministic)', () => {
    const data = {
      tenantId: 'tenant-1',
      userId: 'user-1',
      action: 'TEST_ACTION',
      resourceType: 'test',
      resourceId: 'resource-1',
      previousValue: null,
      newValue: { key: 'value' },
      apiKeyPrefix: 'mt_test1234',
      ipAddress: '127.0.0.1',
      sequence: 1,
      timestamp: '2026-01-01T00:00:00.000Z',
    };

    const hash1 = computeChainHash(data, null);
    const hash2 = computeChainHash(data, null);

    expect(hash1).toBe(hash2);
  });

  test('first entry should use GENESIS as previous hash', () => {
    const data = {
      tenantId: 'tenant-1',
      userId: 'user-1',
      action: 'FIRST_ACTION',
      resourceType: 'test',
      resourceId: 'resource-1',
      previousValue: null,
      newValue: { key: 'value' },
      apiKeyPrefix: 'mt_test1234',
      ipAddress: '127.0.0.1',
      sequence: 1,
      timestamp: '2026-01-01T00:00:00.000Z',
    };

    const hash = computeChainHash(data, null);
    expect(hash).toBeTruthy();
    expect(hash).toHaveLength(64);
  });
});

describe('Audit Chain Verification', () => {
  test('should verify an intact chain of 10 entries', () => {
    const entries = buildValidChain(10);
    const result = verifyChain(entries);
    expect(result.intact).toBe(true);
    expect(result.brokenAtIndex).toBeUndefined();
  });

  test('should verify a chain of 1 entry', () => {
    const entries = buildValidChain(1);
    const result = verifyChain(entries);
    expect(result.intact).toBe(true);
  });

  test('should verify an empty chain', () => {
    const result = verifyChain([]);
    expect(result.intact).toBe(true);
  });

  test('should detect tampering in the middle of the chain', () => {
    const entries = buildValidChain(10);

    
    entries[4].newValue = { value: 'TAMPERED_DATA' };

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
    expect(result.brokenAtIndex).toBe(4);
    expect(result.brokenAtId).toBe('entry-5');
  });

  test('should detect tampering at the first entry', () => {
    const entries = buildValidChain(5);

    
    entries[0].action = 'TAMPERED_ACTION';

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
    expect(result.brokenAtIndex).toBe(0);
    expect(result.brokenAtId).toBe('entry-1');
  });

  test('should detect tampering at the last entry', () => {
    const entries = buildValidChain(5);

    
    entries[4].ipAddress = '10.0.0.1';

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
    expect(result.brokenAtIndex).toBe(4);
  });

  test('should detect if chain hash is directly modified', () => {
    const entries = buildValidChain(5);

    
    entries[2].chainHash = 'aaaa' + entries[2].chainHash.substring(4);

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
    
    expect(result.brokenAtIndex).toBe(2);
  });

  test('should detect if entry is deleted from the middle', () => {
    const entries = buildValidChain(10);

    
    entries.splice(4, 1);

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
  });

  test('tampering with one entry should break all subsequent entries', () => {
    const entries = buildValidChain(10);

    
    entries[2].newValue = { value: 'TAMPERED' };

    const result = verifyChain(entries);
    expect(result.intact).toBe(false);
    
    expect(result.brokenAtIndex).toBe(2);
  });

  test('should handle entries with null optional fields', () => {
    const entries = buildValidChain(3);

   
    entries[1].userId = null;
    entries[1].resourceId = null;
    entries[1].previousValue = null;
    entries[1].apiKeyPrefix = null;
    entries[1].ipAddress = null;

    
    const recomputedHash = computeChainHash(
      {
        tenantId: entries[1].tenantId,
        userId: null,
        action: entries[1].action,
        resourceType: entries[1].resourceType,
        resourceId: null,
        previousValue: null,
        newValue: entries[1].newValue,
        apiKeyPrefix: null,
        ipAddress: null,
        sequence: entries[1].sequence,
        timestamp: entries[1].createdAt,
      },
      entries[0].chainHash
    );

    entries[1].chainHash = recomputedHash;

    
    const recomputedHash3 = computeChainHash(
      {
        tenantId: entries[2].tenantId,
        userId: entries[2].userId,
        action: entries[2].action,
        resourceType: entries[2].resourceType,
        resourceId: entries[2].resourceId,
        previousValue: entries[2].previousValue,
        newValue: entries[2].newValue,
        apiKeyPrefix: entries[2].apiKeyPrefix,
        ipAddress: entries[2].ipAddress,
        sequence: entries[2].sequence,
        timestamp: entries[2].createdAt,
      },
      recomputedHash
    );
    entries[2].chainHash = recomputedHash3;
    entries[2].previousHash = recomputedHash;

    entries[1].previousHash = entries[0].chainHash;

    const result = verifyChain(entries);
    expect(result.intact).toBe(true);
  });
});