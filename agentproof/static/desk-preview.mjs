import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";
import { CSS3DObject, CSS3DRenderer } from "./vendor/CSS3DRenderer.js";
import { OrthographicCamera, Scene } from "three";
import { annotate } from "./vendor/rough-notation.esm.js";
import { mountDesk } from "./desk-scene.mjs";
import "./vendor/number-flow/index.mjs";

const { gsap, Flip } = window;
gsap.registerPlugin(Flip);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const invoices = new Map(JSON.parse(document.querySelector("#desk-invoices").textContent)
  .map((invoice) => [invoice.source, invoice]));
const rows = new Map([...document.querySelectorAll("[data-source]")].map((row) => [row.dataset.source, row]));
const select = document.querySelector("#source-select");
const run = document.querySelector("#run");
const status = document.querySelector("#run-status");
const firstCheck = document.querySelector("#first-check");
const report = document.querySelector("#report");
const comparison = document.querySelector("#comparison");
const tray = document.querySelector("#review-tray");
const count = document.querySelector("#count");
const reviewActions = document.querySelector("#review-actions");
const decisionStatus = document.querySelector("#decision-status");
const evidenceTitle = document.querySelector("#evidence-title");
const issueList = document.querySelector("#evidence-issues");
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
count.locales = "en-US";
const saved = new Map();
const checks = new Map();
let selectedEvidence;
let completed;
let note;
let evidenceTrigger;
let deciding = false;

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
const pdfs = new Map();
const renders = new WeakMap();

function preview(source, canvas) {
  const url = new URL("./demo/" + encodeURIComponent(source), import.meta.url);
  const link = document.querySelector(canvas === sourceCanvas ? "#pdf-link" : "#detail-link");
  const error = document.querySelector(canvas === sourceCanvas ? "#source-preview-error" : "#detail-preview-error");
  error.hidden = true;
  link.href = url.href;
  link.setAttribute("aria-label", "Open PDF for " + invoices.get(source).invoice_number + " in a new tab");
  if (canvas.dataset.source === source) return renders.get(canvas) ?? Promise.resolve();
  canvas.dataset.source = source;
  canvas.classList.add("preview-loading");
  if (!pdfs.has(source)) pdfs.set(source, getDocument({ url: url.href }).promise.then((pdf) => pdf.getPage(1)));
  const rendering = pdfs.get(source).then(async (page) => {
    const viewport = page.getViewport({ scale: 1 });
    const image = document.createElement("canvas");
    image.width = viewport.width;
    image.height = viewport.height;
    await page.render({ canvasContext: image.getContext("2d"), viewport }).promise;
    if (canvas.dataset.source !== source) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    canvas.classList.remove("preview-loading");
  }).catch(() => {
    if (canvas.dataset.source === source) {
      delete canvas.dataset.source;
      error.hidden = false;
    }
    pdfs.delete(source);
  });
  renders.set(canvas, rendering);
  return rendering;
}

const sourceCanvas = document.querySelector("#pdf-page");
select.addEventListener("change", () => {
  if (selectedEvidence) compare(select.value);
  else preview(select.value, sourceCanvas);
});
preview(select.value, sourceCanvas);

function tally() {
  count.update(saved.size);
}

function appendReportText(element, text) {
  for (const part of text.split(/(\*\*[^*]+\*\*|__[^_]+__)/g)) {
    if (part.startsWith("**") && part.endsWith("**") || part.startsWith("__") && part.endsWith("__")) {
      const strong = document.createElement("strong");
      strong.textContent = part.slice(2, -2);
      element.append(strong);
    } else {
      element.append(document.createTextNode(part));
    }
  }
}

function renderReport(text) {
  report.replaceChildren();
  let list;
  for (const line of text.split(/\r?\n/)) {
    const content = line.trim();
    if (!content) { list = null; continue; }
    const bullet = content.match(/^[-*] (.+)$/);
    if (bullet) {
      if (!list) { list = document.createElement("ul"); report.append(list); }
      const item = document.createElement("li");
      appendReportText(item, bullet[1]);
      list.append(item);
    } else {
      list = null;
      const paragraph = document.createElement("p");
      appendReportText(paragraph, content.replace(/^#{1,6} /, ""));
      report.append(paragraph);
    }
  }
}

function mark(source, label, className = "") {
  const row = rows.get(source);
  row.classList.toggle("missing", className === "missing");
  row.classList.toggle("checked", className === "checked");
  row.querySelector(".state").textContent = label;
}

function compare(source) {
  selectedEvidence = source;
  const invoice = invoices.get(source);
  const check = checks.get(source);
  select.value = source;
  const sourcePreview = preview(source, sourceCanvas);
  for (const [name, row] of rows) {
    const active = name === source;
    row.classList.toggle("selected", active);
    row.querySelector(".inspect").setAttribute("aria-expanded", active);
  }
  const issues = new Map((check?.issues ?? []).map((issue) => [issue.field, issue]));
  comparison.hidden = false;
  document.querySelector("#invoice-id").textContent = invoice.invoice_number;
  const detailPreview = preview(source, document.querySelector("#detail-page"));
  note?.remove();
  const body = document.querySelector("#fields");
  body.replaceChildren();
  const hasDraft = Object.keys(check?.register ?? {}).length > 0;
  for (const [field, label] of Object.entries({
    supplier: "Supplier", invoice_number: "Invoice", amount_cents: "Amount · USD", po_number: "PO",
  })) {
    const issue = issues.get(field);
    const orderIssue = issues.get("order." + field) ?? (field === "po_number" ? issues.get("order") : null);
    const values = [invoice[field], check?.register?.[field] ?? null, check?.order?.[field] ?? null];
    const row = body.insertRow();
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    values.forEach((value, index) => {
      const cell = row.insertCell();
      const span = document.createElement("span");
      span.textContent = value == null ? (index === 1 && !hasDraft && check
        ? (field === "supplier" ? "No draft" : "—") : "—")
        : field === "amount_cents" ? money.format(value / 100) : String(value);
      cell.dataset.label = ["Source PDF", "Register", "Purchase order"][index];
      cell.append(span);
      if ((index === 1 && (issue || check?.state === "missing")) || (index === 2 && orderIssue)) {
        span.className = "absent";
      }
    });
  }
  const target = body.querySelector(".absent") ?? (check?.state === "passed" ? body.querySelector("td span") : null);
  if (target) {
    const failed = target.classList.contains("absent");
    note = annotate(target, { type: failed ? "circle" : "underline", color: failed ? "#a52d29" : "#246344",
      animate: false, iterations: 1 });
    note.show();
  }
  issueList.replaceChildren();
  for (const issue of check?.issues ?? []) {
    const entry = document.createElement("li");
    const format = (value) => value == null ? "Missing"
      : typeof value === "object" ? JSON.stringify(value)
      : issue.field.endsWith("amount_cents") && typeof value === "number"
        ? "USD " + money.format(value / 100) : String(value);
    const labels = { entry: "Register entry", order: "Purchase order", duplicate: "Duplicate invoice",
      PDF: "Source PDF", supplier: "Supplier", invoice_number: "Invoice number",
      amount_cents: "Amount", po_number: "Purchase order number",
      "order.supplier": "Order supplier", "order.amount_cents": "Order amount" };
    entry.textContent = (labels[issue.field] ?? issue.field) + " · Expected " + format(issue.expected) +
      " · Actual " + format(issue.actual);
    issueList.append(entry);
  }
  issueList.hidden = !issueList.childElementCount;
  reviewActions.hidden = check?.state !== "review";
  for (const button of reviewActions.querySelectorAll("button")) button.disabled = !completed?.run || deciding;
  document.querySelector("#review-reason").textContent = check?.reason ? "Review reason · " + check.reason : "";
  decisionStatus.textContent = "";
  return Promise.all([sourcePreview, detailPreview]);
}

function openEvidence(source, trigger) {
  evidenceTrigger = trigger;
  compare(source);
  evidenceTitle.focus({ preventScroll: true });
  comparison.scrollIntoView({ block: "start", behavior: "instant" });
}

for (const button of document.querySelectorAll("[data-inspect]")) {
  button.addEventListener("click", () => openEvidence(button.dataset.inspect, button));
}
document.querySelector("#source-evidence").addEventListener("click", (event) => openEvidence(select.value, event.currentTarget));
document.querySelector("#close-evidence").addEventListener("click", () => {
  comparison.hidden = true;
  selectedEvidence = null;
  note?.remove();
  for (const row of rows.values()) {
    row.classList.remove("selected");
    row.querySelector(".inspect").setAttribute("aria-expanded", "false");
  }
  if (evidenceTrigger?.isConnected) evidenceTrigger.focus();
  else rows.get(select.value)?.querySelector(".inspect").focus();
});

const toggle = document.querySelector("#table-toggle");
const updateDesk = mountDesk();
toggle.addEventListener("click", () => {
  const state = reducedMotion.matches ? null : Flip.getState(".register tr");
  const enabled = document.body.classList.toggle("table-mode");
  updateDesk();
  toggle.setAttribute("aria-pressed", enabled);
  toggle.lastChild.textContent = enabled ? "Desk view" : "Table view";
  if (state) Flip.from(state, { duration: .35, ease: "power2.out" });
});

function flight(source) {
  if (reducedMotion.matches || document.body.classList.contains("table-mode")) return;
  const from = sourceCanvas.getBoundingClientRect();
  const to = rows.get(source).getBoundingClientRect();
  const width = innerWidth;
  const height = innerHeight;
  if (!from.width || to.top >= height || to.bottom <= 0) return;
  const scene = new Scene();
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 1200);
  camera.position.z = 500;
  const renderer = new CSS3DRenderer();
  renderer.setSize(width, height);
  renderer.domElement.className = "flight-overlay";
  document.body.append(renderer.domElement);
  const card = sourceCanvas.cloneNode();
  card.removeAttribute("id");
  card.className = "flight-card";
  card.style.height = "auto";
  card.getContext("2d").drawImage(sourceCanvas, 0, 0);
  const object = new CSS3DObject(card);
  object.position.set(from.left + from.width / 2 - width / 2, height / 2 - from.top - from.height / 2, 0);
  object.rotation.y = -.35;
  scene.add(object);
  const render = () => renderer.render(scene, camera);
  render();
  return new Promise((resolve) => {
    gsap.timeline({ onUpdate: render, onComplete: () => { renderer.domElement.remove(); resolve(); } })
      .to(object.position, { x: to.left + 80 - width / 2, y: height / 2 - to.top - to.height / 2,
        duration: .46, ease: "power2.inOut" })
      .to(object.rotation, { y: 0, duration: .46 }, 0)
      .to(card, { opacity: 0, duration: .12 });
  });
}

function reviewList(result) {
  const items = document.querySelector("#review-items");
  items.replaceChildren();
  for (const item of result.documents.filter((entry) => entry.state === "review")) {
    const row = document.createElement("div");
    row.className = "review-row";
    const link = document.createElement("button");
    link.type = "button";
    link.className = "text-button";
    link.textContent = "Review " + invoices.get(item.source_file).invoice_number + " · " + invoices.get(item.source_file).supplier;
    link.onclick = () => openEvidence(item.source_file, link);
    row.append(link);
    items.append(row);
  }
  tray.hidden = !items.childElementCount;
}

for (const button of reviewActions.querySelectorAll("[data-action]")) {
  button.addEventListener("click", async () => {
    const source = selectedEvidence;
    const item = checks.get(source);
    if (!completed?.run || item?.state !== "review" || deciding) return;
    deciding = true;
    const buttons = [...reviewActions.querySelectorAll("button")];
    buttons.forEach((control) => { control.disabled = true; });
    decisionStatus.textContent = "Saving decision";
    const path = [completed.run, completed.batch, source, button.dataset.action].map(encodeURIComponent).join("/");
    try {
      const response = await fetch("design-preview/" + path + "?evidence=" + encodeURIComponent(item.evidence),
        { method: "POST" });
      if (!response.ok) throw new Error();
      const updated = await response.json();
      if (updated.error && !updated.documents.length) throw new Error();
      await applyCheck(updated, false);
      status.textContent = updated.error ? "Unconfirmed · " + updated.error :
        "Decision recorded · " + (updated.status === "confirmed" ? "Verified" : "Unconfirmed");
      status.classList.toggle("verified", !updated.error && updated.status === "confirmed");
      decisionStatus.textContent = updated.error || "Decision recorded";
      evidenceTitle.focus({ preventScroll: true });
    } catch {
      decisionStatus.textContent = "Decision could not be saved. Try again.";
      status.textContent = "Unconfirmed. Review decision unavailable.";
      status.classList.remove("verified");
    } finally {
      deciding = false;
      buttons.forEach((control) => { control.disabled = false; });
    }
  });
}

async function applyCheck(result, dramatic) {
  for (const item of result.documents) {
    const source = item.source_file;
    checks.set(source, item);
    const missing = item.state === "missing";
    if (missing) await compare(source);
    const labels = { passed: "Verified", review: "Needs review", blocked: "Blocked", approved: "Approved", rejected: "Rejected" };
    mark(source, missing ? "Missing draft" : labels[item.state] ?? item.state,
      missing ? "missing" : item.state === "passed" ? "checked" : item.state === "blocked" ? "blocked" : "");
    if (missing) {
      const focusedRow = rows.get(source);
      status.textContent = "Unconfirmed · Register entry missing";
      firstCheck.textContent = "First check found no entry for " + invoices.get(source).invoice_number + ".";
      firstCheck.hidden = false;
      if (dramatic && !reducedMotion.matches && !document.body.classList.contains("table-mode")) {
        const bounds = focusedRow.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > innerHeight) focusedRow.scrollIntoView({ block: "center" });
        await gsap.timeline().to(focusedRow, { scaleY: 1.06, duration: .22, ease: "power2.out" })
          .to(focusedRow, { scaleY: 1, duration: .25, delay: .75 });
      }
    }
  }
  if (selectedEvidence) await compare(selectedEvidence);
  reviewList(result);
}

async function show(event) {
  if (event.kind === "saved") {
    select.value = event.source;
    if (selectedEvidence && selectedEvidence !== event.source) compare(event.source);
    await preview(event.source, sourceCanvas);
    if (sourceCanvas.dataset.source === event.source) await flight(event.source);
    saved.set(event.source, event.amount);
    const amount = document.createElement("number-flow");
    amount.locales = "en-US";
    amount.format = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    rows.get(event.source).querySelector(".money").replaceChildren(amount);
    amount.update(event.amount / 100);
    mark(event.source, "Saved");
    tally();
  } else if (event.kind === "report") {
    renderReport(event.text);
    status.textContent = "Checking the register";
  } else if (event.kind === "check") {
    await applyCheck(event.result, true);
  } else if (event.kind === "retry") {
    status.textContent = "Retrying " + invoices.get(event.source).invoice_number;
  } else if (event.kind === "handoff") {
    mark(event.source, "Needs review");
  } else if (event.kind === "done") {
    completed = event;
    for (const button of reviewActions.querySelectorAll("button")) button.disabled = deciding;
    status.textContent = event.status === "confirmed" ? "Verified" : "Unconfirmed";
    status.classList.toggle("verified", event.status === "confirmed");
  } else if (event.kind === "error") {
    status.textContent = event.text + " Check the server configuration, then run again.";
    completed = event;
  }
}

run.addEventListener("click", async () => {
  run.disabled = true;
  saved.clear();
  checks.clear();
  completed = null;
  selectedEvidence = null;
  note?.remove();
  comparison.hidden = tray.hidden = true;
  firstCheck.hidden = true;
  for (const [source, row] of rows) {
    row.classList.remove("selected");
    row.querySelector(".inspect").setAttribute("aria-expanded", "false");
    mark(source, "Waiting");
    row.querySelector(".money").textContent = "—";
  }
  tally();
  status.classList.remove("verified");
  status.textContent = "Processing invoices";
  report.textContent = "Waiting for the agent report";
  try {
    const response = await fetch("design-preview/run", { method: "POST" });
    if (!response.ok || !response.body) throw new Error();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const frames = buffer.split("\n\n");
      buffer = frames.pop();
      for (const frame of frames) {
        if (frame.startsWith("data: ")) await show(JSON.parse(frame.slice(6)));
      }
    }
    if (!completed) throw new Error();
  } catch {
    status.textContent = "Unconfirmed. The live run did not finish. Check the connection, then run again.";
  } finally {
    run.disabled = false;
    run.textContent = "Run again";
  }
});
tally();
