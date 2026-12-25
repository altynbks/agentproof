import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";

const $ = (selector) => document.querySelector(selector);
const invoices = new Map(JSON.parse($("#desk-invoices").textContent).map((item) => [item.source, item]));
const rows = new Map([...document.querySelectorAll("[data-source]")].map((row) => [row.dataset.source, row]));
const checks = new Map();
const fields = ["supplier", "invoice_number", "amount_cents", "po_number"];
const fieldLabels = ["Supplier", "Invoice", "Amount (USD)", "Purchase order"];
const labels = {
  passed: "Verified", missing: "Missing draft", review: "Needs review", in_review: "In review",
  blocked: "Blocked", approved: "Approved", rejected: "Rejected",
};
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (cents) => cents == null ? "—" : money.format(cents / 100);
const display = (field, value) => value == null ? "—" : field === "amount_cents" ? amount(value) : String(value);
const canvas = $("#pdf-page");
const stage = canvas.parentElement;
const pdfs = new Map();
let selected = invoices.keys().next().value;
let completed;
let firstCheck;
let busy = false;
let confirming = false;

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;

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
  if (!source || canvas.dataset.source === source) return;
  const url = new URL("./demo/" + encodeURIComponent(source), import.meta.url).href;
  $("#pdf-link").href = url;
  $("#pdf-link").setAttribute("aria-label", "Open PDF for " + invoices.get(source).invoice_number + " in a new tab");
  canvas.dataset.source = source;
  canvas.hidden = true;
  $("#source-loading").hidden = false;
  $("#source-preview-error").hidden = true;
  stage.scrollTop = 0;
  if (!pdfs.has(source)) pdfs.set(source, drawPdf(url));
  try {
    const image = await pdfs.get(source);
    if (canvas.dataset.source !== source) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    canvas.hidden = false;
  } catch {
    pdfs.delete(source);
    if (canvas.dataset.source !== source) return;
    delete canvas.dataset.source;
    $("#source-preview-error").hidden = false;
  } finally {
    if (canvas.dataset.source === source || !canvas.dataset.source) $("#source-loading").hidden = true;
  }
}

function closeConfirmation() {
  confirming = false;
  $("#confirm-action").hidden = true;
}

function selectInvoice(source, focus = false) {
  if (!invoices.has(source)) return;
  selected = source;
  closeConfirmation();
  $("#decision-status").textContent = "";
  for (const [name, row] of rows) {
    row.classList.toggle("selected", name === source);
    row.querySelector(".inspect").setAttribute("aria-pressed", String(name === source));
  }
  $("#source-id").textContent = invoices.get(source).invoice_number;
  preview(source);
  renderCase();
  if (focus) rows.get(source).querySelector(".inspect").focus();
}

function canCorrect(check) {
  return Boolean(check && ["review", "in_review"].includes(check.state)
    && check.issues.length && check.issues.every((issue) => fields.includes(issue.field))
    && fields.every((field) => check.register?.[field] != null)
    && check.order?.supplier === invoices.get(selected).supplier
    && check.order?.amount_cents === invoices.get(selected).amount_cents);
}

function renderCase() {
  const invoice = invoices.get(selected);
  if (!invoice) {
    $("#case-supplier").textContent = "No source invoice";
    $("#case-actions").hidden = true;
    return;
  }
  const check = checks.get(selected);
  $("#case-supplier").textContent = invoice.supplier;
  $("#invoice-id").textContent = invoice.invoice_number;
  const reason = $("#case-reason");
  reason.hidden = !check || !["review", "in_review", "blocked"].includes(check.state);
  reason.textContent = check?.state === "in_review" ? "In review · Awaiting a manual decision"
    : (check?.issues ?? []).map((issue) => ({
      amount_cents: "Amount differs from the PDF", supplier: "Supplier differs from the PDF",
      invoice_number: "Invoice number differs from the PDF", po_number: "Purchase order differs from the PDF",
      order: "Purchase order not found", duplicate: "Duplicate invoice", PDF: "Source PDF unavailable",
      entry: "Register entry missing", "order.amount_cents": "Purchase order amount differs",
      "order.supplier": "Purchase order supplier differs",
    })[issue.field] ?? issue.field).join(" · ") || check?.reason || "";
  const body = $("#fields");
  body.replaceChildren();
  fields.forEach((field, index) => {
    const row = body.insertRow();
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = fieldLabels[index];
    row.append(heading);
    const values = [invoice[field], check?.register?.[field], check?.order?.[field]];
    values.forEach((value, column) => {
      const cell = row.insertCell();
      cell.textContent = display(field, value);
      if (field === "amount_cents" && column > 0 && value != null && value !== invoice[field]) {
        cell.classList.add("amount-mismatch");
      }
    });
  });
  const actionable = check && ["review", "in_review", "blocked"].includes(check.state);
  $("#case-actions").hidden = !actionable;
  $("#correct-draft").hidden = !canCorrect(check);
  $("#send-review").hidden = check?.state === "in_review";
  $("#correct-draft").disabled = $("#send-review").disabled = busy || !completed?.run;
  const history = check?.history ?? [];
  $("#action-history").hidden = !history.length;
  const list = $("#action-events");
  list.replaceChildren();
  for (const entry of history) {
    const item = document.createElement("li");
    const old = JSON.parse(entry.old_value);
    const next = JSON.parse(entry.new_value);
    const changes = fields.filter((field) => old[field] !== next[field])
      .map((field) => display(field, old[field]) + " → " + display(field, next[field]));
    if (entry.action === "sent_to_review") {
      changes.push("Amount " + amount(old.amount_cents) + " → " + amount(next.amount_cents));
    }
    if (old.case_state !== next.case_state) {
      changes.push((labels[old.case_state] ?? old.case_state) + " → " + (labels[next.case_state] ?? next.case_state));
    }
    item.textContent = entry.created_at + " UTC · " + entry.reason + (changes.length ? " · " + changes.join(" · ") : "");
    list.append(item);
  }
}

function setStatus(text, state = "") {
  const status = $("#run-status");
  status.textContent = text;
  status.classList.toggle("verified", state === "verified");
  status.classList.toggle("unconfirmed", state === "unconfirmed");
}

function updateSummary(result) {
  const docs = result.documents;
  const verified = docs.filter((item) => item.state === "passed").length;
  const counts = [verified + " verified"];
  for (const [state, label] of [["review", "needs review"], ["in_review", "in review"],
    ["blocked", "blocked"], ["missing", "missing draft"], ["approved", "approved"], ["rejected", "rejected"]]) {
    const count = docs.filter((item) => item.state === state).length;
    if (count || state === "review" && counts.length === 1 && docs.every((item) => item.state === "passed")) {
      counts.push(count + " " + label);
    }
  }
  $("#batch-counts").textContent = counts.join(" · ");
  const differences = docs.map((item) => {
    const source = invoices.get(item.source_file);
    const actual = item.register?.amount_cents;
    return source && actual != null ? Math.abs(actual - source.amount_cents) : 0;
  }).filter(Boolean);
  $("#batch-difference").hidden = !differences.length;
  $("#batch-difference").textContent = (differences.length > 1 ? "Largest difference" : "Difference")
    + " USD " + amount(Math.max(...differences));
}

function applyCheck(result, keepSelection = false) {
  setStatus(result.status === "confirmed" && !result.error ? "Confirmed" : "Unconfirmed",
    result.status === "confirmed" && !result.error ? "verified" : "unconfirmed");
  checks.clear();
  for (const item of result.documents) {
    checks.set(item.source_file, item);
    const row = rows.get(item.source_file);
    if (!row) continue;
    row.dataset.status = item.state;
    row.querySelector(".state-label").textContent = labels[item.state] ?? item.state;
    row.querySelector(".draft-amount").textContent = amount(item.register?.amount_cents);
  }
  if (result.error && !result.documents.length) {
    $("#batch-counts").textContent = "Register check unavailable";
    $("#batch-difference").hidden = true;
  } else {
    updateSummary(result);
  }
  const priority = (source) => ({ review: 0, blocked: 1, in_review: 1, missing: 2 }[checks.get(source)?.state] ?? 3);
  const ordered = [...rows.keys()].sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
  const tbody = $(".queue-table tbody");
  ordered.forEach((source) => tbody.append(rows.get(source)));
  const next = ordered[0];
  if (!keepSelection && next && priority(next) < 3 && priority(selected) === 3) selectInvoice(next);
  else renderCase();
}

function show(event) {
  if (event.kind === "report") {
    $("#report").textContent = event.text;
    $("#report-availability").textContent = "Report available";
    setStatus("Checking register");
  } else if (event.kind === "check") {
    if (!firstCheck) {
      firstCheck = event.result;
      const missing = firstCheck.documents.filter((item) => item.state === "missing");
      if (missing.length) {
        $("#first-check").hidden = false;
        $("#first-check-detail").textContent = missing.map((item) =>
          (invoices.get(item.source_file)?.invoice_number ?? item.source_file) + " · Missing draft").join(" · ");
      }
    }
    applyCheck(event.result);
  } else if (event.kind === "retry") {
    setStatus("Unconfirmed", "unconfirmed");
  } else if (event.kind === "done") {
    completed = event;
  } else if (event.kind === "error") {
    setStatus("Unconfirmed", "unconfirmed");
    $("#decision-status").textContent = event.text;
  }
}

for (const [source, row] of rows) {
  row.addEventListener("click", () => selectInvoice(source));
  row.querySelector(".inspect").addEventListener("keydown", (event) => {
    const ordered = [...document.querySelectorAll("[data-source]")].map((item) => item.dataset.source);
    const index = ordered.indexOf(source);
    const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: ordered.length - 1 }[event.key];
    if (next == null || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (ordered[next]) selectInvoice(ordered[next], true);
  });
}

$("#table-toggle").addEventListener("click", (event) => {
  const enabled = document.body.classList.toggle("table-mode");
  event.currentTarget.setAttribute("aria-pressed", String(enabled));
  event.currentTarget.querySelector("span").textContent = enabled ? "Desk view" : "Table view";
});

$("#correct-draft").addEventListener("click", () => {
  const check = checks.get(selected);
  if (!canCorrect(check) || busy) return;
  confirming = true;
  const old = check.register.amount_cents;
  const next = invoices.get(selected).amount_cents;
  const other = fields.filter((field) => field !== "amount_cents" && check.register[field] !== invoices.get(selected)[field])
    .map((field) => field + ": " + display(field, check.register[field]) + " → " + display(field, invoices.get(selected)[field]));
  $("#confirm-values").textContent = amount(old) + " → " + amount(next) + (other.length ? " · " + other.join(" · ") : "");
  $("#confirm-action").hidden = false;
  $("#confirm-correction").focus();
});
$("#cancel-correction").addEventListener("click", () => {
  closeConfirmation();
  $("#correct-draft").focus();
});

async function act(action) {
  const check = checks.get(selected);
  if (!check?.evidence || !completed?.run || busy) return;
  const source = selected;
  busy = true;
  closeConfirmation();
  renderCase();
  $("#decision-status").textContent = "Saving and rechecking the batch…";
  const path = [completed.run, completed.batch, source, "actions", action].map(encodeURIComponent).join("/");
  try {
    const response = await fetch("design-preview/" + path + "?evidence=" + encodeURIComponent(check.evidence), { method: "POST" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || "Action could not be saved.");
    applyCheck(result, true);
    $("#decision-status").textContent = action === "corrected" ? "Draft corrected. Batch checked again." : "Sent to manual review.";
  } catch (error) {
    $("#decision-status").textContent = error.message || "Action could not be saved. Run the batch again.";
    setStatus("Unconfirmed", "unconfirmed");
  } finally {
    busy = false;
    renderCase();
    if (!$("#correct-draft").hidden) $("#correct-draft").focus();
    else if (!$("#send-review").hidden) $("#send-review").focus();
  }
}
$("#confirm-correction").addEventListener("click", () => { if (confirming) act("corrected"); });
$("#send-review").addEventListener("click", () => act("sent_to_review"));

$("#run").addEventListener("click", async () => {
  const run = $("#run");
  run.disabled = true;
  busy = true;
  run.querySelector("span").textContent = "Processing…";
  checks.clear();
  completed = firstCheck = null;
  $("#first-check").hidden = true;
  $("#batch-difference").hidden = true;
  $("#batch-counts").textContent = "Checking invoices";
  $("#decision-status").textContent = "";
  closeConfirmation();
  for (const row of rows.values()) {
    delete row.dataset.status;
    row.querySelector(".state-label").textContent = "Pending";
    row.querySelector(".draft-amount").textContent = "—";
  }
  renderCase();
  setStatus("Processing invoices");
  $("#report").textContent = "Waiting for the agent report";
  $("#report-availability").textContent = "Waiting for report";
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
      for (const frame of frames) if (frame.startsWith("data: ")) show(JSON.parse(frame.slice(6)));
    }
    if (!completed) throw new Error();
  } catch {
    setStatus("Unconfirmed", "unconfirmed");
    $("#decision-status").textContent = "The run did not finish. Check the connection and run again.";
  } finally {
    busy = false;
    run.disabled = false;
    run.querySelector("span").textContent = "Run again";
    if ($("#report-availability").textContent === "Waiting for report") $("#report-availability").textContent = "No report received";
    renderCase();
  }
});

if (selected) selectInvoice(selected);
else renderCase();
