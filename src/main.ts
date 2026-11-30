import "./style.css";
import { UnsupportedLanguage } from "./language";
import type { Analysis, Message, Finding } from "./domain";
import { analyzePrivate } from "./local-analysis";
import {
  analyzeSample,
  approveSnapshot,
  analyzeApproved,
} from "./approved-hybrid";
import type { ApprovedSnapshot } from "./approved-hybrid";
import { samples } from "./samples";
import { policies } from "./policy";

const app = document.querySelector<HTMLDivElement>("#app")!;
let messages: Message[] = [{ id: crypto.randomUUID(), role: "them", text: "" }];
let generation = 0,
  revision = 0;
let pending: AbortController | undefined;
let result: Analysis | null = null;
let resultMessages: Message[] = [];
let resultKind: "private" | "sample" | "retelling" = "private";
let error = "",
  busy = false,
  sampleId = "",
  sampleConsent = false;
let approvedText = "",
  approvedConsent = false;
const total = (items: Message[]) =>
  items.reduce((sum, item) => sum + item.text.length, 0);
function hasClearableState(): boolean {
  return (
    messages.length > 1 ||
    messages.some((message, index) => message.text.length > 0 || (index === 0 && message.role !== "them")) ||
    approvedText.length > 0 ||
    sampleId.length > 0 ||
    sampleConsent ||
    busy ||
    result !== null ||
    error.length > 0
  );
}
function syncClear(): void {
  const clear = document.querySelector<HTMLButtonElement>("#clear");
  if (clear) clear.hidden = !hasClearableState();
}
const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
function invalidate() {
  pending?.abort();
  pending = undefined;
  generation++;
  busy = false;
  result = null;
  resultMessages = [];
  error = "";
  document.querySelector(".result-card")?.remove();
  document.querySelector("#cancel")?.remove();
  const status = document.querySelector(".status");
  if (status) status.textContent = "";
  document
    .querySelectorAll<HTMLButtonElement>("#sample-run,#retell-run")
    .forEach(
      (button) =>
        (button.disabled =
          button.id === "sample-run" ? !sampleConsent : !approvedConsent),
    );
}
function render(): void {
  const count = total(messages),
    over = count > 4000,
    canClear = hasClearableState();
  app.innerHTML = `<main class="app-shell"><header class="topbar"><a class="wordmark" href="/">offer<span>pause</span></a><span class="topbar-note">Hiring conversations</span></header>
 <section class="hero"><h1>Check the request.</h1><p>Paste a message for a private check.</p></section>
 <section class="panel"><div class="panel-heading"><div><p class="eyebrow">Your conversation</p><h2>Paste the relevant text</h2></div><button id="clear" class="quiet-button" ${canClear ? "" : "hidden"}>Clear</button></div><p class="notice">Leave out names, document numbers, passwords, and attachments. Private checks run only on this device.</p>
 <div class="message-list">${messages.map((m, i) => `<article class="message-card"><label for="m-${m.id}">Message ${i + 1}</label><select data-role="${m.id}" aria-label="Who wrote message ${i + 1}"><option value="them" ${m.role === "them" ? "selected" : ""}>Them</option><option value="me" ${m.role === "me" ? "selected" : ""}>Me</option></select><textarea id="m-${m.id}" data-message="${m.id}" rows="3" placeholder="Paste a message…">${esc(m.text)}</textarea>${messages.length > 1 ? `<button data-remove="${m.id}" class="quiet-button">Remove</button>` : ""}</article>`).join("")}</div>
 <div class="editor-footer"><span class="counter ${over ? "error-text" : ""}">${count.toLocaleString()} / 4,000 characters</span><button id="add" class="quiet-button" ${messages.length === 4 ? "disabled" : ""}>＋ Add message</button></div><div class="actions"><button id="check" class="primary-button" ${busy || over ? "disabled" : ""}>Check privately</button><a class="example-link" href="#sample-select">Try a sample</a>${busy ? '<button id="cancel" class="quiet-button">Cancel</button>' : ""}</div>
 <p class="status" role="status" aria-live="polite">${busy ? "Preparing analysis…" : esc(error)}</p><details class="manual"><summary>Manual checklist</summary><ul><li>Pause before paying money upfront.</li><li>Ask for a browser workspace before running supplied software.</li><li>Confirm document requests through a company contact you find independently.</li><li>Ask what “verification” involves when the request is unclear.</li></ul></details></section>${result && resultKind === "private" ? resultView() : ""}
 <section class="panel sample-panel"><p class="eyebrow">Public example</p><h2>Try a sample conversation</h2><label for="sample-select">Choose an example</label><select id="sample-select"><option value="">Select a sample</option>${samples.map((s) => `<option value="${esc(s.id)}" ${sampleId === s.id ? "selected" : ""}>${esc(s.title)}</option>`).join("")}</select>${
   sampleId
     ? `<div class="preview"><span>Exact text to be analyzed</span>${samples
         .find((s) => s.id === sampleId)!
         .messages.map(
           (m) =>
             `<p><b>${m.role === "them" ? "Them" : "Me"}:</b> ${esc(m.text)}</p>`,
         )
         .join(
           "",
         )}</div><label class="consent"><input id="sample-consent" type="checkbox" ${sampleConsent ? "checked" : ""}/> I allow this public example to be processed. It may use the cloud if on-device analysis is unavailable.</label><button id="sample-run" class="secondary-button" ${!sampleConsent || busy ? "disabled" : ""}>Analyze this example</button>`
     : ""
 }</section>${result && resultKind === "sample" ? resultView() : ""}
 <section class="panel retell-panel"><p class="eyebrow">No local model?</p><h2>Write a fresh retelling</h2><p>This is separate from your original messages. Don’t include names, contact details, or document numbers.</p><label for="retelling">Your retelling</label><textarea id="retelling" rows="3" placeholder="Write a new summary…">${esc(approvedText)}</textarea><span class="counter">${approvedText.length} / 4,000 characters</span>${approvedText ? `<div class="preview"><span>Exact text to be analyzed</span><p>${esc(approvedText)}</p></div><label class="consent"><input id="retell-consent" type="checkbox" ${approvedConsent ? "checked" : ""}/> I allow this exact text to be processed in the cloud.</label><button id="retell-run" class="secondary-button" ${!approvedConsent || busy || approvedText.length > 4000 ? "disabled" : ""}>Analyze approved retelling</button>` : ""}</section>${result && resultKind === "retelling" ? resultView() : ""}<footer class="footer">OfferPause examines the request you provide. It does not verify employers or determine whether a job is safe.</footer></main>`;
  bind();
}
function resultView(): string {
  const data = result!.result,
    source = result!.source,
    label = source === "ON_DEVICE" ? "On this device" : "In the cloud";
  let body = "";
  if (data.scope === "unsupported_language")
    body =
      "<h2>This check supports English text</h2><p>No conclusion was drawn.</p>";
  else if (data.scope === "unclear" && !data.findings.length)
    body =
      "<h2>What exactly are they asking you to do, and where?</h2><p>Some parts of the request remain unclear.</p>";
  else if (!data.findings.length)
    body =
      '<h2>No request found in these categories</h2><p>Before you continue, check:</p><ul class="self-check"><li>Are they asking you to pay from your own money?</li><li>Do they want you to run software on your own device?</li><li>Are they asking you to send an ID in a chat?</li></ul><p>The employer has not been verified.</p>';
  const findings = data.findings
    .map((f: Finding) => {
      const p = policies[f.action],
        m = resultMessages.find((x) => x.id === f.messageId);
      if (!m) return "";
      const at = m.text.indexOf(f.quote);
      if (at < 0) return "";
      return `<article class="finding"><h3>${esc(p.title)}</h3><div class="evidence">${esc(m.text.slice(0, at))}<mark>${esc(f.quote)}</mark><span>${esc(m.text.slice(at + f.quote.length))}</span></div><p>${esc(p.detail)}</p><h4>A possible next step</h4><p>${esc(p.next)}</p>${p.reply ? `<div class="reply"><p>${esc(p.reply)}</p><button class="copy-button" data-copy="${esc(p.reply)}">Copy reply</button></div>` : ""}<a href="${esc(p.source)}" target="_blank" rel="noreferrer">Learn more</a></article>`;
    })
    .join("");
  if (findings) {
    body += findings;
    if (data.scope === "unclear") body += "<p>Other details in the conversation remain unclear.</p>";
  }
  return `<section class="result-card" aria-live="polite"><div class="panel-heading"><div><p class="eyebrow">${resultKind === "private" ? "Your message" : resultKind === "sample" ? "Public example" : "Your retelling"}</p><h2>What we found</h2></div><button id="dismiss" class="quiet-button">Not read correctly</button></div><div class="checked-text"><h3>Text checked</h3>${resultMessages.map((m) => `<p><b>${m.role === "them" ? "Them" : "Me"}:</b> ${esc(m.text)}</p>`).join("")}</div>${body}<p class="source-label">Model response: ${label} (${source})${resultKind === "retelling" ? " · Quote from your retelling" : ""}</p></section>`;
}
function bind(): void {
  document.querySelector("#cancel")?.addEventListener("click", () => {
    invalidate();
    render();
  });
  document.querySelector("#clear")?.addEventListener("click", () => {
    invalidate();
    busy = false;
    messages = [{ id: crypto.randomUUID(), role: "them", text: "" }];
    approvedText = "";
    approvedConsent = false;
    sampleId = "";
    sampleConsent = false;
    render();
    document.querySelector<HTMLTextAreaElement>("[data-message]")?.focus();
  });
  document
    .querySelectorAll<HTMLTextAreaElement>("[data-message]")
    .forEach((el) =>
      el.addEventListener("input", () => {
        const m = messages.find((x) => x.id === el.dataset.message);
        if (m) m.text = el.value;
        invalidate();
        document.querySelector(".counter")!.textContent =
          `${total(messages)} / 4,000 characters`;
        document
          .querySelector(".counter")!
          .classList.toggle("error-text", total(messages) > 4000);
        syncClear();
        (document.querySelector("#check") as HTMLButtonElement).disabled =
          total(messages) > 4000 || busy;
      }),
    );
  document.querySelectorAll<HTMLSelectElement>("[data-role]").forEach((el) =>
    el.addEventListener("change", () => {
      const m = messages.find((x) => x.id === el.dataset.role);
      if (m) m.role = el.value as Message["role"];
      invalidate();
      render();
    }),
  );
  document.querySelector("#add")?.addEventListener("click", () => {
    if (messages.length < 4)
      messages.push({ id: crypto.randomUUID(), role: "them", text: "" });
    invalidate();
    render();
    document.querySelectorAll<HTMLTextAreaElement>("[data-message]").item(messages.length - 1)?.focus();
  });
  document.querySelectorAll<HTMLButtonElement>("[data-remove]").forEach((el) =>
    el.addEventListener("click", () => {
      messages = messages.filter((m) => m.id !== el.dataset.remove);
      invalidate();
      render();
    }),
  );
  document
    .querySelector("#check")
    ?.addEventListener("click", () => void run("private"));
  document.querySelector("#sample-select")?.addEventListener("change", (e) => {
    invalidate();
    sampleId = (e.target as HTMLSelectElement).value;
    sampleConsent = false;
    render();
  });
  document.querySelector("#sample-consent")?.addEventListener("change", (e) => {
    sampleConsent = (e.target as HTMLInputElement).checked;
    render();
  });
  document
    .querySelector("#sample-run")
    ?.addEventListener("click", () => void run("sample"));
  document.querySelector("#retelling")?.addEventListener("input", (e) => {
    invalidate();
    const field = e.target as HTMLTextAreaElement;
    const caret = field.selectionStart;
    approvedText = field.value;
    approvedConsent = false;
    render();
    const fieldAfter =
      document.querySelector<HTMLTextAreaElement>("#retelling");
    fieldAfter?.focus();
    fieldAfter?.setSelectionRange(caret, caret);
  });
  document.querySelector("#retell-consent")?.addEventListener("change", (e) => {
    approvedConsent = (e.target as HTMLInputElement).checked;
    render();
  });
  document
    .querySelector("#retell-run")
    ?.addEventListener("click", () => void run("retelling"));
  document.querySelector("#dismiss")?.addEventListener("click", () => {
    invalidate();
    render();
  });
  document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((b) =>
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy!);
        b.textContent = "Copied";
      } catch {
        b.textContent = "Copy unavailable";
      }
    }),
  );
}
async function run(kind: "private" | "sample" | "retelling"): Promise<void> {
  if (
    busy ||
    (kind === "sample" && (!sampleConsent || !sampleId)) ||
    (kind === "retelling" &&
      (!approvedConsent || !approvedText.trim() || approvedText.length > 4000))
  )
    return;
  const token = ++generation;
  pending = new AbortController();
  const options = {
    signal: pending.signal,
    onStatus: (message: string) => {
      const status = document.querySelector(".status");
      if (token === generation && status) status.textContent = message;
    },
  };
  error = "";
  result = null;
  busy = true;
  let snapshot: ApprovedSnapshot | undefined;
  let sourceMessages: Message[] = [];
  if (kind === "private") {
    sourceMessages = messages.filter((m) => m.text.trim()).map((m, index) => ({...m, id: "m" + (index + 1)}));
    if (!sourceMessages.length) {
      error = "Add a message before checking.";
      busy = false;
      render();
      return;
    }
    if (total(sourceMessages) > 4000) {
      error =
        "Please shorten the text to 4,000 characters. Nothing was trimmed.";
      busy = false;
      render();
      return;
    }
  }
  if (kind === "sample") {
    if (!sampleConsent || !sampleId) return;
    sourceMessages = samples.find((s) => s.id === sampleId)!.messages;
  }
  if (kind === "retelling") {
    if (!approvedConsent || !approvedText.trim() || approvedText.length > 4000)
      return;
    sourceMessages = [
      { id: "m1", role: "them", text: approvedText },
    ];
    snapshot = approveSnapshot(sourceMessages, ++revision);
  }
  resultMessages = sourceMessages.map((m) => ({ ...m }));
  resultKind = kind;
  if (kind === "retelling") approvedConsent = false;
  render();
  try {
    const answer =
      kind === "private"
        ? await analyzePrivate(sourceMessages, options)
        : kind === "sample"
          ? await analyzeSample(sampleId, options)
          : await analyzeApproved(snapshot!, options);
    if (token === generation) result = answer;
  } catch (cause) {
    if (token === generation)
      error =
        cause instanceof UnsupportedLanguage ? cause.message : kind === "private"
          ? "Private analysis is unavailable. Your message was not sent to the cloud. Try the manual checklist."
          : "Analysis could not be completed. No conclusion was drawn.";
  } finally {
    if (token === generation) {
      busy = false;
      render();
      const output = document.querySelector<HTMLElement>(
        error ? ".status" : ".result-card",
      );
      if (output) {
        output.tabIndex = -1;
        output.focus();
      }
    }
  }
}
render();
