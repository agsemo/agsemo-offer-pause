import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from './domain';

const sdk = vi.hoisted(() => ({
  model: vi.fn(), init: vi.fn(), generate: vi.fn(), attest: vi.fn(),
}));
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: sdk.attest,
  ReCaptchaEnterpriseProvider: class {},
}));
vi.mock('firebase/ai', async (importOriginal) => ({
  ...await importOriginal<typeof import('firebase/ai')>(),
  getAI: () => ({}), getGenerativeModel: sdk.model,
}));

const privateMessages: Message[] = [{ id: 'm1', role: 'them', text: 'Private marker 7951' }];
const response = (source: string, text = '{"scope":"understood","findings":[]}') => ({
  response: { inferenceSource: source, text: () => text },
});

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubGlobal('LanguageModel', {});
  for (const key of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_PROJECT_ID', 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY']) {
    vi.stubEnv(key, 'test');
  }
  sdk.model.mockReturnValue({ initializeDeviceModel: sdk.init, generateContent: sdk.generate });
  sdk.init.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('private inference', () => {
  it.each(['unavailable', 'timeout', 'app-check', 'malformed', 'blocked', 'unexpected-source'])('fails closed after %s', async fault => {
    if (fault === 'unavailable' || fault === 'timeout') sdk.init.mockRejectedValue(new Error(fault));
    if (fault === 'app-check') sdk.attest.mockImplementation(() => { throw new Error('test'); });
    if (fault === 'malformed') sdk.generate.mockResolvedValue(response('on_device', 'bad'));
    if (fault === 'blocked') sdk.generate.mockRejectedValue(new Error('test'));
    if (fault === 'unexpected-source') sdk.generate.mockResolvedValue(response('in_cloud'));
    const { analyzePrivate } = await import('./local-analysis');
    await expect(analyzePrivate(privateMessages)).rejects.toThrow();
    for (const [, config] of sdk.model.mock.calls) {
      expect(config.mode).toBe('only_on_device');
      expect(config).not.toHaveProperty('inCloudParams');
    }
    expect(sdk.generate.mock.calls.length).toBeLessThanOrEqual(1);
    if (['timeout', 'unavailable', 'app-check'].includes(fault)) expect(sdk.generate).not.toHaveBeenCalled();
  });
});

describe('approved inference', () => {
  it('uses the exact snapshot once when device preparation rejects', async () => {
    const { approveSnapshot, analyzeApproved } = await import('./approved-hybrid');
    const messages: Message[] = [{ id: 's1', role: 'them', text: 'A new summary.' }];
    const snapshot = approveSnapshot(messages, 1);
    messages[0].text = 'Unapproved revision';
    sdk.init.mockRejectedValue(new Error('unavailable'));
    sdk.generate.mockResolvedValue(response('in_cloud'));
    expect((await analyzeApproved(snapshot)).source).toBe('IN_CLOUD');
    expect(sdk.model.mock.calls[0][1].mode).toBe('prefer_on_device');
    expect(sdk.generate.mock.calls[0][0]).toContain('A new summary.');
    expect(sdk.generate.mock.calls[0][0]).not.toContain('Unapproved revision');
    await expect(analyzeApproved(snapshot)).rejects.toThrow();
    await expect(analyzeApproved({...snapshot})).rejects.toThrow();
    expect(sdk.generate).toHaveBeenCalledTimes(1);
  });

  it('accepts only a known public example', async () => {
    const { analyzeSample } = await import('./approved-hybrid');
    await expect(analyzeSample(privateMessages[0].text)).rejects.toThrow();
    expect(sdk.generate).not.toHaveBeenCalled();
    sdk.generate.mockResolvedValue(response('on_device'));
    expect((await analyzeSample('courier')).source).toBe('ON_DEVICE');
    expect(sdk.generate.mock.calls[0][0]).not.toContain(privateMessages[0].text);
  });
});
