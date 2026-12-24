import { getDocument, GlobalWorkerOptions } from "./vendor/pdf.mjs";

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
const canvas = document.querySelector("#pdf-page");
const pdf = await getDocument(new URL("./demo/invoice-3.pdf", import.meta.url).href).promise;
const page = await pdf.getPage(1);
const viewport = page.getViewport({ scale: 1.1 });
canvas.width = viewport.width;
canvas.height = viewport.height;
await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
