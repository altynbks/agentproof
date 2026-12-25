import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";

const invoices = new Map(JSON.parse(document.querySelector("#desk-invoices").textContent)
  .map((invoice) => [invoice.source, invoice]));
const rows = new Map([...document.querySelectorAll("[data-source]")].map((row) => [row.dataset.source, row]));
const selects = [...document.querySelectorAll("[data-inspect]")];
const select = document.querySelector("#source-select");
const run = document.querySelector("#run");
const status = document.querySelector("#run-status");
const firstCheck = document.querySelector("#first-check");
const findings = document.querySelector("#check-findings");
const report = document.querySelector("#report");
const reportAvailability = document.querySelector("#report-availability");
const comparison = document.querySelector("#comparison");
const compareButton = document.querySelector("#source-evidence");
const reviewActions = document.querySelector("#review-actions");
const decisionStatus = document.querySelector("#decision-status");
const evidenceTitle = document.querySelector("#evidence-title");
const sourceCanvas = document.querySelector("#pdf-page");
const sourceStage = sourceCanvas.parentElement;
const sourceLoading = document.querySelector("#source-loading");
const pdfLink = document.querySelector("#pdf-link");
const previewError = document.querySelector("#source-preview-error");
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const labels = {
  passed: "Verified", missing: "Missing draft", review: "Needs review",
  blocked: "Blocked", approved: "Approved", rejected: "Rejected",
};
const issueLabels = {
  entry: "Register entry", "entry count": "Register entry count", order: "Purchase order",
  duplicate: "Duplicate invoice", PDF: "Source PDF", supplier: "Supplier",
  invoice_number: "Invoice number", amount_cents: "Amount", po_number: "Purchase order number",
  "order.supplier": "Order supplier", "order.amount_cents": "Order amount",
};
const checks = new Map();
let selected = select.value;
let initialMissing;
let completed;
let evidenceTrigger;
let deciding = false;

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
const pdfs = new Map();

async function drawPdf(url) {
  const task = getDocument({ url });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2 });
    const image = document.createElement("canvas");
    image.width = viewport.width;
    image.height = viewport.height;
    await page.render({ canvasContext: image.getContext("2d"), viewport }).promise;
    return image;
  } finally {
    await task.destroy();
  }
}

async function preview(source) {
  if (!source || sourceCanvas.dataset.source === source) return;
  const url = new URL("./demo/" + encodeURIComponent(source), import.meta.url).href;
  pdfLink.href = url;
  pdfLink.setAttribute("aria-label", "Open PDF for " + invoices.get(source).invoice_number + " in a new tab");
  previewError.hidden = true;
  sourceCanvas.dataset.source = source;
  sourceCanvas.hidden = true;
  sourceLoading.hidden = false;
  sourceStage.scrollTop = 0;
  sourceCanvas.removeAttribute("data-ready");
  if (!pdfs.has(source)) pdfs.set(source, drawPdf(url));
  try {
    const image = await pdfs.get(source);
    if (sourceCanvas.dataset.source !== source) return;
    sourceCanvas.width = image.width;
    sourceCanvas.height = image.height;
    sourceCanvas.getContext("2d").drawImage(image, 0, 0);
    sourceCanvas.hidden = false;
    sourceLoading.hidden = true;
    sourceCanvas.dataset.ready = "true";
  } catch {
    pdfs.delete(source);
    if (sourceCanvas.dataset.source === source) {
      delete sourceCanvas.dataset.source;
      sourceLoading.hidden = true;
      previewError.hidden = false;
    }
  }
}

function selectInvoice(source) {
  if (selected !== source) decisionStatus.textContent = "";
  selected = select.value = source;
  document.querySelector("#source-id").textContent = invoices.get(source).invoice_number;
  for (const [name, row] of rows) {
    const active = name === source;
    row.classList.toggle("selected", active);
    row.querySelector(".inspect").setAttribute("aria-pressed", String(active));
  }
  preview(source);
  if (!comparison.hidden) renderEvidence();
}

select.addEventListener("change", () => selectInvoice(select.value));
preview(selected);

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
  reportAvailability.textContent = "Report available";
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

function mark(source, label, state = "waiting") {
  const row = rows.get(source);
  row.dataset.status = state;
  row.classList.toggle("missing", state === "missing");
  row.querySelector(".state-label").textContent = label;
}

function setStatus(text, state = "") {
  status.textContent = text;
  status.classList.toggle("verified", state === "verified");
  status.classList.toggle("unconfirmed", state === "unconfirmed");
}

function formatIssue(field, value) {
  if (value == null) return "Missing";
  if (field.endsWith("amount_cents") && typeof value === "number") return "USD " + money.format(value / 100);
  if (field === "duplicate" && typeof value === "object") {
    const matching = value.in_batch_pdfs + " matching PDFs in this batch";
    const entries = value.other_entries.map(([batch, file]) => "batch " + batch + " / " + file);
    return [matching, ...entries].join(", ");
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function renderEvidence() {
  const invoice = invoices.get(selected);
  const check = checks.get(selected);
  const issues = new Map((check?.issues ?? []).map((issue) => [issue.field, issue]));
  document.querySelector("#invoice-id").textContent = invoice.invoice_number;
  const body = document.querySelector("#fields");
  body.replaceChildren();
  for (const [field, label] of Object.entries({
    supplier: "Supplier", invoice_number: "Invoice", amount_cents: "Amount (USD)", po_number: "Purchase order",
  })) {
    const orderIssue = issues.get("order." + field) ?? (field === "po_number" ? issues.get("order") : null);
    const values = [invoice[field], check?.register?.[field], check?.order?.[field]];
    const row = body.insertRow();
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    values.forEach((value, index) => {
      const cell = row.insertCell();
      cell.textContent = value == null ? "—" : field === "amount_cents" ? money.format(value / 100) : String(value);
      cell.classList.toggle("identifier", value != null && field !== "supplier");
      cell.classList.toggle("absent", Boolean(index === 1 && (issues.has(field) || check?.state === "missing") || index === 2 && orderIssue));
    });
  }
  reviewActions.hidden = check?.state !== "review";
  for (const button of reviewActions.querySelectorAll("button")) button.disabled = !completed?.run || deciding;
  document.querySelector("#review-reason").textContent = check?.reason ?? "";
}

function openEvidence(source, trigger) {
  evidenceTrigger = trigger;
  comparison.hidden = false;
  compareButton.setAttribute("aria-expanded", "true");
  decisionStatus.textContent = "";
  selectInvoice(source);
  if (trigger) {
    evidenceTitle.focus({ preventScroll: true });
    comparison.scrollIntoView({ block: "nearest" });
  }
}

for (const [index, button] of selects.entries()) {
  const source = button.dataset.inspect;
  button.closest("tr").addEventListener("click", (event) => {
    if (document.body.classList.contains("table-mode") || checks.get(source)?.state === "review") {
      openEvidence(source, button);
    } else {
      if (!button.contains(event.target)) button.focus({ preventScroll: true });
      selectInvoice(source);
    }
  });
  button.addEventListener("keydown", (event) => {
    const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: selects.length - 1 }[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!selects[next]) return;
    selects[next].focus();
    selectInvoice(selects[next].dataset.inspect);
  });
}
compareButton.addEventListener("click", () => openEvidence(selected, compareButton));
document.querySelector("#close-evidence").addEventListener("click", () => {
  comparison.hidden = true;
  compareButton.setAttribute("aria-expanded", "false");
  const target = evidenceTrigger?.isConnected && evidenceTrigger.offsetParent
    ? evidenceTrigger : rows.get(selected)?.querySelector(".inspect");
  target?.focus();
});

const toggle = document.querySelector("#table-toggle");
toggle.addEventListener("click", () => {
  const enabled = document.body.classList.toggle("table-mode");
  toggle.setAttribute("aria-pressed", String(enabled));
  toggle.querySelector("span").textContent = enabled ? "Desk view" : "Table view";
});

for (const button of reviewActions.querySelectorAll("[data-action]")) {
  button.addEventListener("click", async () => {
    const source = selected;
    const item = checks.get(source);
    if (!completed?.run || item?.state !== "review" || deciding) return;
    deciding = true;
    const buttons = [...reviewActions.querySelectorAll("button")];
    buttons.forEach((control) => { control.disabled = true; });
    run.disabled = true;
    decisionStatus.textContent = "Saving decision";
    const path = [completed.run, completed.batch, source, button.dataset.action].map(encodeURIComponent).join("/");
    try {
      const response = await fetch("design-preview/" + path + "?evidence=" + encodeURIComponent(item.evidence),
        { method: "POST" });
      if (!response.ok) throw new Error();
      const updated = await response.json();
      if (updated.error && !updated.documents.length) throw new Error();
      applyCheck(updated);
      if (selected === source && !comparison.hidden) {
        decisionStatus.textContent = updated.error || "Decision recorded";
        evidenceTitle.focus({ preventScroll: true });
      }
    } catch {
      if (selected === source) decisionStatus.textContent = "Decision could not be saved. Try again.";
      setStatus("Unconfirmed. Review decision unavailable.", "unconfirmed");
    } finally {
      deciding = false;
      run.disabled = false;
      buttons.forEach((control) => { control.disabled = checks.get(selected)?.state !== "review"; });
    }
  });
}

function renderFinding(item, target) {
  const invoice = invoices.get(item.source_file);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "text-button finding-link";
  button.setAttribute("aria-controls", "comparison");
  const id = document.createElement("span");
  id.className = "identifier";
  id.textContent = invoice.invoice_number;
  button.append(id, " · " + invoice.supplier);
  button.addEventListener("click", () => openEvidence(item.source_file, button));
  target.append(button);

  if (!item.issues.length) {
    const reason = document.createElement("p");
    reason.textContent = item.reason || labels[item.state];
    target.append(reason);
  }
  for (const issue of item.issues) {
    const values = document.createElement("div");
    values.className = "finding-values";
    const field = document.createElement("span");
    field.textContent = issueLabels[issue.field] ?? issue.field;
    values.append(field);
    for (const [key, label] of [["expected", "Expected"], ["actual", "Actual"]]) {
      const list = document.createElement("dl");
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.className = key;
      detail.textContent = formatIssue(issue.field, issue[key]);
      if (issue[key] != null && (typeof issue[key] === "number" || ["invoice_number", "po_number"].includes(issue.field))) {
        detail.classList.add("identifier");
      }
      list.append(term, detail);
      values.append(list);
    }
    target.append(values);
  }
}

function applyCheck(result) {
  const verified = result.status === "confirmed" && !result.error;
  setStatus(result.error ? "Unconfirmed · " + result.error : verified ? "Verified" : "Unconfirmed",
    verified ? "verified" : "unconfirmed");
  if (result.error && !result.documents.length) {
    checks.clear();
    for (const [source, row] of rows) {
      mark(source, "Check unavailable", "blocked");
      row.querySelector(".draft-amount").textContent = "—";
    }
  }
  findings.replaceChildren();
  let exception;
  let missing;
  for (const item of result.documents) {
    const source = item.source_file;
    checks.set(source, item);
    mark(source, labels[item.state] ?? item.state, item.state);
    const actual = item.register?.amount_cents;
    rows.get(source).querySelector(".draft-amount").textContent = actual == null ? "—" : money.format(actual / 100);
    if (!["missing", "review", "blocked"].includes(item.state)) continue;
    const finding = document.createElement("li");
    renderFinding(item, finding);
    findings.append(finding);
    exception ??= source;
    if (item.state === "missing") {
      missing ??= source;
      initialMissing ??= item;
    }
  }
  findings.hidden = !findings.childElementCount;
  if (initialMissing && !missing && !firstCheck.childElementCount) {
    const title = document.createElement("p");
    title.textContent = "First check · Missing draft";
    firstCheck.append(title);
    renderFinding(initialMissing, firstCheck);
    firstCheck.hidden = false;
  }
  const next = missing ?? exception;
  if (next && (comparison.hidden || !evidenceTrigger && checks.get(selected)?.state === "passed")) {
    openEvidence(next);
  } else if (!comparison.hidden) {
    renderEvidence();
  }
}

function show(event) {
  if (event.kind === "saved") {
    if (!checks.has(event.source)) mark(event.source, "Save reported", "reported");
  } else if (event.kind === "report") {
    renderReport(event.text);
    setStatus("Checking the register");
  } else if (event.kind === "check") {
    applyCheck(event.result);
  } else if (event.kind === "retry") {
    setStatus("Unconfirmed · Retrying " + invoices.get(event.source).invoice_number, "unconfirmed");
  } else if (event.kind === "handoff") {
    mark(event.source, "Handoff reported", "reported");
  } else if (event.kind === "done") {
    completed = event;
    if (!comparison.hidden) renderEvidence();
  } else if (event.kind === "error") {
    setStatus(event.text + " Check the server configuration, then run again.", "unconfirmed");
    completed = event;
  }
}

run.addEventListener("click", async () => {
  const runLabel = run.querySelector("span");
  run.disabled = true;
  runLabel.textContent = "Processing…";
  checks.clear();
  completed = evidenceTrigger = initialMissing = null;
  comparison.hidden = findings.hidden = firstCheck.hidden = true;
  compareButton.setAttribute("aria-expanded", "false");
  findings.replaceChildren();
  firstCheck.replaceChildren();
  decisionStatus.textContent = "";
  for (const [source, row] of rows) {
    mark(source, "Pending");
    row.querySelector(".draft-amount").textContent = "—";
  }
  setStatus("Processing invoices");
  report.textContent = "Waiting for the agent report";
  reportAvailability.textContent = "Waiting for report";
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
    setStatus("Unconfirmed. The live run did not finish. Check the connection, then run again.", "unconfirmed");
  } finally {
    if (reportAvailability.textContent === "Waiting for report") reportAvailability.textContent = "No report received";
    run.disabled = false;
    runLabel.textContent = "Run again";
  }
});
