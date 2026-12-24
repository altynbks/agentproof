import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";
import { CSS3DObject, CSS3DRenderer } from "./vendor/CSS3DRenderer.js";
import { OrthographicCamera, Scene } from "three";
import { annotate } from "./vendor/rough-notation.esm.js";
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
const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const saved = new Map();
const checks = new Map();
let selectedEvidence;
let completed;
let note;

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
const pdfs = new Map();

function preview(source, canvas) {
  const url = new URL("./demo/" + encodeURIComponent(source), import.meta.url);
  canvas.closest("a").href = url.href;
  canvas.dataset.source = source;
  if (!pdfs.has(source)) pdfs.set(source, getDocument({ url: url.href }).promise.then((pdf) => pdf.getPage(1)));
  return pdfs.get(source).then(async (page) => {
    const viewport = page.getViewport({ scale: 1 });
    const image = document.createElement("canvas");
    image.width = viewport.width;
    image.height = viewport.height;
    await page.render({ canvasContext: image.getContext("2d"), viewport }).promise;
    if (canvas.dataset.source !== source) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
  }).catch((error) => { console.warn("PDF preview unavailable", error); status.textContent = "PDF preview unavailable. Open the source PDF directly."; });
}

const sourceCanvas = document.querySelector("#pdf-page");
select.addEventListener("change", () => preview(select.value, sourceCanvas));
preview(select.value, sourceCanvas);

function tally() {
  count.update(saved.size);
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
  const issues = new Map((check?.issues ?? []).map((issue) => [issue.field, issue]));
  comparison.hidden = false;
  document.querySelector("#invoice-id").textContent = invoice.invoice_number;
  preview(source, document.querySelector("#detail-page"));
  note?.remove();
  const body = document.querySelector("#fields");
  body.replaceChildren();
  const hasDraft = saved.has(source) && check?.state !== "missing";
  for (const [field, label] of Object.entries({
    supplier: "Supplier", invoice_number: "Invoice", amount_cents: "Amount · USD", po_number: "PO",
  })) {
    const issue = issues.get(field);
    const values = [invoice[field], check?.register?.[field] ?? null, check?.order?.[field] ?? null];
    const row = body.insertRow();
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    values.forEach((value, index) => {
      const cell = row.insertCell();
      const span = document.createElement("span");
      span.textContent = value == null ? (index === 1 && !hasDraft ? "No draft" : "—")
        : field === "amount_cents" ? money.format(value / 100) : String(value);
      cell.append(span);
      if (index === 1 && (issue || check?.state === "missing")) span.className = "absent";
    });
  }
  const target = body.querySelector(".absent") ?? (check?.state === "passed" ? body.querySelector("td") : null);
  if (target) {
    const failed = target.classList.contains("absent");
    note = annotate(target, { type: failed ? "circle" : "underline", color: failed ? "#a52d29" : "#246344",
      animate: false, iterations: 1 });
    note.show();
  }
}

for (const button of document.querySelectorAll("[data-inspect]")) {
  button.addEventListener("click", () => compare(button.dataset.inspect));
}

const toggle = document.querySelector("#table-toggle");
toggle.addEventListener("click", () => {
  const state = reducedMotion.matches ? null : Flip.getState(".register tr");
  const enabled = document.body.classList.toggle("table-mode");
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
    link.textContent = invoices.get(item.source_file).supplier;
    link.onclick = () => compare(item.source_file);
    row.append(link);
    for (const [label, action] of [["Approve", "approved"], ["Reject", "rejected"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.onclick = async () => {
        if (!completed) return;
        const path = [completed.run, completed.batch, item.source_file, action].map(encodeURIComponent).join("/");
        try {
          const response = await fetch("design-preview/" + path + "?evidence=" + encodeURIComponent(item.evidence),
            { method: "POST" });
          if (!response.ok) throw new Error();
          const updated = await response.json();
          await applyCheck(updated, false);
          status.textContent = updated.error || (updated.status === "confirmed" ? "Verified" : "Unconfirmed");
          status.classList.toggle("verified", updated.status === "confirmed");
        } catch {
          status.textContent = "Unconfirmed. Review decision unavailable.";
          status.classList.remove("verified");
        }
      };
      row.append(button);
    }
    items.append(row);
  }
  tray.hidden = !items.childElementCount;
}

async function applyCheck(result, dramatic) {
  for (const item of result.documents) {
    const source = item.source_file;
    checks.set(source, item);
    const missing = item.state === "missing";
    mark(source, missing ? "Missing" : item.state === "passed" ? "Checked" :
      item.state === "review" ? "Needs review" : item.state, missing ? "missing" : item.state === "passed" ? "checked" : "");
    if (missing) {
      const focusedRow = rows.get(source);
      compare(source);
      status.textContent = "Unconfirmed · Register entry missing";
      firstCheck.textContent = "First check found no entry for " + invoices.get(source).invoice_number + ".";
      firstCheck.hidden = false;
      if (dramatic && !reducedMotion.matches && !document.body.classList.contains("table-mode")) {
        await gsap.timeline().to(focusedRow, { scale: 1.025, duration: .22, ease: "power2.out" })
          .to(focusedRow, { scale: 1, duration: .25, delay: .75 });
      }
    }
  }
  if (selectedEvidence) compare(selectedEvidence);
  reviewList(result);
}

async function show(event) {
  if (event.kind === "saved") {
    select.value = event.source;
    await preview(event.source, sourceCanvas);
    await flight(event.source);
    saved.set(event.source, event.amount);
    const amount = document.createElement("number-flow");
    amount.format = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    rows.get(event.source).querySelector(".money").replaceChildren(amount);
    amount.update(event.amount / 100);
    mark(event.source, "Saved");
    tally();
  } else if (event.kind === "report") {
    report.textContent = event.text;
    status.textContent = "Checking the register";
  } else if (event.kind === "check") {
    await applyCheck(event.result, true);
  } else if (event.kind === "retry") {
    status.textContent = "Retrying " + invoices.get(event.source).invoice_number;
  } else if (event.kind === "handoff") {
    mark(event.source, "Needs review");
  } else if (event.kind === "done") {
    completed = event;
    status.textContent = event.status === "confirmed" ? "Verified" : "Unconfirmed";
    status.classList.toggle("verified", event.status === "confirmed");
  } else if (event.kind === "error") {
    status.textContent = event.text;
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
    status.textContent = "Unconfirmed. The live run did not finish.";
  } finally {
    run.disabled = false;
  }
});
tally();
