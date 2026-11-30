import { expect, test } from '@playwright/test';

test('Firebase SDK attaches App Check and sends only the approved text when the device model is unavailable', async ({page, context}) => {
  const marker = 'private-original-48329';
  const token = 'attestation-test-token';
  const approved = 'The recruiter asks me to pay the courier.';
  const requests: {body: string; token?: string}[] = [];
  const traffic: string[] = [];
  await context.addInitScript(() => Object.defineProperty(window, 'LanguageModel', {value: undefined, configurable: true}));
  await context.route(/^https:/, async route => {
    const req = route.request();
    const url = new URL(req.url());
    traffic.push(req.url() + (req.postData() ?? ''));
    if (url.hostname === 'content-firebaseappcheck.googleapis.com' && url.pathname.endsWith(':exchangeDebugToken')) {
      return route.fulfill({json:{token,ttl:'3600s'}});
    }
    if (url.hostname === 'firebasevertexai.googleapis.com' && url.pathname.endsWith(':generateContent')) {
      requests.push({body:req.postData() ?? '',token:(await req.allHeaders())['x-firebase-appcheck']});
      const result = {scope:'understood',findings:[{messageId:'m1',action:'ADVANCE_PAYMENT',quote:'pay the courier'}]};
      return route.fulfill({json:{candidates:[{content:{role:'model',parts:[{text:JSON.stringify(result)}]},finishReason:'STOP'}]}});
    }
    return route.abort();
  });
  await page.goto('/');
  await page.locator('[data-message]').fill(marker);
  await page.locator('#check').click();
  await expect(page.getByRole('status')).toContainText('Private analysis is unavailable');
  expect(requests).toHaveLength(0);
  await page.locator('#retelling').fill(approved);
  await page.locator('#retell-consent').check();
  await page.locator('#retell-run').click();
  await expect(page.locator('.source-label')).toContainText('IN_CLOUD');
  await expect(page.locator('.evidence mark')).toHaveText('pay the courier');
  expect(requests).toHaveLength(1);
  expect(requests[0].token).toBe(token);
  expect(requests[0].body).toContain(approved);
  expect(traffic.join('\n')).not.toContain(marker);
});
