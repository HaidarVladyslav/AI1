import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { AnalyzeTicketBody, SaveTicketBody } from './ticket.schemas.js';
import { TicketsRepository } from './tickets.repository.js';

@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly analyzer: TicketAnalyzerService,
    private readonly tickets: TicketsRepository,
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
  analyze(@Body({ schema: AnalyzeTicketBody }) body: AnalyzeTicketBody) {
    const abort = new AbortController();
    const events = this.analyzer.analyze(body.text, abort.signal);
    return new ReadableStream<string>({
      async pull(controller) {
        try {
          const { done, value } = await events.next();
          if (done) controller.close();
          else controller.enqueue(JSON.stringify(value) + '\n');
        } catch {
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

  @Get()
  findAll() {
    return this.tickets.findAll();
  }
}
