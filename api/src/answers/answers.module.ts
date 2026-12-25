import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { RagModule } from '../rag/rag.module.js';
import { AnswersController } from './answers.controller.js';
import { AnswersService } from './answers.service.js';

@Module({
  imports: [LlmModule, RagModule, AuthModule],
  controllers: [AnswersController],
  providers: [AnswersService],
})
export class AnswersModule {}
