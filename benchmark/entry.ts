import { analyzePrivate } from '../src/local-analysis';
import { analyzeApproved, approveSnapshot } from '../src/approved-hybrid';
import type { Message } from '../src/domain';
import { UnsupportedLanguage } from '../src/language';

// The benchmark page loads this entry instead of the editor. Inputs and gold
// labels stay in the driver; only the current conversation crosses into the page.
export async function analyze(messages: Message[], approved: boolean, timeoutMs: number) {
  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const request = approved
      ? analyzeApproved(approveSnapshot(messages, 1), { signal })
      : analyzePrivate(messages, { signal });
    const answer = await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    ]);
    return {
      status: 'ok', source: answer.source, scope: answer.result.scope,
      actions: answer.result.findings.map(f => f.action),
      spans: answer.result.findings.map(f => {
        const message = messages.find(m => m.id === f.messageId)!;
        const start = message.text.indexOf(f.quote);
        return { action: f.action, messageId: f.messageId, start, end: start + f.quote.length };
      }),
      ms: Math.round(performance.now() - started),
    };
  } catch (error) {
    // No exception messages, quotes, conversation text or tokens in output.
    return {
      status: 'error', source: null, scope: null, actions: [],
      errorType: signal.aborted ? 'timeout' : error instanceof UnsupportedLanguage ? 'language_gate' : 'analysis_failed',
      ms: Math.round(performance.now() - started),
    };
  }
}
