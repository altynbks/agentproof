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
  ctx.filter = "blur(9px)";
  ctx.fillStyle = "#070f18bb";
  ctx.beginPath();
  ctx.roundRect(20, 17, 88, 94, 12);
  ctx.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(309, 405), new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(2, 0.2, 7);
  scene.add(shadow);
}

function lightStudio(scene) {
  const key = new THREE.DirectionalLight("#fff7ef", 2.35);
  key.position.set(-285, 560, -195);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -230, right: 230, top: 240, bottom: -240, near: 100, far: 950,
  });
  key.shadow.normalBias = 0.5;
  key.shadow.radius = 7;
  key.shadow.blurSamples = 12;
  const rim = new THREE.DirectionalLight("#dbe7f4", 0.82);
  rim.position.set(270, 190, 220);
  scene.add(key, rim, new THREE.HemisphereLight("#f4f7fb", "#8091a1", 1.5));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), new THREE.ShadowMaterial({ opacity: 0.32 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  contactShadow(scene);
}

function buildHolder(scene, sheetCount) {
  const graphite = new THREE.MeshStandardMaterial({ color: "#454d56", metalness: 0.26, roughness: 0.74 });
  const bevel = new THREE.MeshStandardMaterial({ color: "#717a84", metalness: 0.48, roughness: 0.52 });
  const aluminum = new THREE.MeshStandardMaterial({ color: "#b4bdc5", metalness: 0.44, roughness: 0.52 });
  const foot = new THREE.MeshStandardMaterial({ color: "#222932", roughness: 0.96 });
  const paper = ["#f3efe7", "#ede8dd"].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.98 }));
  const paperEdge = new THREE.MeshStandardMaterial({ color: "#ddd7cb", roughness: 1 });
  plate(scene, 215, 306, 0.75, 7, 0.24, foot, 0.35);
  plate(scene, 229, 323, 2.85, 6, 0.58, [graphite, bevel], 1.3);

  let sheet;
  for (let i = 0; i < sheetCount; i++) {
    const offset = sheetCount - i - 1;
    const pivot = new THREE.Group();
    pivot.position.set(-5 - offset * 0.4, 4.76 + i * 0.21, -132 + offset * 1.55);
    pivot.rotation.y = offset * 0.019 - 0.025;
    scene.add(pivot);
    sheet = new THREE.Group();
    sheet.position.z = 139.5;
    pivot.add(sheet);
    // The free edges fan out from the spring while the sheet thickness stays constant.
    const leaf = plate(sheet, 216, 279, 0.16, 0.28, 0.023, [paper[i % paper.length], paperEdge], 0);
    leaf.receiveShadow = false;
  }
  const pageMaterial = new THREE.MeshBasicMaterial({
    color: "#fffefa", toneMapped: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const page = new THREE.Mesh(new THREE.PlaneGeometry(215.9, 278.9), pageMaterial);
  page.rotation.x = -Math.PI / 2;
  page.position.y = 0.2;
  sheet.add(page);

  const mount = plate(scene, 93, 10, 2, 2, 0.38, aluminum, 4.5);
  mount.position.set(-5, 4.5, -147);
  // The folded spring is anchored at the head and presses on the paper margin.
  const spring = new THREE.Shape();
  spring.moveTo(-152, 6.8);
  spring.lineTo(-149, 12.1);
  spring.quadraticCurveTo(-148, 13.4, -145, 13.4);
  spring.lineTo(-133, 12.2);
  spring.quadraticCurveTo(-129, 11.7, -127, 9.6);
  spring.lineTo(-123, 6.6);
  spring.quadraticCurveTo(-124, 5.8, -125, 6.1);
  spring.lineTo(-131, 9.8);
  spring.lineTo(-147, 11.5);
  spring.lineTo(-150, 6.8);
  spring.closePath();
  const clip = extrusion(spring, 86, 0.4, aluminum, scene);
  clip.rotation.y = -Math.PI / 2;
  clip.position.x = 38;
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
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 420, 1160);
  camera.position.set(203, 644, 476);
  camera.lookAt(5, 8, 1);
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
    const halfHeight = Math.max(166, 191 / aspect);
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
