import { LangfuseSpanProcessor } from '@langfuse/otel';
import { startObservation } from '@langfuse/tracing';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';

/**
 * The only place that touches the Langfuse and OpenTelemetry SDKs. LangfuseService receives this
 * object, so its tests pass a fake instead of mocking packages.
 */
export interface LangfuseSdk {
  /** Creates and registers the tracer provider. Returns a shutdown function that flushes it. */
  startTracing(options: { publicKey: string; secretKey: string; baseUrl?: string }): {
    shutdown: () => Promise<void>;
  };
  /** Starts one generation (one model call). Only the fields this app sends are typed here. */
  startGeneration(
    name: string,
    attributes: { model: string; usageDetails: Record<string, number> },
    options: { startTime: Date },
  ): { end: (endTime: Date) => void };
}

export const LANGFUSE_SDK = Symbol('LANGFUSE_SDK');

export const realLangfuseSdk: LangfuseSdk = {
  startTracing({ publicKey, secretKey, baseUrl }) {
    const processor = new LangfuseSpanProcessor({ publicKey, secretKey, baseUrl });
    const provider = new NodeTracerProvider({ spanProcessors: [processor] });
    // startObservation() reports to the globally registered provider, so register it once.
    provider.register();
    return { shutdown: () => provider.shutdown() };
  },
  startGeneration: (name, attributes, options) =>
    startObservation(name, attributes, { asType: 'generation', ...options }),
};
