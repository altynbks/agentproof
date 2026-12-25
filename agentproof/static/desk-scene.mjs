import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "./vendor/CSS3DRenderer.js";

// World units are shared with the CSS3D objects at one unit per CSS pixel.
const incoming = { x: -530, z: -4, width: 344, depth: 520 };
const review = { x: 573, z: 120, width: 230, depth: 275 };
const book = { x: 46, z: -12, width: 738, depth: 590 };

function matte(color, options) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.86, ...options });
}

function slab(parent, width, depth, height, radius, material, x, y, z) {
  const w = width / 2;
  const d = depth / 2;
  const outline = new THREE.Shape();
  outline.moveTo(-w + radius, -d);
  outline.lineTo(w - radius, -d);
  outline.quadraticCurveTo(w, -d, w, -d + radius);
  outline.lineTo(w, d - radius);
  outline.quadraticCurveTo(w, d, w - radius, d);
  outline.lineTo(-w + radius, d);
  outline.quadraticCurveTo(-w, d, -w, d - radius);
  outline.lineTo(-w, -d + radius);
  outline.quadraticCurveTo(-w, -d, -w + radius, -d);
  const bevel = Math.min(1.8, height / 3);
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, {
    depth: height, steps: 1, curveSegments: 6, bevelSize: bevel,
    bevelThickness: bevel, bevelSegments: 2,
  }), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function worktopTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(1024, 1024);
  let seed = 371;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = (i / 4) % 1024;
    const y = Math.floor(i / 4096);
    const pores = (seed / 4294967296 - 0.5) * 13;
    const grain = 2 * Math.sin(y * 0.12 + 0.8 * Math.sin(x * 0.02))
      + 2 * Math.sin(x * 0.019 + y * 0.027);
    const daylight = 16 * Math.exp(-(((x - 265) / 380) ** 2 + ((y - 240) / 380) ** 2));
    const variation = pores + grain + daylight;
    pixels.data[i] = 205 + variation;
    pixels.data[i + 1] = 191 + variation;
    pixels.data[i + 2] = 169 + variation;
    pixels.data[i + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function contactShadow(scene, width, depth, x, z) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  // A feathered rectangle keeps the contact dark along the full object edge.
  context.filter = "blur(11px)";
  context.fillStyle = "#332619ad";
  context.fillRect(17, 17, 94, 94);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width + 108, depth + 138), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x + 8, 0.3, z + 13);
  scene.add(mesh);
}

function tray(scene, { x, z, width, depth }) {
  const enamel = matte("#3b4c56", { roughness: 0.58 });
  const liner = matte("#273944");
  contactShadow(scene, width, depth, x, z);
  const body = new THREE.Group();
  body.position.set(x, 0, z);
  scene.add(body);
  slab(body, width, depth, 10, 12, enamel, 0, 3, 0);
  slab(body, width - 24, depth - 24, 1.2, 5, liner, 0, 14, 0);
  for (const side of [-1, 1]) {
    const wall = slab(body, 11, depth - 18, 31, 4, enamel, side * (width / 2 - 7), 9, 0);
    wall.receiveShadow = false;
    slab(body, width - 18, 10, side === -1 ? 32 : 13, 4, enamel, 0, 9, side * (depth / 2 - 7));
  }
  return body;
}

function paperClip(parent) {
  const points = [
    [-10, 32], [-10, -19], [-8, -26], [-2, -29], [4, -26], [7, -20], [7, 18],
    [5, 23], [1, 25], [-3, 22], [-4, 17], [-4, -16],
  ];
  const wire = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const clip = new THREE.Mesh(new THREE.TubeGeometry(wire, 48, 1.35, 7), matte("#adb5b7", {
    roughness: 0.31, metalness: 0.42,
  }));
  clip.position.set(-123, 29, -160);
  clip.rotation.y = -0.17;
  clip.castShadow = true;
  parent.add(clip);
}

function buildDesk(scene) {
  const worktop = new THREE.Mesh(new THREE.PlaneGeometry(2900, 2300), matte("#ffffff", {
    map: worktopTexture(),
  }));
  worktop.rotation.x = -Math.PI / 2;
  worktop.receiveShadow = true;
  scene.add(worktop);

  const sky = new THREE.HemisphereLight("#fff8ed", "#b6ac98", 1.65);
  const daylight = new THREE.DirectionalLight("#fff1dc", 2.05);
  daylight.position.set(-570, 840, -460);
  daylight.castShadow = true;
  Object.assign(daylight.shadow.camera, {
    left: -850, right: 850, top: 740, bottom: -690, near: 10, far: 2100,
  });
  daylight.shadow.mapSize.set(2048, 2048);
  daylight.shadow.normalBias = 0.75;
  daylight.shadow.radius = 4;
  scene.add(sky, daylight);

  const sourceTray = tray(scene, incoming);
  tray(scene, review);

  const paper = ["#f5f0e4", "#e4dfd2", "#fffaf0"].map((color) => matte(color));
  for (let i = 0; i < 7; i++) {
    const sheet = slab(sourceTray, 254, 329, 1.42, 1.2, paper[i % paper.length],
      Math.sin(i * 2.5) * 5, 16 + i * 1.65, -28 + Math.cos(i * 2.1) * 4);
    sheet.rotation.z = Math.sin(i * 1.8) * 0.027;
  }
  paperClip(sourceTray);

  contactShadow(scene, book.width, book.depth, book.x, book.z);
  const binding = matte("#263744", { roughness: 0.72 });
  slab(scene, book.width + 12, book.depth + 11, 9, 8, binding, book.x, 3, book.z);
  const seam = -55;
  const leaves = [{ center: -190, width: 270 }, { center: 180, width: 470 }];
  for (const { center, width } of leaves) {
    for (let i = 0; i < 8; i++) {
      const offset = Math.sin(i * 2.4 + width) * 1.45;
      slab(scene, width - 4, book.depth - 15, 1.86, 2.5, paper[i % paper.length],
        center + offset, 12 + 1.72 * i, book.z + offset);
    }
  }
  slab(scene, 3, book.depth - 13, 1, 1, matte("#b6aa97"), seam, 24, book.z);
  slab(scene, 4, book.depth + 12, 8, 1.5, binding, seam, 5, book.z);
  const steel = matte("#929ea1", { roughness: 0.36, metalness: 0.38 });
  const ring = new THREE.TorusGeometry(10, 1.65, 8, 32);
  for (const z of [-195, -65, 65, 195]) {
    const loop = new THREE.Mesh(ring, steel);
    loop.position.set(seam, 26, book.z + z);
    loop.castShadow = true;
    scene.add(loop);
  }
}

export function mountDesk() {
  const stage = document.querySelector(".desk-stage");
  const geometry = stage.querySelector(".desk-geometry");
  const desktop = matchMedia("(min-width: 1040px)");
  const scene = new THREE.Scene();
  const cssScene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2500);
  const elevation = THREE.MathUtils.degToRad(32);
  camera.position.set(-112, 1300 * Math.cos(elevation), 1300 * Math.sin(elevation));
  camera.lookAt(8, 0, -12);
  const css = new CSS3DRenderer();
  css.domElement.className = "desk-surfaces";
  const surfaces = [
    [".source", incoming.x, 29, incoming.z],
    [".desk-summary", -190, 27, book.z],
    [".ledger", 180, 27, book.z],
    [".review-label", review.x, 16, review.z],
  ].map(([selector, x, y, z]) => {
    const element = document.querySelector(selector);
    const anchor = document.createComment(selector);
    element.before(anchor);
    return { element, anchor, x, y, z };
  });
  let renderer;
  let mounted = false;
  let unavailable = false;

  function render() {
    if (!mounted) return;
    const { clientWidth: width, clientHeight: height } = stage;
    const scale = Math.min(width / 1530, height / 615);
    camera.left = -width / (2 * scale);
    camera.right = -camera.left;
    camera.bottom = -height / (2 * scale);
    camera.top = -camera.bottom;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    css.setSize(width, height);
    renderer.render(scene, camera);
    css.render(cssScene, camera);
  }

  function unmount() {
    if (!mounted) return;
    mounted = false;
    cssScene.clear();
    for (const { anchor, element } of surfaces) {
      for (const property of ["position", "pointer-events", "transform", "user-select"]) {
        element.style.removeProperty(property);
      }
      element.removeAttribute("draggable");
      anchor.after(element);
    }
    stage.closest(".desk").classList.remove("has-scene");
  }

  function update() {
    if (unavailable || !desktop.matches || document.body.classList.contains("table-mode")) {
      unmount();
      return;
    }
    if (mounted) return;
    if (!renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
      } catch {
        unavailable = true;
        return;
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      geometry.append(renderer.domElement);
      stage.append(css.domElement);
      renderer.domElement.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        unavailable = true;
        unmount();
      });
      buildDesk(scene);
    }
    for (const { element, x, y, z } of surfaces) {
      const surface = new CSS3DObject(element);
      surface.position.set(x, y, z);
      surface.rotation.x = -Math.PI / 2;
      cssScene.add(surface);
    }
    mounted = true;
    stage.closest(".desk").classList.add("has-scene");
    render();
  }

  desktop.addEventListener("change", update);
  new ResizeObserver(render).observe(stage);
  update();
  return update;
}
