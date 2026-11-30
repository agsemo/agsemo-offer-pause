import type { Analysis, Message } from './domain';
import { runModel } from './firebase';
import { samples } from './samples';

export type ApprovedSnapshot = Readonly<{
  revision: number;
  messages: readonly Message[];
  preview: string;
  approved: true;
}>;

const unused = new WeakSet<ApprovedSnapshot>();

export function approveSnapshot(messages: Message[], revision: number): ApprovedSnapshot {
  if (!Number.isSafeInteger(revision) || revision < 0 || messages.length === 0) {
    throw new Error('Invalid snapshot.');
  }
  const copy = messages.map(message => Object.freeze({ ...message }));
  const snapshot = Object.freeze({
    revision,
    messages: Object.freeze(copy),
    preview: copy.map(message => `${message.role}: ${message.text}`).join('\n'),
    approved: true as const,
  });
  unused.add(snapshot);
  return snapshot;
}

export async function analyzeSample(id: string): Promise<Analysis> {
  const sample = samples.find(item => item.id === id);
  if (!sample) throw new Error('Unknown example.');
  return runModel(sample.messages, 'approved');
}

export async function analyzeApproved(snapshot: ApprovedSnapshot): Promise<Analysis> {
  if (!unused.delete(snapshot) || !snapshot.approved || snapshot.preview !== snapshot.messages.map(message => `${message.role}: ${message.text}`).join('\n')) {
    throw new Error('Approval no longer matches this text.');
  }
  return runModel([...snapshot.messages], 'approved');
}
