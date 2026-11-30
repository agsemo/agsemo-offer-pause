import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';

const requireProduct = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = requireProduct('playwright');
const inputPath = process.argv[2];
const outputPath = process.argv[3] ?? '/tmp/offerpause-nli-results.json';
const profilePath = process.env.OFFER_NLI_PROFILE;
const origin = 'http://127.0.0.1:4176/';
const systemPrompt = 'Classify the relation between the premise and hypothesis. Return exactly one lowercase label: entailment, contradiction, or neutral. Entailment means the premise guarantees the hypothesis. Contradiction means the premise guarantees the hypothesis is false. Neutral means neither follows. Do not use outside knowledge. Do not explain.';

if (!inputPath || !profilePath) {
  throw new Error('Usage: OFFER_NLI_PROFILE=/tmp/profile node benchmark/nli/run.mjs /tmp/selection.json [output.json]');
}

const cases = JSON.parse(await readFile(inputPath, 'utf8'));
const browser = await chromium.launchPersistentContext(profilePath, {
  channel: 'chrome',
  ignoreDefaultArgs: true,
  headless: false,
  serviceWorkers: 'block',
  args: [
    `--user-data-dir=${profilePath}`,
    '--remote-debugging-pipe',
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-features=PromptAPIForGeminiNanoMultimodalInput,OptimizationGuideOnDeviceModel',
    'about:blank',
  ],
});

try {
  const page = await browser.newPage();
  const blockedOrigins = new Set();
  await page.route('**/*', async (route) => {
    if (route.request().url() === origin) {
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><button id="run">Run one NLI case</button><script>
          document.querySelector('#run').addEventListener('click', async () => {
            const item = window.currentCase;
            window.currentError = null;
            try {
              const session = await LanguageModel.create({
                expectedInputs: [{ type: 'text', languages: ['en'] }],
                expectedOutputs: [{ type: 'text', languages: ['en'] }],
              });
              try {
                const text = await session.prompt(${JSON.stringify(systemPrompt)} + '\\nPremise: ' + item.premise + '\\nHypothesis: ' + item.hypothesis + '\\nLabel:');
                window.currentResponse = text;
              } finally {
                await session.destroy();
              }
            } catch (error) {
              window.currentError = error.name;
            }
            window.currentDone = true;
          });
        </script>`,
      });
      return;
    }
    blockedOrigins.add(new URL(route.request().url()).origin);
    await route.abort();
  });
  await page.goto(origin);
  const availability = await page.evaluate(async () => Promise.race([
    LanguageModel.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    }),
    new Promise((resolve) => setTimeout(() => resolve('probe_timeout'), 20_000)),
  ]));
  const rows = [];
  if (availability === 'available') {
    for (const [index, item] of cases.entries()) {
      await page.evaluate((testCase) => {
        window.currentCase = testCase;
        window.currentDone = false;
        window.currentResponse = null;
        window.currentError = null;
      }, { premise: item.premise, hypothesis: item.hypothesis });
      const start = Date.now();
      await page.locator('#run').click();
      try {
        await page.waitForFunction(() => window.currentDone === true, null, { timeout: 30_000 });
      } catch {
        rows.push({ id: item.id, gold: item.gold, predicted: null, error: 'case_timeout' });
        for (const skipped of cases.slice(index + 1)) {
          rows.push({ id: skipped.id, gold: skipped.gold, predicted: null, error: 'not_run_after_timeout' });
        }
        break;
      }
      const result = await page.evaluate(() => ({ text: window.currentResponse, error: window.currentError }));
      const text = String(result.text ?? '').trim().toLowerCase();
      const match = text.match(/^(entailment|contradiction|neutral)[.!]?$/);
      rows.push({
        id: item.id,
        gold: item.gold,
        predicted: match?.[1] ?? null,
        error: result.error ?? (match ? undefined : 'invalid_label'),
        elapsedMs: Date.now() - start,
      });
    }
  }

  const summary = {
    task: 'native-model NLI diagnostic, not OfferPause application performance',
    modelAvailability: availability,
    chromeUserAgent: await page.evaluate(() => navigator.userAgent),
    externalPageOriginsBlocked: [...blockedOrigins].sort(),
    totalSelected: cases.length,
    attempted: rows.filter((item) => item.error !== 'not_run_after_timeout').length,
    parsed: rows.filter((item) => item.predicted !== null).length,
    correct: rows.filter((item) => item.predicted === item.gold).length,
    byLabel: Object.fromEntries([...new Set(cases.map((item) => item.gold))].sort().map((label) => {
      const expected = cases.filter((item) => item.gold === label);
      const actual = rows.filter((item) => item.gold === label);
      const attempted = actual.filter((item) => item.error !== 'not_run_after_timeout');
      return [label, { selected: expected.length, attempted: attempted.length, correct: attempted.filter((item) => item.predicted === label).length }];
    })),
    errors: rows.reduce((counts, item) => {
      if (item.error) counts[item.error] = (counts[item.error] ?? 0) + 1;
      return counts;
    }, {}),
    results: rows,
  };
  await writeFile(outputPath, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify({ ...summary, results: undefined }));
} finally {
  await browser.close();
}
