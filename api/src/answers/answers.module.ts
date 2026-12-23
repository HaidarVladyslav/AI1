import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { HelpRetriever } from '../rag/help-retriever.service.js';
import { AnswersController } from './answers.controller.js';
import { AnswersService } from './answers.service.js';

@Module({
  imports: [LlmModule],
  controllers: [AnswersController],
  providers: [AnswersService, HelpRetriever],
})
export class AnswersModule {}
