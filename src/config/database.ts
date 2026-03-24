import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: ['error', 'warn'],
});

export async function connectDatabase(): Promise<void> {
  try {
    await prisma.$connect();
    console.log(' Database connected');
  } catch (error) {
    console.error(' Database connection error:', error);
    process.exit(1);
  }
}