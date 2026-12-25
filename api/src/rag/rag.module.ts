import { Module } from '@nestjs/common';
import { DatabaseModule } from '../db/database.module.js';
import { HelpChunkStore } from './help-chunk.store.js';
import { HelpRetriever } from './help-retriever.service.js';

/** The help-center index: the Postgres store and the naive RAG retriever that reads from it. */
@Module({
  imports: [DatabaseModule],
  providers: [HelpChunkStore, HelpRetriever],
  exports: [HelpChunkStore, HelpRetriever],
})
export class RagModule {}
