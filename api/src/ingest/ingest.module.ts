import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { RagModule } from '../rag/rag.module.js';
import { HELP_INGEST_QUEUE, HelpIngestProcessor } from './help-ingest.processor.js';

/** Keeps the help-center index in Postgres up to date from the Markdown files. */
@Module({
  imports: [BullModule.registerQueue({ name: HELP_INGEST_QUEUE }), RagModule],
  providers: [HelpIngestProcessor],
})
export class IngestModule {}
