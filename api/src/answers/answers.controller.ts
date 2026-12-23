import { Body, Controller, Header, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AnswersService } from './answers.service.js';
import { AnswerBody } from './answers.schemas.js';

@Controller('answers')
export class AnswersController {
  constructor(private readonly answers: AnswersService) {}

  /**
   * Streams NDJSON: one AnswerEvent per line, same contract as POST /api/tickets/analyze.
   * A client that disconnects aborts the upstream LLM call.
   */
  @Post()
  @HttpCode(200)
  @Header('Content-Type', 'application/x-ndjson')
  @Header('Cache-Control', 'no-cache')
  ask(@Body({ schema: AnswerBody }) body: AnswerBody, @Res({ passthrough: true }) res?: Response) {
    const abort = new AbortController();
    res?.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    const events = this.answers.ask(body.question, abort.signal);
    return new ReadableStream<string>({
      async pull(controller) {
        try {
          const { done, value } = await events.next();
          if (done) controller.close();
          else controller.enqueue(JSON.stringify(value) + '\n');
        } catch {
          if (abort.signal.aborted) return;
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
}
