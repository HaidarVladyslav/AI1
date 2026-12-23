import { Module } from '@nestjs/common';
import { LANGFUSE_SDK, realLangfuseSdk } from '../observability/langfuse.sdk.js';
import { LangfuseService } from '../observability/langfuse.service.js';
import { LlmService } from './llm.service.js';

@Module({
  providers: [LlmService, LangfuseService, { provide: LANGFUSE_SDK, useValue: realLangfuseSdk }],
  exports: [LlmService],
})
export class LlmModule {}
