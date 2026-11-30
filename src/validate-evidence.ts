import { z } from 'zod';
import { actions, type Message, type ModelResult } from './domain';

const schema = z.strictObject({
  scope: z.enum(['understood', 'unclear', 'unsupported_language']),
  findings: z.array(z.strictObject({ action: z.enum(actions), messageId: z.string(), quote: z.string().min(1) })).max(3),
});

export function validateEvidence(raw: unknown, messages: Message[]): ModelResult {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error('Invalid response format.');
  const result = parsed.data;
  const seen = new Set<string>();
  for (const finding of result.findings) {
    const source = messages.find(message => message.id === finding.messageId);
    if (!source || source.role !== 'them' || !finding.quote.trim() ||
        !source.text.includes(finding.quote) || source.text.indexOf(finding.quote) !== source.text.lastIndexOf(finding.quote) ||
        seen.has(finding.action) || result.scope === 'unsupported_language') {
      throw new Error('Evidence could not be verified.');
    }
    seen.add(finding.action);
  }
  result.findings.sort((a, b) => actions.indexOf(a.action) - actions.indexOf(b.action));
  return result;
}
