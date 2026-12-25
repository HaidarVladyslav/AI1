import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { StaffGuard } from '../auth/staff.guard.js';
import type { Response } from 'express';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { AnalyzeTicketBody, SaveTicketBody } from './ticket.schemas.js';
import { TicketsRepository } from './tickets.repository.js';
import { ToolCallsService } from './tool-calls.service.js';
import { ToolRunnerCallsService } from './tool-runner-calls.service.js';

@UseGuards(StaffGuard)
@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly analyzer: TicketAnalyzerService,
    private readonly tickets: TicketsRepository,
    private readonly toolCalls: ToolCallsService,
    private readonly toolRunnerCalls: ToolRunnerCallsService,
  ) {}

  /**
   * Streams NDJSON: one AnalyzeEvent per line. POST + fetch (not EventSource), so the
   * browser can send a body and, later, an Authorization header.
   * When the client disconnects, cancel() aborts the upstream LLM call so we stop paying for it.
   */
  @Post('analyze')
  @HttpCode(200)
  @Header('Content-Type', 'application/x-ndjson')
  @Header('Cache-Control', 'no-cache')
  analyze(
    @Body({ schema: AnalyzeTicketBody }) body: AnalyzeTicketBody,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const abort = new AbortController();
    // Abort as soon as the client disconnects. Otherwise the model call keeps running until the
    // next write to a closed socket, which can take seconds. A finished response is not a cancel.
    res?.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    const events = this.analyzer.analyze(body.text, abort.signal);
    return new ReadableStream<string>({
      async pull(controller) {
        try {
          const { done, value } = await events.next();
          if (done) controller.close();
          else controller.enqueue(JSON.stringify(value) + '\n');
        } catch {
          if (abort.signal.aborted) return; // the client left: nobody is reading
          controller.enqueue(
            JSON.stringify({ type: 'error', message: 'Unexpected server error.' }) + '\n',
          );
          controller.close();
        }
      },
      async cancel() {
        abort.abort();
        await events.return(undefined);
      },
    });
  }

  /**
   * Week 1: the user clicks "Save" after reviewing the analysis.
   * Week 2: the model proposes a `save_ticket` tool call and this becomes the
   * "user approved it" step (see save-ticket.tool.ts).
   */
  @Post()
  save(@Body({ schema: SaveTicketBody }) body: SaveTicketBody) {
    return this.tickets.save(body);
  }

  /** Week 2: ask the model to propose a save_ticket call. Nothing is saved yet. */
  @Post('tool-calls')
  proposeToolCall(@Body({ schema: SaveTicketBody }) body: SaveTicketBody) {
    return this.toolCalls.propose(body.originalText, body.analysis);
  }

  /** Week 2: the user approved the proposal - run save_ticket and send the tool_result back. */
  @Post('tool-calls/:id/approve')
  @HttpCode(200)
  approveToolCall(@Param('id') id: string) {
    return this.toolCalls.approve(id);
  }

  /** Week 2: the user declined the proposal - nothing is saved, the model is told it was declined. */
  @Post('tool-calls/:id/reject')
  @HttpCode(200)
  rejectToolCall(@Param('id') id: string) {
    return this.toolCalls.reject(id);
  }

  /** Same flow as tool-calls, but the loop is run by client.beta.messages.toolRunner. */
  @Post('tool-runner-calls')
  proposeRunnerToolCall(@Body({ schema: SaveTicketBody }) body: SaveTicketBody) {
    return this.toolRunnerCalls.propose(body.originalText, body.analysis);
  }

  @Post('tool-runner-calls/:id/approve')
  @HttpCode(200)
  approveRunnerToolCall(@Param('id') id: string) {
    return this.toolRunnerCalls.approve(id);
  }

  @Post('tool-runner-calls/:id/reject')
  @HttpCode(200)
  rejectRunnerToolCall(@Param('id') id: string) {
    return this.toolRunnerCalls.reject(id);
  }

  @Get()
  findAll() {
    return this.tickets.findAll();
  }
}
