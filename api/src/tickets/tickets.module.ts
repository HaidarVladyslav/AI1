import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { TicketsController } from './tickets.controller.js';
import { TicketsRepository } from './tickets.repository.js';
import { ToolCallsService } from './tool-calls.service.js';
import { ToolRunnerCallsService } from './tool-runner-calls.service.js';

@Module({
  imports: [LlmModule],
  controllers: [TicketsController],
  providers: [TicketAnalyzerService, TicketsRepository, ToolCallsService, ToolRunnerCallsService],
})
export class TicketsModule {}
