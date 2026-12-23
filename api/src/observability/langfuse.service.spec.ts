import type { ConfigService } from '@nestjs/config';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { startObservation } from '@langfuse/tracing';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { LangfuseService } from './langfuse.service.js';

const mocks = vi.hoisted(() => ({
  end: vi.fn(),
  register: vi.fn(),
  shutdown: vi.fn(async () => {}),
}));

vi.mock('@langfuse/tracing', () => ({
  startObservation: vi.fn(() => ({ end: mocks.end })),
}));

vi.mock('@langfuse/otel', () => ({
  LangfuseSpanProcessor: vi.fn(function FakeProcessor() {
    return {};
  }),
}));

vi.mock('@opentelemetry/sdk-trace-node', () => ({
  NodeTracerProvider: vi.fn(function FakeProvider() {
    return { register: mocks.register, shutdown: mocks.shutdown };
  }),
}));

function config(values: Record<string, string>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

const record = {
  name: 'tickets.analyze',
  model: 'claude-haiku-5-5',
  usage: { input_tokens: 500, output_tokens: 120, cache_read_input_tokens: 0 },
  startedAt: 1_000,
  endedAt: 2_500,
};

describe('LangfuseService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is off and sends nothing without both keys', () => {
    const service = new LangfuseService(config({ LANGFUSE_PUBLIC_KEY: 'pk' }));

    service.recordGeneration(record);

    expect(service.enabled).toBe(false);
    expect(NodeTracerProvider).not.toHaveBeenCalled();
    expect(startObservation).not.toHaveBeenCalled();
  });

  it('registers the tracer provider with the Langfuse processor when keys are set', () => {
    const service = new LangfuseService(
      config({
        LANGFUSE_PUBLIC_KEY: 'pk',
        LANGFUSE_SECRET_KEY: 'sk',
        LANGFUSE_BASE_URL: 'https://x',
      }),
    );

    expect(service.enabled).toBe(true);
    expect(LangfuseSpanProcessor).toHaveBeenCalledWith({
      publicKey: 'pk',
      secretKey: 'sk',
      baseUrl: 'https://x',
    });
    expect(mocks.register).toHaveBeenCalledOnce();
  });

  it('records one generation with the model, timing and token usage', () => {
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
    );

    service.recordGeneration(record);

    expect(startObservation).toHaveBeenCalledWith(
      'tickets.analyze',
      {
        model: 'claude-haiku-5-5',
        usageDetails: { input: 500, output: 120, cache_read_input_tokens: 0 },
      },
      { asType: 'generation', startTime: new Date(1_000) },
    );
    expect(mocks.end).toHaveBeenCalledWith(new Date(2_500));
  });

  it('never throws into the request when the SDK fails', () => {
    vi.mocked(startObservation).mockImplementationOnce(() => {
      throw new Error('network down');
    });
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
    );

    expect(() => service.recordGeneration(record)).not.toThrow();
  });

  it('shuts the provider down, which sends what is queued, on app shutdown', async () => {
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
    );

    await service.onModuleDestroy();

    expect(mocks.shutdown).toHaveBeenCalledOnce();
  });
});
