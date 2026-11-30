import { expect, test } from '@playwright/test';

const onDeviceFinding = JSON.stringify({
  result: { scope: 'understood', findings: [{ messageId: 'm1', action: 'ID_IN_CHAT', quote: 'send a photo of your passport' }] },
  source: 'ON_DEVICE',
});

test('private message is not sent to network, URL, storage, or console on local model failure', async ({ page }) => {
  const marker = 'PRIVATE_MARKER_DO_NOT_TRANSMIT_8492';
  const observed: string[] = [];
  page.on('request', request => observed.push(`${request.url()} ${request.postData() ?? ''}`));
  page.on('console', message => observed.push(message.text()));
  page.on('pageerror', error => observed.push(error.message));
  await page.addInitScript(() => {
    const writes: string[] = [];
    (window as Window & { __storageWrites?: string[] }).__storageWrites = writes;
    for (const storage of [window.localStorage, window.sessionStorage]) {
      const setItem = storage.setItem.bind(storage);
      storage.setItem = (key: string, value: string) => { writes.push(`${key}=${value}`); setItem(key, value); };
    }
  });
  await page.route('**/src/local-analysis.ts*', route => route.continue());
  await page.goto('/');
  await page.locator('[data-message]').fill(`Please review ${marker}`);
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('Private analysis is unavailable');
  await expect.poll(() => page.evaluate(() => (window as Window & { __storageWrites?: string[] }).__storageWrites ?? [])).toEqual([]);
  expect(observed.join('\n')).not.toContain(marker);
  expect(page.url()).not.toContain(marker);
  await page.locator('#clear').click();
  expect(await page.locator('[data-message]').inputValue()).toBe('');
});

test('typing preserves focus and edit removes old result', async ({ page }) => {
  await page.route('**/src/local-analysis.ts*', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: `export async function analyzePrivate(messages) { await new Promise(resolve => setTimeout(resolve, 600)); const answer = ${onDeviceFinding}; answer.result.findings[0].messageId = messages[0].id; return answer; }`,
  }));
  await page.goto('/');
  const editor = page.locator('[data-message]');
  await editor.fill('Please send a photo of your passport by replying to this email.');
  await expect(editor).toBeFocused();
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('Preparing analysis');
  await expect(page.getByText('ID_IN_CHAT')).toHaveCount(0);
  await expect(page.locator('.result-card')).toBeVisible();
  await editor.fill('A new neutral message.');
  await expect(page.locator('.result-card')).toHaveCount(0);
});

test('clear during delayed analysis discards late result', async ({ page }) => {
  await page.route('**/src/local-analysis.ts*', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: `export async function analyzePrivate(messages) { await new Promise(resolve => setTimeout(resolve, 900)); const answer = ${onDeviceFinding}; answer.result.findings[0].messageId = messages[0].id; return answer; }`,
  }));
  await page.goto('/');
  await page.locator('[data-message]').fill('Please send a photo of your passport by replying to this email.');
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('Preparing analysis');
  await page.locator('#clear').click();
  await expect(page.getByRole('status')).toBeEmpty();
  await page.waitForTimeout(1000);
  await expect(page.locator('.result-card')).toHaveCount(0);
  expect(await page.locator('[data-message]').inputValue()).toBe('');
});

test('retelling requires exact-text preview consent and edit clears consent', async ({ page }) => {
  const marker = 'RETELLING_MARKER_PRIVATE_9531';
  const requests: string[] = [];
  page.on('request', request => requests.push(`${request.url()} ${request.postData() ?? ''}`));
  await page.goto('/');
  await page.locator('#retelling').fill(`They asked me to pay ${marker}`);
  await expect(page.locator('#retell-run')).toBeDisabled();
  await expect(page.locator('.retell-panel .preview')).toContainText(marker);
  await page.locator('#retell-consent').check();
  await expect(page.locator('#retell-run')).toBeEnabled();
  await page.locator('#retelling').fill('Edited after approval');
  await expect(page.locator('#retell-run')).toBeDisabled();
  expect(requests.join('\n')).not.toContain(marker);
});
