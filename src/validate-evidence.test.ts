import { describe, expect, it } from 'vitest';
import type { Message } from './domain';
import { validateEvidence } from './validate-evidence';
import { policies } from './policy';

const messages: Message[] = [
  { id: 'm1', role: 'them', text: 'Please run the starter project on your own laptop. Please confirm.' },
  { id: 'm2', role: 'me', text: 'Could you send a photo of your passport?' },
];
const result = (finding: object = { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'run the starter project' }) => ({ scope: 'understood', findings: [finding] });

describe('validateEvidence', () => {
  it('accepts a grounded finding and sorts multiple findings by action', () => {
    const validated = validateEvidence({ scope: 'understood', findings: [
      { messageId: 'm1', action: 'ID_IN_CHAT', quote: 'run the starter project' },
      { messageId: 'm1', action: 'ADVANCE_PAYMENT', quote: 'run the starter project' },
    ] }, messages);
    expect(validated.findings.map(item => item.action)).toEqual(['ADVANCE_PAYMENT', 'ID_IN_CHAT']);
  });

  it.each([
    null,
    { scope: 'safe', findings: [] },
    { scope: 'understood', findings: [], extra: true },
    { scope: 'understood', findings: [{ messageId: 'm1', action: 'OTHER', quote: 'x' }] },
    { scope: 'understood', findings: [{ messageId: 'm1', action: 'LOCAL_EXECUTION', quote: '' }] },
    { scope: 'understood', findings: Array(4).fill({ messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'run' }) },
  ])('rejects invalid schema or bounds: %j', raw => {
    expect(() => validateEvidence(raw, messages)).toThrow();
  });

  it('rejects missing, candidate-authored, fabricated, and ambiguous quotes', () => {
    for (const finding of [
      { messageId: 'missing', action: 'LOCAL_EXECUTION', quote: 'run' },
      { messageId: 'm2', action: 'LOCAL_EXECUTION', quote: 'send a photo' },
      { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'run unknown code' },
      { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'Please' },
    ]) expect(() => validateEvidence(result(finding), messages)).toThrow();
  });

  it('rejects duplicate action findings and findings in unsupported language scope', () => {
    expect(() => validateEvidence({ scope: 'understood', findings: [
      { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'run the starter project' },
      { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'on your own laptop' },
    ] }, messages)).toThrow();
    expect(() => validateEvidence({ scope: 'unsupported_language', findings: [
      { messageId: 'm1', action: 'LOCAL_EXECUTION', quote: 'run the starter project' },
    ] }, messages)).toThrow();
  });

  it('accepts unclear scope without findings', () => {
    expect(validateEvidence({ scope: 'unclear', findings: [] }, messages)).toEqual({ scope: 'unclear', findings: [] });
  });
});

describe('policy cards', () => {
  it('provides fixed, actionable next steps for every action', () => {
    for (const action of ['ADVANCE_PAYMENT', 'LOCAL_EXECUTION', 'ID_IN_CHAT'] as const) {
      expect(policies[action].title).toBeTruthy();
      expect(policies[action].detail).toBeTruthy();
      expect(policies[action].next).toBeTruthy();
      expect(policies[action].source).toMatch(/^https:\/\//);
    }
    expect(policies.LOCAL_EXECUTION.reply).toContain('browser workspace');
    expect(policies.ADVANCE_PAYMENT.reply).toBeUndefined();
  });
});
