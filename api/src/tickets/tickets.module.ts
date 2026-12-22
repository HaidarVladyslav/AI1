import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { TicketsController } from './tickets.controller.js';
import { TicketsRepository } from './tickets.repository.js';

@Module({
  imports: [LlmModule],
  controllers: [TicketsController],
  providers: [TicketAnalyzerService, TicketsRepository],
})
export class TicketsModule {}
