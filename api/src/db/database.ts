import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { relations } from './relations.js';

/** The injected database type. Injected with @InjectDrizzle(), so import it as a type only. */
export type Database = NodePgDatabase<typeof relations>;
