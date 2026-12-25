import * as THREE from "./vendor/three.module.js";

// US Letter in millimetres. The backing is a sheet of fiberboard.
const PAPER = { width: 215.9, length: 279.4, thickness: 0.18 };
const BACKING = { width: 227, length: 289, thickness: 1.2 };

function sheet(parent, { width, length, thickness }, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, thickness, length), material);
  parent.add(mesh);
  return mesh;
}

function addContactShadow(scene) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(16 - x, x - 111, 0);
      const dy = Math.max(16 - y, y - 111, 0);
      const offset = (y * size + x) * 4;
      pixels.data.set([13, 20, 30, 135 * Math.exp(-(dx * dx + dy * dy) / 29)], offset);
    }
  }
  context.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(306, 386), new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(3, 0, 5);
  scene.add(shadow);
}

function buildStack(scene, count) {
  const stack = new THREE.Group();
  stack.rotation.y = -0.028;
  scene.add(stack);

  const fiberboard = new THREE.MeshStandardMaterial({ color: "#414448", roughness: 0.97 });
  const mattePaper = ["#e2dfd8", "#f1eee7"].map((color) =>
    new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  const backing = sheet(stack, BACKING, fiberboard);
  backing.position.set(-3, BACKING.thickness / 2 + 0.03, -3);

  for (let i = 0; i < count; i++) {
    const distance = count - 1 - i;
    const leaf = sheet(stack, PAPER, mattePaper[i % mattePaper.length]);
    leaf.position.set(-1.7 * distance, BACKING.thickness + PAPER.thickness * (i + 0.5), -1.35 * distance);
    leaf.rotation.y = distance * 0.007;
  }

  const pageMaterial = new THREE.MeshBasicMaterial({
    color: "#fffefa", toneMapped: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const page = new THREE.Mesh(new THREE.PlaneGeometry(PAPER.width, PAPER.length), pageMaterial);
  page.rotation.x = -Math.PI / 2;
  page.position.y = BACKING.thickness + PAPER.thickness * count + 0.06;
  stack.add(page);
  return pageMaterial;
}

export function mountDesk(stage, pdf) {
  const surface = document.createElement("canvas");
  surface.className = "holder-render";
  const count = Number(stage.dataset.sheetCount);
  const context = count && surface.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return () => {};

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: surface, context, alpha: true, antialias: true });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight("#fff8ed", 2.4);
  key.position.set(-270, 480, -180);
  scene.add(key, new THREE.HemisphereLight("#eef4ff", "#8994a2", 1.45));
  addContactShadow(scene);
  const page = buildStack(scene, Math.min(5, count));
  const texture = new THREE.CanvasTexture(pdf);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  const camera = new THREE.PerspectiveCamera(24, 1, 440, 1120);
  camera.position.set(14, 760, 165);
  const target = new THREE.Vector3(-2, 0, 3);
  camera.lookAt(target);
  const distance = camera.position.distanceTo(target);
  stage.append(surface);

  let contextLost = false;
  function render() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (contextLost || !width || !height) return;
    const aspect = width / height;
    const visibleHeight = Math.max(332, 266 / aspect);
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(visibleHeight / (2 * distance)));
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  }

  surface.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    contextLost = true;
    stage.classList.remove("has-webgl");
  });
  surface.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    stage.classList.add("has-webgl");
    render();
  });
  stage.classList.add("has-webgl");
  window.__app = { renderer };
  new ResizeObserver(render).observe(stage);
  return (available) => {
    page.map = available ? texture : null;
    page.needsUpdate = true;
    texture.needsUpdate = available;
    render();
  };
}
