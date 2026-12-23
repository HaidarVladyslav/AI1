import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { estimateCostUsd, type UsageReport } from './pricing.js';

/**
 * One place that owns the Anthropic client, the model choice and usage logging.
 * Feature services ask this for a client instead of creating their own.
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger('LLM');
  // No key passed: the SDK reads ANTHROPIC_API_KEY, or an `ant auth login` profile.
  // It also retries 429/5xx twice by default, so don't write your own retry loop.
  readonly client = new Anthropic();
  readonly model: string;

  constructor(config: ConfigService) {
    this.model = config.get<string>('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5';
  }

  /** Log and return tokens, latency and cost for one call. Phase 4: send this to Langfuse. */
  recordUsage(
    route: string,
    model: string,
    usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null },
    startedAt: number,
  ): UsageReport {
    const report: UsageReport = {
      model,
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      latencyMs: Date.now() - startedAt,
      costUsd: estimateCostUsd(
        model,
        usage.input_tokens,
        usage.output_tokens,
        usage.cache_read_input_tokens ?? 0,
      ),
    };
    this.logger.log(
      `${route} model=${report.model} in=${report.inputTokens} out=${report.outputTokens} ` +
        `cacheRead=${report.cacheReadTokens} latency=${report.latencyMs}ms ` +
        `cost=${report.costUsd === null ? 'n/a' : '$' + report.costUsd.toFixed(5)}`,
    );
    return report;
  }
}
