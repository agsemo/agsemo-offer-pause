# OfferPause

[Open OfferPause](https://offerpause.web.app/) · [Watch the 45-second demo](https://www.youtube.com/watch?v=_F4B3VqHZ1w)

Before you pay a courier, install an interview exercise or share an ID, check what the message actually asks you to do. Paste up to four short English messages and mark each speaker. A finding highlights a quote, explains the requested action and suggests a way to continue the hiring process. OfferPause does not verify employers or inspect software.

**Check privately** uses Firebase AI Logic with on-device inference only. If the device cannot complete the request, use the manual checklist. **Public examples** and **your retelling** can use cloud inference after you review the exact text and allow processing. Original messages are never prefilled into the retelling. Each successful response shows the source reported by the SDK. Clear removes the editor and results. The application stores no conversation history.

## Run locally

Use Node.js 24 and npm. Copy `.env.example` to `.env.local` and fill in the web app configuration from your Firebase project. Register a Web app, enable Firebase AI Logic with the Gemini Developer API and register the web app with Firebase App Check using a score-based reCAPTCHA Enterprise site key for your Hosting domain. The four VITE settings are public browser configuration. Keep service-account and Gemini provider credentials out of the web bundle.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. The editor and checklist also work without Firebase configuration. Local inference needs a compatible desktop Chrome with the Prompt API and downloaded model. A first download may take several minutes. For local cloud development, set VITE_APP_CHECK_LOCAL_DEBUG=true in .env.local, restart Vite and register the browser-generated debug token in Firebase Console under App Check → Apps → Manage debug tokens. Treat the token as a secret. The debug path runs only in local development on loopback. Test production attestation on the registered Hosting origin. [Firebase hybrid setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [App Check setup](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)

## Verify and deploy

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npx firebase-tools deploy --only hosting --project YOUR_PROJECT_ID
```

The build produces static files in dist. Set configuration before building. Sign in to Firebase CLI with deployment access to the project. Test the public example on a device without Nano and a fresh private message on a compatible desktop Chrome. Browser tests exercise controlled responses and error handling. A live result is required to verify each actual inference source.

MIT licensed. See LICENSE.

### Measured behavior

On November 30, 2026, Chrome 158 on Linux completed 24 synthetic hiring conversations through the private Firebase AI Logic path. Every accepted response reported ON_DEVICE with external page requests blocked. In this v3Nano development run the extracted action sets matched the reference in 20/24 cases and the displayed disposition in 18/24. A lexical baseline matched the action sets in 19/24. The model missed two requests to pay and one request for an ID, and flagged one extra local-execution request. These are development results on one computer. No independent holdout or user study has been completed.

The post-release [benchmark runner](benchmark/README.md) evaluates the same application revision on new inputs. The [pilot report](benchmark/results/README.md) covers authored contrast pairs, two external negative-control samples and native-model negation diagnostics.
