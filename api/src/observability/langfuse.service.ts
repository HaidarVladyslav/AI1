import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LANGFUSE_SDK, type LangfuseSdk, realLangfuseSdk } from './langfuse.sdk.js';

export interface GenerationRecord {
  /** The route, e.g. tickets.analyze */
  name: string;
  model: string;
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null };
  startedAt: number;
  endedAt: number;
}

/**
 * Sends one Langfuse "generation" per model call: model, timing, token usage.
 *
 * Langfuse's current SDK sends traces over OpenTelemetry. The old v3 SDK (`langfuse`) stopped
 * working on Langfuse Cloud in November 2026 and failed silently, so this uses the new one.
 *
 * Off unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set, and it never throws into a
 * request. It sends no prompts or ticket text: that is customer data, so it stays out of traces.
 */
@Injectable()
export class LangfuseService implements OnModuleDestroy {
  private readonly logger = new Logger('Langfuse');
  private readonly shutdownTracing: (() => Promise<void>) | null;

  constructor(
    config: ConfigService,
    @Inject(LANGFUSE_SDK) private readonly sdk: LangfuseSdk = realLangfuseSdk,
  ) {
    const publicKey = config.get<string>('LANGFUSE_PUBLIC_KEY');
    const secretKey = config.get<string>('LANGFUSE_SECRET_KEY');
    if (publicKey && secretKey) {
      const tracing = this.sdk.startTracing({
        publicKey,
        secretKey,
        baseUrl: config.get<string>('LANGFUSE_BASE_URL') || undefined,
      });
      this.shutdownTracing = tracing.shutdown;
      this.logger.log('tracing on');
    } else {
      this.shutdownTracing = null;
      this.logger.log(
        'tracing off (set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to turn it on)',
      );
    }
  }

  get enabled(): boolean {
    return this.shutdownTracing !== null;
  }

  recordGeneration(record: GenerationRecord): void {
    if (!this.shutdownTracing) return;
    try {
      const generation = this.sdk.startGeneration(
        record.name,
        {
          model: record.model,
          usageDetails: {
            input: record.usage.input_tokens,
            output: record.usage.output_tokens,
            cache_read_input_tokens: record.usage.cache_read_input_tokens ?? 0,
          },
        },
        { startTime: new Date(record.startedAt) },
      );
      generation.end(new Date(record.endedAt));
    } catch (err) {
      this.logger.warn(`could not record trace ${record.name}: ${String(err)}`);
    }
  }

  /** Sends whatever is still queued when the app shuts down. */
  async onModuleDestroy(): Promise<void> {
    await this.shutdownTracing?.();
  }
}
