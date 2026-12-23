import { defineRelations } from 'drizzle-orm';
import { schema } from './schema.js';

/** Drizzle v1 reads tables through `relations`. Add relations here when a table references another. */
export const relations = defineRelations(schema);
