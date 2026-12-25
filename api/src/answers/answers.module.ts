import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { RagModule } from '../rag/rag.module.js';
import { AnswersController } from './answers.controller.js';
import { AnswersService } from './answers.service.js';

@Module({
  imports: [LlmModule, RagModule],
  controllers: [AnswersController],
  providers: [AnswersService],
})
export class AnswersModule {}
