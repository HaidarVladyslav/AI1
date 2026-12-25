/**
 * Creates three dummy accounts for trying the app locally. Passwords are fixed and public, so
 * never run this against a real database. Existing accounts are left alone.
 *
 * Run: npm run seed:users
 */
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { relations } from '../db/relations.js';
import { users } from '../db/schema.js';
import { hashPassword } from './password.js';

try {
  process.loadEnvFile(join(import.meta.dirname, '..', '..', '.env'));
} catch {
  // no .env file - rely on the environment
}

const DUMMY_PASSWORD = 'demo-password';
const DUMMY_USERS = [
  { email: 'admin@example.test', name: 'Demo Admin', role: 'admin' },
  { email: 'staff@example.test', name: 'Demo Agent', role: 'staff' },
  { email: 'customer@example.test', name: 'Demo Customer', role: 'customer' },
];

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle({ client: pool, relations });
const passwordHash = await hashPassword(DUMMY_PASSWORD);

for (const user of DUMMY_USERS) {
  await db
    .insert(users)
    .values({ ...user, passwordHash })
    .onConflictDoNothing({ target: users.email });
  console.log(`ok ${user.email} (${user.role})`);
}
console.log(`password for all dummy accounts: ${DUMMY_PASSWORD}`);
await pool.end();
