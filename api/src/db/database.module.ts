import path from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { relations } from './relations.js';

/**
 * Registers the Postgres database and applies pending migrations before the first request.
 * Several instances starting at once should run `npm run db:migrate` as a release step instead.
 */
@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const db = drizzle({
          connection: config.getOrThrow<string>('DATABASE_URL'),
          relations,
        });
        await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../drizzle') });
        return { db };
      },
    }),
  ],
  exports: [DrizzleModule],
})
export class DatabaseModule {}
