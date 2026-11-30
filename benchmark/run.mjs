// Run from the repository root with Node 24. See benchmark/README.md.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { open, readFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { platform, arch } from 'node:os';
import { chromium } from '@playwright/test';
import { build, loadEnv } from 'vite';

const [route, fixturePath, outputPath] = process.argv.slice(2);
if (!['private', 'approved'].includes(route) || !fixturePath || !outputPath)
  throw new Error('Usage: node benchmark/run.mjs private|approved FIXTURE.json NEW_OUTPUT.jsonl');
const appSha = '477c9ade135b7779020ab2a9c25a1d922da1b7d4';
execFileSync('git', ['diff', '--quiet', appSha, '--', 'src', 'package.json', 'package-lock.json', 'vite.config.ts']);

const bytes = await readFile(fixturePath);
const fixtureSha256 = createHash('sha256').update(bytes).digest('hex');
const approved = route === 'approved';
if (approved) {
  // The committed synthetic fixture is the only input approved for network inference.
  const allowed = await readFile(new URL('./fixtures/checklist.json', import.meta.url));
  const frozenHash = '0a237ec3cf6afa0a800c58a3e4ea6ef08bd1c1b7087c941c295f3132938eba5f';
  if (!bytes.equals(allowed) || fixtureSha256 !== frozenHash)
    throw new Error('Approved inference accepts only the frozen original CheckList fixture.');
}
const cases = JSON.parse(bytes);
if (!Array.isArray(cases) || !cases.length || new Set(cases.map(c => c.id)).size !== cases.length)
  throw new Error('Expected a nonempty array with unique case IDs.');
for (const c of cases) {
  if (typeof c.id !== 'string' || !c.id || !Array.isArray(c.messages) || !c.messages.length ||
      c.messages.some(m => typeof m.text !== 'string' || !['me', 'them'].includes(m.role) || !m.id))
    throw new Error('Invalid case or message.');
}

const env = { ...loadEnv('production', process.cwd(), 'VITE_'), ...process.env };
for (const name of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY']) {
  if (!env[name]) throw new Error('Missing Firebase web configuration: ' + name);
}
if (approved && (env.VITE_FIREBASE_PROJECT_ID === 'offerpause' ||
    process.env.OFFER_BENCH_PROJECT !== env.VITE_FIREBASE_PROJECT_ID ||
    !/^[a-z][a-z0-9-]+$/.test(env.VITE_FIREBASE_PROJECT_ID)))
  throw new Error('Use a dedicated Firebase project and set OFFER_BENCH_PROJECT to its exact ID.');
if (approved && cases.length > 24) throw new Error('The approved fixture exceeds the 24-call budget.');
const origin = approved ? 'https://' + env.VITE_FIREBASE_PROJECT_ID + '.web.app' : 'http://127.0.0.1:4174';
const profile = process.env.OFFER_TEST_PROFILE;
if (!approved && !profile) throw new Error('Set OFFER_TEST_PROFILE to a dedicated Chrome profile with installed model weights.');
const built = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, target: 'esnext', lib: { entry: resolve('benchmark/entry.ts'), name: 'offerBench', formats: ['iife'] } },
});
const bundle = built[0].output.find(chunk => chunk.type === 'chunk').code;
const entry = origin + '/__offerpause_benchmark__/';
const output = await open(outputPath, 'wx', 0o600);
let context;
try {
  const profileDir = approved ? '' : await realpath(profile);
  context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome', headless: false, serviceWorkers: 'block',
    ...(approved ? {} : { ignoreDefaultArgs: true,
      args: ['--user-data-dir=' + profileDir, '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
        '--enable-features=PromptAPIForGeminiNanoMultimodalInput,OptimizationGuideOnDeviceModel', 'about:blank'] }),
  });
  await context.route('**/*', req => {
    const url = req.request().url();
    if (url === entry) return req.fulfill({ contentType: 'text/html; charset=utf-8', body: '<button>Run</button><script src="bench.js"></script>' });
    if (url === entry + 'bench.js') return req.fulfill({ contentType: 'application/javascript; charset=utf-8', body: bundle });
    return approved ? req.continue() : req.abort();
  });
  const page = await context.newPage();
  if (approved) await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await page.goto(entry);
  const metadata = {
    appSha, harnessCommit: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(),
    harnessFiles: {}, fixtureSha256, origin, route, caseCount: cases.length, startedUtc: new Date().toISOString(),
    chrome: context.browser()?.version(), os: platform(), arch: arch(),
    model: approved ? env.VITE_CLOUD_MODEL || 'gemini-3.5-flash-lite' : 'verify from Chrome model manifest',
  };
  for (const file of ['benchmark/run.mjs','benchmark/entry.ts','src/firebase.ts','package-lock.json']) {
    metadata.harnessFiles[file] = createHash('sha256').update(await readFile(file)).digest('hex');
  }
  const manifest = await open(outputPath + '.meta.json', 'wx', 0o600);
  try { await manifest.writeFile(JSON.stringify(metadata, null, 2) + '\n'); }
  finally { await manifest.close(); }
  if (!approved) {
    const availability = await page.evaluate(() => globalThis.LanguageModel?.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }],
    }));
    if (availability !== 'available') throw new Error('Prepare the local model first; availability: ' + availability);
  }
  const exported = await page.evaluate(() => typeof window.offerBench?.analyze);
  if (exported !== 'function') throw new Error('Benchmark entry did not initialize.');
  await page.evaluate(() => {
    document.querySelector('button').onclick = () => {
      window.answer = window.offerBench.analyze(window.benchInput.messages, window.benchInput.approved, 60000);
    };
  });
  for (const { id, messages } of cases) {
    await page.evaluate(input => { window.benchInput = input; }, { messages, approved });
    await page.getByRole('button').click();
    const result = await page.evaluate(() => window.answer);
    if (!result || !['ok', 'error'].includes(result.status)) throw new Error('Missing SDK outcome.');
    const row = { id, route, fixtureSha256, appSha, ...result };
    await output.writeFile(JSON.stringify(row) + '\n');
    console.log(id, row.status, row.source ?? row.errorType, row.ms);
    if (row.errorType === 'timeout') {
      // Avoid overlapping a late SDK operation with the next conversation.
      throw new Error('Model timed out. Partial output retained; scorer requires a complete run.');
    }
  }
} finally {
  try { await context?.close(); } finally { await output.close(); }
}
