import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";
import { mountDesk } from "./desk-scene.mjs";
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
const saved = new Set();
const checks = new Map();
let selectedEvidence;
let completed;
let evidenceTrigger;
let deciding = false;

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
const pdfs = new Map();

function preview(source, canvas) {
  const url = new URL("./demo/" + encodeURIComponent(source), import.meta.url);
  const link = document.querySelector(canvas === sourceCanvas ? "#pdf-link" : "#detail-link");
  const error = document.querySelector(canvas === sourceCanvas ? "#source-preview-error" : "#detail-preview-error");
  error.hidden = true;
  link.href = url.href;
  link.setAttribute("aria-label", "Open PDF for " + invoices.get(source).invoice_number + " in a new tab");
  if (canvas.dataset.source === source) return;
  canvas.dataset.source = source;
  canvas.classList.add("preview-loading");
  if (!pdfs.has(source)) pdfs.set(source, getDocument({ url: url.href }).promise.then((pdf) => pdf.getPage(1)));
  pdfs.get(source).then(async (page) => {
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
    if (canvas === sourceCanvas) updatePage(true);
  }).catch(() => {
    if (canvas.dataset.source === source) {
      delete canvas.dataset.source;
      error.hidden = false;
      if (canvas === sourceCanvas) updatePage(false);
    }
    pdfs.delete(source);
  });
}

const sourceCanvas = document.querySelector("#pdf-page");
const updatePage = mountDesk(document.querySelector(".desk-stage"), sourceCanvas);
select.addEventListener("change", () => {
  if (selectedEvidence) compare(select.value);
  else preview(select.value, sourceCanvas);
});
preview(select.value, sourceCanvas);

function tally() {
  count.textContent = saved.size;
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
  preview(source, sourceCanvas);
  for (const [name, row] of rows) {
    const active = name === source;
    row.classList.toggle("selected", active);
    row.querySelector(".inspect").setAttribute("aria-expanded", active);
  }
  const issues = new Map((check?.issues ?? []).map((issue) => [issue.field, issue]));
  comparison.hidden = false;
  document.querySelector("#invoice-id").textContent = invoice.invoice_number;
  preview(source, document.querySelector("#detail-page"));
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
  for (const row of rows.values()) {
    row.classList.remove("selected");
    row.querySelector(".inspect").setAttribute("aria-expanded", "false");
  }
  if (evidenceTrigger?.offsetParent) evidenceTrigger.focus();
  else rows.get(select.value)?.querySelector(".inspect").focus();
});

const toggle = document.querySelector("#table-toggle");
toggle.addEventListener("click", () => {
  const enabled = document.body.classList.toggle("table-mode");
  toggle.setAttribute("aria-pressed", enabled);
  toggle.lastChild.textContent = enabled ? "Desk view" : "Table view";
});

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
      applyCheck(updated);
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

function applyCheck(result) {
  let missingSource;
  for (const item of result.documents) {
    const source = item.source_file;
    checks.set(source, item);
    const missing = item.state === "missing";
    const labels = { passed: "Verified", review: "Needs review", blocked: "Blocked", approved: "Approved", rejected: "Rejected" };
    mark(source, missing ? "Missing draft" : labels[item.state] ?? item.state,
      missing ? "missing" : item.state === "passed" ? "checked" : item.state === "blocked" ? "blocked" : "");
    const actual = item.register?.amount_cents;
    rows.get(source).querySelector(".money").textContent = actual == null ? "—" : money.format(actual / 100);
    if (missing) {
      missingSource ??= source;
      status.textContent = "Unconfirmed · Register entry missing";
      firstCheck.textContent = "First check found no entry for " + invoices.get(source).invoice_number + ".";
      firstCheck.hidden = false;
    }
  }
  if (selectedEvidence || missingSource) compare(selectedEvidence ?? missingSource);
  reviewList(result);
}

function show(event) {
  if (event.kind === "saved") {
    saved.add(event.source);
    rows.get(event.source).querySelector(".money").textContent = money.format(event.amount / 100);
    mark(event.source, "Save reported");
    tally();
  } else if (event.kind === "report") {
    renderReport(event.text);
    status.textContent = "Checking the register";
  } else if (event.kind === "check") {
    applyCheck(event.result);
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
        if (frame.startsWith("data: ")) show(JSON.parse(frame.slice(6)));
      }
    }
    if (!completed) throw new Error();
  } catch {
    status.textContent = "Unconfirmed. The live run did not finish. Check the connection, then run again.";
  } finally {
    run.disabled = false;
    run.querySelector("span").textContent = "Run again";
  }
});
tally();
