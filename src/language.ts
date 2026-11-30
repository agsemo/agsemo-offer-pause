import eld from 'eld/extrasmall';
import type { Message } from './domain';

export class UnsupportedLanguage extends Error {}

export function checkEnglish(messages: Message[]) {
  for (const {text} of messages) {
    for (const clause of text.split(/[.,;!?\n]+/u)) {
      // Short names, identifiers and technical terms are poor language evidence.
      if ((clause.match(/\p{L}+/gu)?.length ?? 0) < 3) continue;
      const match = eld.detect(clause);
      if (match.language && match.language !== 'en' && match.isReliable()) {
        throw new UnsupportedLanguage('This check supports English text. Please use an English excerpt.');
      }
    }
  }
}
