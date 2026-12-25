import * as THREE from "./vendor/three.module.js";

function roundedRect(width, height, radius) {
  const x = width / 2;
  const y = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y);
  shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius);
  shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y);
  shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius);
  shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

function extrusion(shape, depth, bevel, material, parent) {
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3,
    curveSegments: 10, steps: 1,
  }), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function plate(parent, width, depth, height, radius, bevel, material, y) {
  const mesh = extrusion(roundedRect(width, depth, radius), height, bevel, material, parent);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
}

function contactShadow(scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.filter = "blur(8px)";
  ctx.fillStyle = "#29251f70";
  ctx.beginPath();
  ctx.roundRect(20, 17, 88, 94, 12);
  ctx.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(320, 394), new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(4, 0.2, 10);
  scene.add(shadow);
}

function lightStudio(scene) {
  const key = new THREE.DirectionalLight("#fff5e8", 2.25);
  key.position.set(-290, 520, -190);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -230, right: 230, top: 240, bottom: -240, near: 100, far: 950,
  });
  key.shadow.normalBias = 0.5;
  key.shadow.radius = 5;
  key.shadow.blurSamples = 12;
  const rim = new THREE.DirectionalLight("#edf1fc", 0.7);
  rim.position.set(270, 160, -280);
  scene.add(key, rim, new THREE.HemisphereLight("#ffffff", "#aaa39a", 1.6));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), new THREE.ShadowMaterial({ opacity: 0.13 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  contactShadow(scene);
}

function buildHolder(scene, sheetCount) {
  const aluminum = new THREE.MeshStandardMaterial({ color: "#b3b5b5", metalness: 0.37, roughness: 0.48 });
  const inset = new THREE.MeshStandardMaterial({ color: "#878b8c", metalness: 0.22, roughness: 0.72 });
  const paper = new THREE.MeshStandardMaterial({ color: "#f4f1e9", roughness: 0.95 });
  plate(scene, 225, 282, 2.8, 14, 0.8, inset, 1);
  plate(scene, 236, 300, 7, 12, 1.35, aluminum, 5);

  // The two supporting cheeks taper toward the front of the dock.
  const cheek = new THREE.Shape();
  cheek.moveTo(-128, 11);
  cheek.lineTo(123, 11);
  cheek.lineTo(123, 17);
  cheek.lineTo(-128, 58);
  cheek.closePath();
  for (const x of [-106, 116]) {
    const support = extrusion(cheek, 10, 1.4, aluminum, scene);
    support.rotation.y = -Math.PI / 2;
    support.position.x = x;
  }

  const bed = new THREE.Group();
  bed.position.y = 39;
  bed.rotation.x = 0.16;
  scene.add(bed);
  plate(bed, 244, 316, 5, 10, 1.6, aluminum, 0);
  const pad = plate(bed, 219, 281, 0.9, 5, 0.35, inset, 6.7);
  pad.position.z = -7;

  let sheet;
  for (let i = 0; i < sheetCount; i++) {
    sheet = new THREE.Group();
    const offset = sheetCount - i - 1;
    sheet.position.set(offset * 1.7, 8 + i * 0.24, -6 - offset * 1.35);
    sheet.rotation.y = offset * 0.008;
    plate(sheet, 201, 260, 0.13, 0.32, 0.04, paper, 0);
    bed.add(sheet);
  }
  const pageMaterial = new THREE.MeshBasicMaterial({ color: "#fffefa", toneMapped: false });
  const page = new THREE.Mesh(new THREE.PlaneGeometry(201, 260), pageMaterial);
  page.rotation.x = -Math.PI / 2;
  page.position.y = 0.2;
  sheet.add(page);

  // An inset finger recess in the front retainer leaves the sheets graspable.
  const lip = new THREE.Shape();
  lip.moveTo(-113, 0);
  lip.lineTo(113, 0);
  lip.lineTo(113, 15);
  lip.lineTo(42, 15);
  lip.quadraticCurveTo(38, 15, 36, 11);
  lip.lineTo(33, 6);
  lip.quadraticCurveTo(32, 4, 27, 4);
  lip.lineTo(-27, 4);
  lip.quadraticCurveTo(-32, 4, -33, 6);
  lip.lineTo(-36, 11);
  lip.quadraticCurveTo(-38, 15, -42, 15);
  lip.lineTo(-113, 15);
  lip.closePath();
  const retainer = extrusion(lip, 10, 1.25, aluminum, bed);
  retainer.position.set(0, 5, 140);
  return pageMaterial;
}

export function mountDesk(stage, pdf) {
  const surface = document.createElement("canvas");
  surface.className = "holder-render";
  const context = surface.getContext("webgl2", { alpha: true, antialias: true });
  const sheetCount = Number(stage.dataset.sheetCount);
  if (!context || !sheetCount) return () => {};

  const renderer = new THREE.WebGLRenderer({ canvas: surface, context, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 1400);
  camera.position.set(230, 530, 560);
  camera.lookAt(0, 23, 0);
  lightStudio(scene);
  const page = buildHolder(scene, sheetCount);
  const texture = new THREE.CanvasTexture(pdf);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  stage.append(surface);

  let contextLost = false;
  function render() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (contextLost || !width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(175, 203 / aspect);
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.right = halfHeight * aspect;
    camera.left = -camera.right;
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
  new ResizeObserver(render).observe(stage);
  render();

  return (available) => {
    page.map = available ? texture : null;
    page.needsUpdate = true;
    texture.needsUpdate = available;
    render();
  };
}
