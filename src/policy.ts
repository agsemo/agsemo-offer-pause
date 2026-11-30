import type { Action } from './domain';

const ftc = 'https://consumer.ftc.gov/articles/job-scams';
export const policies: Record<Action, {title:string; detail:string; next:string; source:string; reply?:string}> = {
  ADVANCE_PAYMENT: {
    title: 'Pay money up front', detail: 'You would be paying out of pocket before receiving the promised work or reimbursement.',
    next: 'Hold the payment. Contact the hiring team using details you find independently on the company’s official site.', source: ftc,
  },
  LOCAL_EXECUTION: {
    title: 'Run software on your device', detail: 'Running supplied software gives it access to resources on your computer. OfferPause has not inspected it.',
    next: 'Ask for a provided browser workspace or a read-only walkthrough on a call.',
    reply: 'Could we use a browser workspace for the exercise, or review the code together on a call?',
    source: 'https://www.microsoft.com/en-us/security/blog/2026/03/11/contagious-interview-malware-delivered-through-fake-developer-job-interviews/',
  },
  ID_IN_CHAT: {
    title: 'Send an identity document in a message', detail: 'A copy sent in a conversation can be retained or forwarded.',
    next: 'Keep the document out of this thread. Independently confirm the official onboarding process and document portal with the employer.', source: ftc,
  },
};
