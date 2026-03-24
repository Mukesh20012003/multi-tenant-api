import { prisma } from './database';

export async function applyAuditTriggers(): Promise<void> {
  try {
    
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
      DROP TRIGGER IF EXISTS no_update_audit_logs ON audit_logs
    `);

    await prisma.$executeRawUnsafe(`
      DROP TRIGGER IF EXISTS no_delete_audit_logs ON audit_logs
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

    console.log(' Audit log triggers applied (append-only enforced)');
  } catch (error) {
    console.error('  Could not apply audit triggers:', error);
  }
}