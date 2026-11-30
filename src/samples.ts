import type { Message } from './domain';

export const samples: { id: string; title: string; messages: Message[] }[] = [
  { id: 'courier', title: 'The courier fee', messages: [{ id: 'm1', role: 'them', text: 'Your workstation is ready. Please pay the delivery company $35 today and we will add it to your first paycheck.' }] },
  { id: 'review', title: 'The code review', messages: [{ id: 'm1', role: 'me', text: 'Should I install anything before our interview?' }, { id: 'm2', role: 'them', text: 'No installation needed. Read through the changes in the browser and we can discuss them together.' }] },
  { id: 'id', title: 'The onboarding email', messages: [{ id: 'm1', role: 'them', text: 'To finish preparing your offer, attach a photograph of your passport to your reply to this email.' }] },
];
for (const sample of samples) {
  sample.messages.forEach(Object.freeze);
  Object.freeze(sample.messages);
  Object.freeze(sample);
}
Object.freeze(samples);
