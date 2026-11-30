import { expect, test } from '@playwright/test';

test.beforeEach(async ({context}) => {
  await context.route(/^https:/, route => route.abort());
});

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
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      writes.push(key + '=' + value);
      return setItem.call(this, key, value);
    };

  });
  await page.goto('/');
  await page.locator('[data-message]').fill(`Please review ${marker}`);
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('Private analysis is unavailable');
  const persisted = await page.evaluate(() => [
    ...(window as Window & { __storageWrites?: string[] }).__storageWrites ?? [],
    ...Object.entries(localStorage).flat(),
    ...Object.entries(sessionStorage).flat(),
  ]);
  expect(persisted.join(' ')).not.toContain(marker);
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
  await expect(page.locator('.evidence mark')).toHaveText('send a photo of your passport');
  await expect(page.locator('.evidence')).toHaveText('Please send a photo of your passport by replying to this email.');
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

test('approved submission excludes original messages and consumes permission', async ({page}) => {
  const submitted: string[] = [];
  await page.route('**/src/firebase.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function runModel(messages,mode) {
      await fetch('/observed-approved', {method:'POST',body:JSON.stringify({messages,mode})});
      return {source:'IN_CLOUD',result:{scope:'understood',findings:[]}};
    }`,
  }));
  await page.route('**/observed-approved', route => {
    submitted.push(route.request().postData() ?? '');
    return route.fulfill({status:200,body:''});
  });
  await page.goto('/');
  await page.locator('[data-message]').fill('Private original marker');
  const summary = 'Only this retelling can be processed.';
  await page.locator('#retelling').fill(summary);
  await page.locator('#retell-consent').check();
  await page.locator('#retell-run').click();
  await expect(page.locator('.source-label')).toContainText('IN_CLOUD');
  expect(submitted).toHaveLength(1);
  expect(JSON.parse(submitted[0])).toEqual({mode:'approved',messages:[{id:'m1',role:'them',text:summary}]});
  await expect(page.locator('#retell-run')).toBeDisabled();
  await expect(page.locator('[data-message]')).toHaveValue('Private original marker');
});

test('editing a role or excess text invalidates the displayed analysis without truncation', async ({page}) => {
  await page.goto('/');
  const input = page.locator('[data-message]');
  await input.fill('a'.repeat(4001));
  await expect(input).toHaveValue('a'.repeat(4001));
  await expect(page.locator('#check')).toBeDisabled();
  await input.fill('A short note.');
  await page.locator('#add').click();
  await expect(page.locator('[data-message]').nth(1)).toBeFocused();
  await page.locator('[data-role]').first().selectOption('me');
  await expect(page.locator('[data-role]').first()).toHaveValue('me');
});

test('four-message editor, grounded guidance, clipboard and local dismissal work together', async ({page,context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/src/local-analysis.ts*', route => route.fulfill({
    contentType:'text/javascript',
    body:`export async function analyzePrivate(messages) {
      return {source:'ON_DEVICE',result:{scope:'understood',findings:[{
        action:'LOCAL_EXECUTION',messageId:messages[0].id,quote:'run the project'
      }]}};
    }`,
  }));
  await page.goto('/');
  const message = 'They wrote <b>run the project</b> before our call.';
  await page.locator('[data-message]').fill(message);
  for (let i=0;i<3;i++) await page.locator('#add').click();
  await expect(page.locator('#add')).toBeDisabled();
  await expect(page.locator('[data-message]')).toHaveCount(4);
  await page.locator('[data-remove]').last().click();
  await expect(page.locator('[data-message]')).toHaveCount(3);
  await page.locator('#check').click();
  await expect(page.locator('.evidence')).toHaveText(message);
  await expect(page.locator('.evidence b')).toHaveCount(0);
  await expect(page.locator('.result-card')).toBeFocused();
  await page.getByRole('button',{name:'Copy reply'}).click();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('browser workspace');
  await page.getByRole('button',{name:'Not read correctly'}).click();
  await expect(page.locator('.result-card')).toHaveCount(0);
  await expect(page.locator('[data-message]').first()).toHaveValue(message);
});

test('mixed-language requests are declined before inference', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-message]').fill('To prepare for the interview, instale el programa en su ordenador personal.');
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('supports English');
  await expect(page.locator('.result-card')).toHaveCount(0);
});

test('empty result gives three concrete self-check questions without a safety promise', async ({page}) => {
  await page.route('**/src/local-analysis.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function analyzePrivate() { return {source:'ON_DEVICE',result:{scope:'understood',findings:[]}}; }`,
  }));
  await page.goto('/');
  await page.locator('[data-message]').fill('Thanks for the details.');
  await page.locator('#check').click();
  const result = page.locator('.result-card');
  await expect(result).toContainText('Are they asking you to pay from your own money?');
  await expect(result).toContainText('Do they want you to run software on your own device?');
  await expect(result).toContainText('Are they asking you to send an ID in a chat?');
  await expect(result).toContainText('The employer has not been verified.');
  await expect(result).not.toContainText('safe');
});

test('editor and private check fit above the fold on laptop and phone', async ({page}, testInfo) => {
  for (const viewport of [{width: 1366, height: 800}, {width: 390, height: 844}]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const textarea = await page.locator('[data-message]').boundingBox();
    const check = await page.locator('#check').boundingBox();
    expect(textarea).not.toBeNull();
    expect(check).not.toBeNull();
    expect(textarea!.y + textarea!.height).toBeLessThanOrEqual(viewport.height);
    expect(check!.y + check!.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({path: testInfo.outputPath(`offerpause-after-${viewport.width === 390 ? 'mobile' : 'desktop'}.png`)});
  }
});

test('clear appears after text is entered and resets every editor input and consent', async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#clear')).toBeHidden();
  await page.locator('[data-message]').fill('A private message');
  await expect(page.locator('#clear')).toBeVisible();
  await page.locator('#retelling').fill('An approved retelling draft');
  await page.locator('#retell-consent').check();
  await page.locator('#sample-select').selectOption({index: 1});
  await page.locator('#sample-consent').check();
  await page.locator('#clear').click();
  await expect(page.locator('[data-message]')).toHaveValue('');
  await expect(page.locator('#retelling')).toHaveValue('');
  await expect(page.locator('#retell-consent')).toHaveCount(0);
  await expect(page.locator('#sample-select')).toHaveValue('');
  await expect(page.locator('#sample-consent')).toHaveCount(0);
  await expect(page.locator('#clear')).toBeHidden();
});

test('clear appears for new empty cards and role changes without disturbing typing focus', async ({page}) => {
  await page.goto('/');
  const editor = page.locator('[data-message]').first();
  await editor.fill('First character reveals Clear');
  await expect(page.locator('#clear')).toBeVisible();
  await expect(editor).toBeFocused();
  await page.locator('#clear').click();
  await page.locator('#add').click();
  await expect(page.locator('#clear')).toBeVisible();
  await page.locator('#clear').click();
  await page.locator('[data-role]').first().selectOption('me');
  await expect(page.locator('#clear')).toBeVisible();
  await page.locator('#clear').click();
  await expect(page.locator('[data-role]').first()).toHaveValue('them');
  await expect(page.locator('#clear')).toHaveCount(1);
  await expect(page.locator('#clear')).toBeHidden();
});
