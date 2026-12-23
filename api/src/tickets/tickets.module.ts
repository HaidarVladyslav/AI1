import { Module } from '@nestjs/common';
import { DatabaseModule } from '../db/database.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { PendingToolCallsStore } from './pending-tool-calls.store.js';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { TicketsController } from './tickets.controller.js';
import { TicketsRepository } from './tickets.repository.js';
import { ToolCallsService } from './tool-calls.service.js';
import { ToolRunnerCallsService } from './tool-runner-calls.service.js';

@Module({
  imports: [LlmModule, DatabaseModule],
  controllers: [TicketsController],
  providers: [
    TicketAnalyzerService,
    TicketsRepository,
    PendingToolCallsStore,
    ToolCallsService,
    ToolRunnerCallsService,
  ],
})
export class TicketsModule {}
