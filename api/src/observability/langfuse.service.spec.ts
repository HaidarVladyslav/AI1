import type { ConfigService } from '@nestjs/config';
import type { LangfuseSdk } from './langfuse.sdk.js';
import { LangfuseService } from './langfuse.service.js';

/**
 * A fake SDK passed straight into the service. No vi.mock: mocking the Langfuse packages depended
 * on the project's folder path (a '+' in it broke the mocks), and the seam makes it unnecessary.
 */
function fakeSdk() {
  const end = vi.fn();
  const shutdown = vi.fn(async () => {});
  const sdk = {
    startTracing: vi.fn(() => ({ shutdown })),
    startGeneration: vi.fn((_name: string, _attributes: unknown, _options: unknown) => ({ end })),
  };
  return { sdk: sdk as LangfuseSdk & typeof sdk, end, shutdown };
}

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
  it('is off and sends nothing without both keys', () => {
    const { sdk } = fakeSdk();
    const service = new LangfuseService(config({ LANGFUSE_PUBLIC_KEY: 'pk' }), sdk);

    service.recordGeneration(record);

    expect(service.enabled).toBe(false);
    expect(sdk.startTracing).not.toHaveBeenCalled();
    expect(sdk.startGeneration).not.toHaveBeenCalled();
  });

  it('starts tracing with the keys and base URL when both keys are set', () => {
    const { sdk } = fakeSdk();
    const service = new LangfuseService(
      config({
        LANGFUSE_PUBLIC_KEY: 'pk',
        LANGFUSE_SECRET_KEY: 'sk',
        LANGFUSE_BASE_URL: 'https://x',
      }),
      sdk,
    );

    expect(service.enabled).toBe(true);
    expect(sdk.startTracing).toHaveBeenCalledOnce();
    expect(sdk.startTracing).toHaveBeenCalledWith({
      publicKey: 'pk',
      secretKey: 'sk',
      baseUrl: 'https://x',
    });
  });

  it('records one generation with the model, timing and token usage', () => {
    const { sdk, end } = fakeSdk();
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
      sdk,
    );

    service.recordGeneration(record);

    expect(sdk.startGeneration).toHaveBeenCalledWith(
      'tickets.analyze',
      {
        model: 'claude-haiku-5-5',
        usageDetails: { input: 500, output: 120, cache_read_input_tokens: 0 },
      },
      { startTime: new Date(1_000) },
    );
    expect(end).toHaveBeenCalledWith(new Date(2_500));
  });

  it('never throws into the request when the SDK fails', () => {
    const { sdk } = fakeSdk();
    sdk.startGeneration.mockImplementationOnce(() => {
      throw new Error('network down');
    });
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
      sdk,
    );

    expect(() => service.recordGeneration(record)).not.toThrow();
  });

  it('shuts the provider down, which sends what is queued, on app shutdown', async () => {
    const { sdk, shutdown } = fakeSdk();
    const service = new LangfuseService(
      config({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }),
      sdk,
    );

    await service.onModuleDestroy();

    expect(shutdown).toHaveBeenCalledOnce();
  });
});
