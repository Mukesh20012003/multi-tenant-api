import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcrypt';
import crypto from 'crypto';

const prisma = new PrismaClient();



function generateApiKey(): { rawKey: string; prefix: string } {
  const raw = uuidv4().replace(/-/g, '');
  const rawKey = `mt_${raw}`;
  const prefix = rawKey.substring(0, 11);
  return { rawKey, prefix };
}

async function hashApiKey(rawKey: string): Promise<string> {
  return bcrypt.hash(rawKey, 10);
}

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



interface TenantSeedData {
  name: string;
  slug: string;
  owner: { name: string; email: string };
  members: Array<{ name: string; email: string }>;
}

const tenantsData: TenantSeedData[] = [
  {
    name: 'Acme Corporation',
    slug: 'acme-corp',
    owner: { name: 'Alice Johnson', email: 'alice@acme-corp.com' },
    members: [
      { name: 'Bob Smith', email: 'bob@acme-corp.com' },
      { name: 'Charlie Brown', email: 'charlie@acme-corp.com' },
    ],
  },
  {
    name: 'Beta Industries',
    slug: 'beta-ind',
    owner: { name: 'Diana Prince', email: 'diana@beta-ind.com' },
    members: [
      { name: 'Edward Norton', email: 'edward@beta-ind.com' },
      { name: 'Fiona Apple', email: 'fiona@beta-ind.com' },
    ],
  },
];



function getAuditActions(
  tenantId: string,
  ownerId: string,
  member1Id: string,
  member2Id: string,
  apiKeyPrefix: string,
  tenantData: TenantSeedData
): Array<{
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  previousValue: any;
  newValue: any;
}> {
  return [
    {
      userId: ownerId,
      action: 'TENANT_CREATED',
      resourceType: 'tenant',
      resourceId: tenantId,
      previousValue: null,
      newValue: { name: tenantData.name, slug: tenantData.slug },
    },
    {
      userId: ownerId,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: ownerId,
      previousValue: null,
      newValue: { email: tenantData.owner.email, name: tenantData.owner.name, role: 'OWNER' },
    },
    {
      userId: ownerId,
      action: 'API_KEY_CREATED',
      resourceType: 'api_key',
      resourceId: uuidv4(),
      previousValue: null,
      newValue: { prefix: apiKeyPrefix, label: 'default' },
    },
    {
      userId: ownerId,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: member1Id,
      previousValue: null,
      newValue: { email: tenantData.members[0].email, name: tenantData.members[0].name, role: 'MEMBER' },
    },
    {
      userId: ownerId,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: member2Id,
      previousValue: null,
      newValue: { email: tenantData.members[1].email, name: tenantData.members[1].name, role: 'MEMBER' },
    },
    {
      userId: member1Id,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: member1Id,
      previousValue: { name: tenantData.members[0].name },
      newValue: { name: tenantData.members[0].name + ' Jr.' },
    },
    {
      userId: ownerId,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: member1Id,
      previousValue: { name: tenantData.members[0].name + ' Jr.' },
      newValue: { name: tenantData.members[0].name },
    },
    {
      userId: ownerId,
      action: 'API_KEY_ROTATED',
      resourceType: 'api_key',
      resourceId: uuidv4(),
      previousValue: { oldKeyPrefix: apiKeyPrefix },
      newValue: { newKeyPrefix: 'mt_rotated', gracePeriod: '15 minutes' },
    },
    {
      userId: member2Id,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: member2Id,
      previousValue: { name: tenantData.members[1].name },
      newValue: { name: tenantData.members[1].name + ' Updated' },
    },
    {
      userId: ownerId,
      action: 'USER_UPDATED',
      resourceType: 'user',
      resourceId: member2Id,
      previousValue: { name: tenantData.members[1].name + ' Updated' },
      newValue: { name: tenantData.members[1].name },
    },
    {
      userId: ownerId,
      action: 'SETTINGS_UPDATED',
      resourceType: 'tenant',
      resourceId: tenantId,
      previousValue: { notifications: false },
      newValue: { notifications: true },
    },
    {
      userId: ownerId,
      action: 'API_KEY_CREATED',
      resourceType: 'api_key',
      resourceId: uuidv4(),
      previousValue: null,
      newValue: { prefix: 'mt_secondary', label: 'secondary-key' },
    },
  ];
}



async function seed(): Promise<void> {
  console.log(' Starting seed...\n');

  
  console.log(' Cleaning existing data...');
  
  
  try {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS no_delete_audit_logs ON audit_logs');
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS no_update_audit_logs ON audit_logs');
  } catch {
    
  }

  await prisma.emailLog.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.apiKey.deleteMany();
  await prisma.user.deleteMany();
  await prisma.tenant.deleteMany();
  await prisma.rateLimitConfig.deleteMany();

  
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION prevent_audit_log_update()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'UPDATE operations are not allowed on audit_logs table. Audit logs are append-only.';
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql
  `);

  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION prevent_audit_log_delete()
    RETURNS TRIGGER AS $$
    BEGIN
      RAISE EXCEPTION 'DELETE operations are not allowed on audit_logs table. Audit logs are append-only.';
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER no_update_audit_logs
      BEFORE UPDATE ON audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION prevent_audit_log_update()
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER no_delete_audit_logs
      BEFORE DELETE ON audit_logs
      FOR EACH ROW
      EXECUTE FUNCTION prevent_audit_log_delete()
  `);

  console.log(' Cleanup done, triggers re-applied\n');

  
  const apiKeys: Array<{ tenant: string; rawKey: string; prefix: string; role: string }> = [];

  
  for (const tenantData of tenantsData) {
    console.log(` Creating tenant: ${tenantData.name}`);

    
    const tenant = await prisma.tenant.create({
      data: {
        name: tenantData.name,
        slug: tenantData.slug,
      },
    });

    
    const owner = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: tenantData.owner.email,
        name: tenantData.owner.name,
        role: 'OWNER',
      },
    });

    
    const ownerKey = generateApiKey();
    const ownerKeyHash = await hashApiKey(ownerKey.rawKey);
    await prisma.apiKey.create({
      data: {
        tenantId: tenant.id,
        keyHash: ownerKeyHash,
        keyPrefix: ownerKey.prefix,
        label: 'owner-default',
        createdByUserId: owner.id,
      },
    });

    apiKeys.push({
      tenant: tenantData.name,
      rawKey: ownerKey.rawKey,
      prefix: ownerKey.prefix,
      role: 'OWNER',
    });

    console.log(`   Owner: ${tenantData.owner.name} (${tenantData.owner.email})`);

    
    const memberIds: string[] = [];
    for (const memberData of tenantData.members) {
      const member = await prisma.user.create({
        data: {
          tenantId: tenant.id,
          email: memberData.email,
          name: memberData.name,
          role: 'MEMBER',
        },
      });
      memberIds.push(member.id);

      
      const memberKey = generateApiKey();
      const memberKeyHash = await hashApiKey(memberKey.rawKey);
      await prisma.apiKey.create({
        data: {
          tenantId: tenant.id,
          keyHash: memberKeyHash,
          keyPrefix: memberKey.prefix,
          label: `member-${memberData.name.toLowerCase().replace(/\s+/g, '-')}`,
          createdByUserId: member.id,
        },
      });

      apiKeys.push({
        tenant: tenantData.name,
        rawKey: memberKey.rawKey,
        prefix: memberKey.prefix,
        role: 'MEMBER',
      });

      console.log(`   Member: ${memberData.name} (${memberData.email})`);
    }

    
    console.log(`   Creating audit log chain...`);

    const auditActions = getAuditActions(
      tenant.id,
      owner.id,
      memberIds[0],
      memberIds[1],
      ownerKey.prefix,
      tenantData
    );

    let previousHash: string | null = null;

    for (let i = 0; i < auditActions.length; i++) {
      const action = auditActions[i];
      const sequence = i + 1;
      const timestamp = new Date(Date.now() - (auditActions.length - i) * 60000).toISOString();

      const chainHash = computeChainHash(
        {
          tenantId: tenant.id,
          userId: action.userId,
          action: action.action,
          resourceType: action.resourceType,
          resourceId: action.resourceId,
          previousValue: action.previousValue,
          newValue: action.newValue,
          apiKeyPrefix: ownerKey.prefix,
          ipAddress: '192.168.1.100',
          sequence,
          timestamp,
        },
        previousHash
      );

      await prisma.auditLog.create({
        data: {
          tenantId: tenant.id,
          userId: action.userId,
          action: action.action,
          resourceType: action.resourceType,
          resourceId: action.resourceId,
          previousValue: action.previousValue,
          newValue: action.newValue,
          apiKeyPrefix: ownerKey.prefix,
          ipAddress: '192.168.1.100',
          chainHash,
          previousHash,
          sequence,
          createdAt: new Date(timestamp),
        },
      });

      previousHash = chainHash;
    }

    console.log(`   ${auditActions.length} audit entries created with valid chain\n`);
  }

  
  console.log(' Creating rate limit configurations...');

  const rateLimitConfigs = [
    { endpoint: 'GET:/users', limit: 100, windowMs: 60000 },
    { endpoint: 'POST:/users', limit: 30, windowMs: 60000 },
    { endpoint: 'PATCH:/users', limit: 30, windowMs: 60000 },
    { endpoint: 'DELETE:/users', limit: 20, windowMs: 60000 },
    { endpoint: 'GET:/api-keys', limit: 50, windowMs: 60000 },
    { endpoint: 'POST:/api-keys/rotate', limit: 5, windowMs: 60000 },
    { endpoint: 'POST:/tenants/register', limit: 10, windowMs: 60000 },
    { endpoint: 'GET:/audit', limit: 100, windowMs: 60000 },
    { endpoint: 'GET:/audit/verify', limit: 10, windowMs: 60000 },
  ];

  for (const config of rateLimitConfigs) {
    await prisma.rateLimitConfig.create({ data: config });
  }

  console.log(`   ${rateLimitConfigs.length} rate limit configs created\n`);

  
  console.log(' Creating sample email logs...');

  const tenants = await prisma.tenant.findMany();
  for (const tenant of tenants) {
    await prisma.emailLog.create({
      data: {
        tenantId: tenant.id,
        recipient: `admin@${tenant.slug}.com`,
        template: 'USER_INVITED',
        subject: `You have been invited to ${tenant.name}`,
        status: 'SENT',
        attemptCount: 1,
        previewUrl: 'https://ethereal.email/message/sample',
      },
    });

    await prisma.emailLog.create({
      data: {
        tenantId: tenant.id,
        recipient: `member@${tenant.slug}.com`,
        template: 'API_KEY_ROTATED',
        subject: `API Key Rotated - ${tenant.name}`,
        status: 'SENT',
        attemptCount: 1,
      },
    });
  }

  console.log('   Sample email logs created\n');

  
  console.log('═══════════════════════════════════════════════════');
  console.log('            SEED COMPLETED SUCCESSFULLY');
  console.log('═══════════════════════════════════════════════════\n');

  console.log(' API Keys (save these — they cannot be retrieved again):\n');

  for (const key of apiKeys) {
    console.log(`  Tenant: ${key.tenant}`);
    console.log(`  Role:   ${key.role}`);
    console.log(`  Prefix: ${key.prefix}`);
    console.log(`  Key:    ${key.rawKey}`);
    console.log('  ---');
  }

  console.log('\n Summary:');
  console.log(`  Tenants:       ${tenantsData.length}`);
  console.log(`  Users:         ${tenantsData.length * 3} (${tenantsData.length} owners + ${tenantsData.length * 2} members)`);
  console.log(`  API Keys:      ${apiKeys.length}`);
  console.log(`  Audit Entries: ${tenantsData.length * 12} (valid chain per tenant)`);
  console.log(`  Rate Configs:  ${rateLimitConfigs.length}`);
  console.log(`  Email Logs:    ${tenantsData.length * 2}`);

  console.log('\n Internal API Key for /health and /metrics:');
  console.log(`  ${process.env.INTERNAL_API_KEY || 'internal-secret-key-change-in-production'}`);

  console.log('\n Ready to test!\n');
}


seed()
  .catch((error) => {
    console.error(' Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });