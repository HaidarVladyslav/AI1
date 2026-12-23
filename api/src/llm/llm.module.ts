import { Module } from '@nestjs/common';
import { LangfuseService } from '../observability/langfuse.service.js';
import { LlmService } from './llm.service.js';

@Module({
  providers: [LlmService, LangfuseService],
  exports: [LlmService],
})
export class LlmModule {}
