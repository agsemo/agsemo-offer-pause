// Supplementary exact-anchor containment on the original synthetic cases.
// JavaScript string offsets agree with the product (UTF-16 code units).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const [file] = process.argv.slice(2);
if (!file) throw new Error('Usage: node benchmark/evidence.mjs PRIVATE_CHECKLIST_RUN.jsonl');
const bytes = await readFile(new URL('./fixtures/checklist.json', import.meta.url));
const cases = JSON.parse(bytes);
const gold = JSON.parse(await readFile(new URL('./fixtures/checklist-label-review.json', import.meta.url)));
const predictions = (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
const digest = createHash('sha256').update(bytes).digest('hex');
const caseIds = cases.map(c => c.id).sort();
assert.deepEqual(gold.map(c => c.id).sort(), caseIds);
assert.deepEqual(predictions.map(c => c.id).sort(), caseIds);
let positives = 0, correctActionAndMessage = 0, containingAnchor = 0;
for (const c of cases) {
  const label = gold.find(g => g.id === c.id);
  const pred = predictions.find(p => p.id === c.id);
  assert.deepEqual(label.actions, c.expectedActions);
  assert.equal(pred.fixtureSha256, digest);
  assert.equal(pred.route, 'private');
  if (pred.status === 'ok') { assert.equal(pred.source, 'ON_DEVICE'); assert.ok(Array.isArray(pred.spans)); }
  if (!label.actions.length) continue;
  positives++;
  const message = c.messages.find(m => m.id === label.messageId);
  assert.ok(label.anchor && message.text.includes(label.anchor));
  const span = pred.spans?.find(s => s.action === label.actions[0] && s.messageId === label.messageId);
  if (!span) continue;
  correctActionAndMessage++;
  assert.ok(Number.isInteger(span.start) && span.start >= 0 && span.end > span.start && span.end <= message.text.length);
  if (message.text.slice(span.start, span.end).includes(label.anchor)) containingAnchor++;
}
console.log(JSON.stringify({ cases: cases.length, positives, correctActionAndMessage, containingAnchor }, null, 2));
