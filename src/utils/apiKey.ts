import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcrypt';

const SALT_ROUNDS = 10;


export function generateApiKey(): { rawKey: string; prefix: string } {
  const raw = uuidv4().replace(/-/g, '');
  const rawKey = `mt_${raw}`;
  const prefix = rawKey.substring(0, 11); 
  return { rawKey, prefix };
}


export async function hashApiKey(rawKey: string): Promise<string> {
  return bcrypt.hash(rawKey, SALT_ROUNDS);
}


export async function verifyApiKey(rawKey: string, hashedKey: string): Promise<boolean> {
  return bcrypt.compare(rawKey, hashedKey);
}