/* ================================================================
 * geometry-guide.js —— 「三维爱心与钻石」教学页
 *
 * 这个页面对应 geometry-guide.html：
 *   1) 爱心用隐式函数 + Marching Cubes 生成封闭等值面；
 *   2) 钻石用一圈边形环 + 参数点，直接拼接出切割刻面。
 * ================================================================ */

import * as THREE from 'three';
import { MarchingCubes } from '../vendor/MarchingCubes.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

/* ---------- 公共常量 ---------- */
const AXES_LENGTH = 1.3;
const AUTO_ROTATE_SPEED = 0.006;

// 通用工具
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const $ = (id) => document.getElementById(id);

/* ================================================================
 * 三维爱心：三种常见建模方式
 *
 * 1) implicit：隐式函数 + Marching Cubes
 * 2) extrude：经典 2D 参数曲线 + ExtrudeGeometry
 * 3) plump：显式参数化曲面，按 u/v 采样生成一个饱满圆鼓的立体爱心
 * ================================================================ */

function implicitHeartField(x, y, z) {
  const base = x * x + 2.25 * y * y + z * z - 1;
  return base * base * base - x * x * z * z * z - 0.1125 * y * y * z * z * z;
}

function createHeartMaterial(method, wireframe) {
  const options = {
    implicit: {
      color: 0xff557a,
      roughness: 0.18,
      transmission: 0.32,
      thickness: 0.9,
      opacity: 0.88,
    },
    extrude: {
      color: 0xff6287,
      roughness: 0.25,
      transmission: 0.0,
      thickness: 0.0,
      opacity: 0.92,
    },
    plump: {
      color: 0xff3f6c,
      roughness: 0.12,
      transmission: 0.52,
      thickness: 1.1,
      opacity: 0.82,
    },
  };
  const cfg = options[method] || options.implicit;
  const material = new THREE.MeshPhysicalMaterial({
    color: cfg.color,
    metalness: 0,
    roughness: cfg.roughness,
    transmission: cfg.transmission,
    thickness: cfg.thickness,
    ior: 1.55,
    transparent: true,
    opacity: cfg.opacity,
    clearcoat: 1,
    clearcoatRoughness: 0.18,
    sheen: 1.1,
    sheenColor: new THREE.Color(0xff93b7),
    side: THREE.DoubleSide,
  });
  material.wireframe = !!wireframe;
  return material;
}

function normalizeMesh(mesh, targetRadius) {
  const geo = mesh.geometry;
  geo.center();
  geo.computeBoundingSphere();
  const scale = targetRadius / Math.max(0.001, geo.boundingSphere.radius);
  mesh.scale.setScalar(scale);
  return mesh;
}

/* ---------- 1. 隐式方程 + Marching Cubes ---------- */
function buildImplicitHeartMesh(resolution, wireframe) {
  const material = createHeartMaterial('implicit', wireframe);
  const mc = new MarchingCubes(resolution, material, false, false, 260000);

  const half = resolution / 2;
  const ax = 0.62; // 左右宽度
  const ay = 0.58; // 厚度
  const az = 0.72; // 上下高度

  // 隐式公式：x 左右，y 厚度，z 上下
  for (let zi = 0; zi < resolution; zi++) {
    const fz = (zi - half) / half;
    for (let yi = 0; yi < resolution; yi++) {
      const fy = (yi - half) / half;
      const row = zi * resolution * resolution + yi * resolution;
      for (let xi = 0; xi < resolution; xi++) {
        const fx = (xi - half) / half;
        mc.field[row + xi] = implicitHeartField(fx / ax, fz / az, fy / ay);
      }
    }
  }

  mc.isolation = 0;
  mc.update();
  return normalizeMesh(mc, 1.55);
}

/* ---------- 2. 经典 2D 轮廓 + 挤出 ---------- */
function classicHeartOutlinePoints(segments = 120) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y =
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t);
    points.push(new THREE.Vector2(x, y));
  }
  return points;
}

function buildExtrudedHeartMesh(resolution, wireframe) {
  const curveSegments = Math.max(48, Math.round(resolution * 2));
  const shape = new THREE.Shape(classicHeartOutlinePoints(curveSegments));
  const geometry = new THREE.ExtrudeGeometry(
    shape,
    {
      depth: 3.9,
      steps: 1,
      bevelEnabled: true,
      bevelThickness: 3.5,
      bevelSize: 4.0,
      bevelSegments: 14,
      curveSegments,
    }
  );
  geometry.computeVertexNormals();
  const material = createHeartMaterial('extrude', wireframe);
  const mesh = new THREE.Mesh(geometry, material);
  return normalizeMesh(mesh, 1.55);
}

/* ---------- 3. 参数化鼓面：u=厚度弧线，v=心形轮廓 ---------- */
function buildPlumpHeartMesh(resolution, wireframe) {
  const U = Math.max(48, Math.round(resolution * 1.2));
  const V = Math.max(64, Math.round(resolution * 1.6));
  const Z_SCALE = 11.0;
  const FULLNESS = 0.72;         // 截面饱满指数
  const ROUND_BLEND = 0.25;      // 心形与椭圆混合
  const ROUNDNESS = 0.5;

  const positions = new Float32Array((U + 1) * (V + 1) * 3);
  const indices = [];
  let p = 0;

  for (let i = 0; i <= U; i++) {
    const u = (i / U) * Math.PI;
    const su = Math.pow(Math.sin(u), FULLNESS);
    const cu = Math.cos(u);
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * Math.PI * 2;

      // 经典心形轮廓
      const hx = 15 * Math.sin(v) - 4 * Math.sin(3 * v);
      const hy =
        15 * Math.cos(v) -
        5 * Math.cos(2 * v) -
        2 * Math.cos(3 * v) -
        Math.cos(4 * v);

      // 同参数近似椭圆，用来把凹陷和尖角微微柔化
      const ex = 19 * Math.sin(v);
      const ey = -3.5 + 15.5 * Math.cos(v);

      const ox = hx + (ex - hx) * ROUND_BLEND * (0.5 + ROUNDNESS);
      const oy = hy + (ey - hy) * ROUND_BLEND * (0.5 + ROUNDNESS);

      positions[p++] = su * ox;
      positions[p++] = su * oy;
      positions[p++] = Z_SCALE * cu;
    }
  }

  for (let i = 0; i < U; i++) {
    for (let j = 0; j < V; j++) {
      const a = i * (V + 1) + j;
      const b = a + V + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = createHeartMaterial('plump', wireframe);
  const mesh = new THREE.Mesh(geometry, material);
  return normalizeMesh(mesh, 1.62);
}

function buildHeartMesh(method, resolution, wireframe) {
  if (method === 'extrude') return buildExtrudedHeartMesh(resolution, wireframe);
  if (method === 'plump') return buildPlumpHeartMesh(resolution, wireframe);
  return buildImplicitHeartMesh(resolution, wireframe);
}

/* ---------- 钻石显式刻面 ----------
 * 用四个关键环：腰围上环、腰围下环、台面环、尖底点。
 * 公式对应页面的 “钻石构建” 卡片。
 */
function buildDiamondInfo(facetCount) {
  const N = Math.max(4, Math.ceil(facetCount));
  const R = 1.0;       // 腰围半径
  const tau = 0.58;    // 台面半径比例
  const hCrown = 0.35; // 冠部高度
  const hGirdle = 0.045;// 腰围厚度
  const hPavilion = 0.95; // 亭部深度
  const tableR = R * tau;

  const ring = (radius, y) => {
    const points = [];
    for (let i = 0; i < N; i++) {
      const theta = ((i + 0.5) / N) * Math.PI * 2;
      points.push(new THREE.Vector3(
        Math.cos(theta) * radius,
        y,
        Math.sin(theta) * radius
      ));
    }
    return points;
  };

  const girdleTop = ring(R, 0);
  const girdleBottom = ring(R, -hGirdle);
  const tableRing = ring(tableR, hCrown);
  const tableCenter = new THREE.Vector3(0, hCrown, 0);
  const culet = new THREE.Vector3(0, -hGirdle - hPavilion, 0);

  return {
    N, R, tableR, hCrown, hGirdle, hPavilion,
    girdleTop, girdleBottom, tableRing, tableCenter, culet,
  };
}

function buildDiamondMesh(info, wireframe) {
  const positions = [];
  const tri = (a, b, c) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const N = info.N;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const gt0 = info.girdleTop[i];
    const gt1 = info.girdleTop[j];
    const gb0 = info.girdleBottom[i];
    const gb1 = info.girdleBottom[j];
    const tb0 = info.tableRing[i];
    const tb1 = info.tableRing[j];

    // 冠部
    tri(gt0, gt1, tb1);
    tri(gt0, tb1, tb0);
    // 腰围
    tri(gt0, gb0, gb1);
    tri(gt0, gb1, gt1);
    // 亭部
    tri(gb0, gb1, info.culet);
    // 台面
    tri(info.tableCenter, tb1, tb0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0,
    transmission: 0.97,
    thickness: 1.4,
    ior: 2.42,
    dispersion: 0.05,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1,
    clearcoatRoughness: 0,
    envMapIntensity: 2.2,
    specularIntensity: 1.3,
    iridescence: 0.12,
    iridescenceIOR: 1.6,
    flatShading: true,
    side: THREE.DoubleSide,
    wireframe: !!wireframe,
  });

  return new THREE.Mesh(geometry, material);
}

/* ---------- 钻石线框：手动画出几何结构 ----------
 * 不是任意的辅助线，而是按公式画出来的三圈环与拼接边。
 */
function buildDiamondOutline(info) {
  const points = [];
  const pushSegment = (a, b) => {
    points.push(a.clone(), b.clone());
  };
  const pushLoop = (arr) => {
    const n = arr.length;
    for (let i = 0; i < n; i++) pushSegment(arr[i], arr[(i + 1) % n]);
  };

  pushLoop(info.girdleTop);
  pushLoop(info.girdleBottom);
  pushLoop(info.tableRing);

  for (let i = 0; i < info.N; i++) {
    const j = (i + 1) % info.N;
    pushSegment(info.girdleTop[i], info.girdleBottom[i]); // 腰围竖边
    pushSegment(info.tableRing[i], info.tableCenter);     // 台面辐条
    pushSegment(info.girdleBottom[i], info.culet);       // 亭部辐条
    pushSegment(info.girdleTop[i], info.tableRing[i]);    // 冠部边
    pushSegment(info.tableRing[i], info.girdleTop[j]);    // 冠部边
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0xffcdea,
    transparent: true,
    opacity: 0.72,
  });
  material.wireframe = false;
  return new THREE.LineSegments(geometry, material);
}

/* ---------- 一个通用的 3D 舞台 ---------- */
function createStage(container, opts) {
  const size = {
    width: container.clientWidth || 1,
    height: container.clientHeight || 1,
  };

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(size.width, size.height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.style.cursor = 'grab';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const group = opts && opts.group || new THREE.Group();
  scene.add(group);

  // 增加环境光照，让钻石的刻面更有折射层次感
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  envScene.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    40,
    size.width / Math.max(1, size.height),
    0.1,
    100
  );
  let cameraDistance = opts && opts.cameraDistance || 4.3;
  camera.position.set(0, 0.38, cameraDistance);
  camera.lookAt(0, 0, 0);

  // 光照
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(2.2, 2.8, 2.2);
  const fillLight = new THREE.DirectionalLight(0xff9ab8, 1.2);
  fillLight.position.set(-2.6, 1.4, -1.4);
  const backLight = new THREE.DirectionalLight(0xffffff, 0.6);
  backLight.position.set(-0.4, 2.6, -3.2);
  const rimLight = new THREE.PointLight(0xff7aa2, 0.9, 12);
  rimLight.position.set(-1.5, 0.4, 3.0);

  scene.add(keyLight, fillLight, backLight, rimLight);

  // 坐标轴
  const axes = new THREE.AxesHelper(AXES_LENGTH);
  axes.visible = true;
  scene.add(axes);

  // 交互
  const drag = { active: false, x: 0, y: 0 };
  const rotation = new THREE.Euler(-0.12, 0.45, 0, 'YXZ');

  const onPointerDown = (event) => {
    drag.active = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    container.style.cursor = 'grabbing';
    try { container.setPointerCapture(event.pointerId); } catch { /* noop */ }
  };
  const onPointerMove = (event) => {
    if (!drag.active) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    rotation.y += dx * 0.008;
    rotation.x = clamp(rotation.x + dy * 0.006, -0.6, 0.6);
  };
  const onPointerUp = () => {
    drag.active = false;
    container.style.cursor = 'grab';
  };
  const onWheel = (event) => {
    event.preventDefault();
    cameraDistance = clamp(cameraDistance * (1 + event.deltaY * 0.001), 2.5, 10.0);
  };

  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerup', onPointerUp);
  container.addEventListener('pointercancel', onPointerUp);
  container.addEventListener('wheel', onWheel, { passive: false });

  // 自适应尺寸
  const resize = () => {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    if (width === size.width && height === size.height) return;
    size.width = width;
    size.height = height;
    renderer.setSize(width, height);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  // 动画
  let autoAngle = 0;
  const animate = () => {
    if (opts && opts.autoRotate) autoAngle += AUTO_ROTATE_SPEED;
    group.rotation.copy(rotation);
    group.rotation.y += autoAngle;
    if (opts && opts.onCreate) opts.onCreate(group, autoAngle);
    camera.position.set(0, 0.38, cameraDistance);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(animate);

  return {
    renderer,
    scene,
    camera,
    container,
    group,
    axes,
    dispose,
  };

  function dispose() {
    observer.disconnect();
    renderer.setAnimationLoop(null);
    renderer.dispose();
  }
}

/* ---------- 主流程 ---------- */

// 1. 三维爱心：三种可切换建模方式
const heartStage = new THREE.Group();
const heartScene = createStage($('heartStage'), {
  group: heartStage,
  autoRotate: true,
  cameraDistance: 8.1,
});

const HEART_METHODS = {
  implicit: {
    name: '隐式曲面 · Marching Cubes',
    sliderName: '体素分辨率',
    value: (res) => `${res}³`,
    note: '隐式曲面把三维空间标成一个函数值场，爱心就是 <em>f = 0</em> 的等值面；Marching Cubes 用来把这张面提取成三角形网格。',
    reveal: '<b>当前</b>隐式曲面<br />Marching Cubes<br />等值面提取',
  },
  extrude: {
    name: '轮廓挤出 · ExtrudeGeometry',
    sliderName: '轮廓分段',
    value: (res) => `${Math.round(res * 2)}段`,
    note: '先由经典 2D 心形参数曲线生成轮廓，再把轮廓沿三维方向拉伸，并加上倒角，得到一颗有厚度、边缘柔和的立体爱心。',
    reveal: '<b>当前</b>轮廓挤出<br />2D 参数曲线<br />Extrude + Bevel',
  },
  plump: {
    name: '参数化鼓面 · Parametric Surface',
    sliderName: '经纬分段',
    value: (res) => `${Math.max(48, Math.round(res * 1.2))}×${Math.max(64, Math.round(res * 1.6))}`,
    note: '用 <em>u</em> 控制鼓起程度、<em>v</em> 扫出心形轮廓，直接构造一个闭合参数面，得到一颗饱满立体感的爱心。',
    reveal: '<b>当前</b>参数化鼓面<br />u / v 网格采样<br />平滑曲率',
  },
};

let currentHeartMode = 'implicit';
let currentHeartResolution = parseInt(String($('heartResSlider').value), 10) || 72;

function disposeChildren(group) {
  while (group.children.length) {
    const child = group.children.pop();
    if (child.geometry && child.geometry.dispose) child.geometry.dispose();
    if (child.material && child.material.dispose) child.material.dispose();
  }
}

function replaceHeart(mode, resolution, wireframe) {
  disposeChildren(heartStage);
  heartStage.add(buildHeartMesh(mode, resolution, wireframe));
}

function setHeartUI(rebuild = true) {
  const cfg = HEART_METHODS[currentHeartMode] || HEART_METHODS.implicit;
  const resolution = parseInt(String($('heartResSlider').value), 10) || 72;
  currentHeartResolution = resolution;
  $('heartResName').textContent = cfg.sliderName;
  $('heartResValue').textContent = cfg.value(resolution);
  if (rebuild) replaceHeart(currentHeartMode, resolution, $('heartWireframe').checked);
}

function setHeartMethod(mode) {
  if (!HEART_METHODS[mode] || mode === currentHeartMode) return;
  currentHeartMode = mode;
  const cfg = HEART_METHODS[mode];
  document.querySelectorAll('[data-heart-mode]').forEach((btn) => {
    const active = btn.dataset.heartMode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-heart-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.heartPanel !== mode;
  });
  $('heartMethodNote').innerHTML = cfg.note;
  $('heartReveal').innerHTML = cfg.reveal;
  setHeartUI(true);
}

document.querySelectorAll('[data-heart-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setHeartMethod(btn.dataset.heartMode));
});
$('heartResSlider').addEventListener('input', () => {
  const cfg = HEART_METHODS[currentHeartMode];
  const res = parseInt(String($('heartResSlider').value), 10) || 72;
  $('heartResName').textContent = cfg.sliderName;
  $('heartResValue').textContent = cfg.value(res);
});
$('heartResSlider').addEventListener('change', () => setHeartUI(true));
$('heartWireframe').addEventListener('change', () =>
  replaceHeart(currentHeartMode, currentHeartResolution, $('heartWireframe').checked)
);
$('heartAxes').addEventListener('change', () => {
  heartScene.axes.visible = $('heartAxes').checked;
});

setHeartUI(true);

// 2. 钻石
const diamondStage = new THREE.Group();
const diamondScene = createStage($('diamondStage'), {
  group: diamondStage,
  autoRotate: true,
  cameraDistance: 8.1,
});

let currentDiamondFacets = parseInt(String($('diamondFacetsSlider').value), 10) || 16;

function replaceDiamond(facetCount, wireframe) {
  const info = buildDiamondInfo(facetCount);
  const mesh = buildDiamondMesh(info, wireframe);
  const outline = buildDiamondOutline(info);
  while (diamondStage.children.length) {
    const child = diamondStage.children.pop();
    if (child.geometry && child.geometry.dispose) child.geometry.dispose();
    if (child.material && child.material.dispose) child.material.dispose();
  }
  diamondStage.add(mesh, outline);
  outline.visible = $('diamondWireframe').checked;
}

function setDiamondUI() {
  const facets = parseInt(String($('diamondFacetsSlider').value), 10) || 16;
  currentDiamondFacets = facets;
  $('diamondFacetsValue').textContent = String(facets);
  replaceDiamond(facets, false);
  const outline = diamondStage.children.find((child) => child.isLineSegments);
  if (outline) outline.visible = $('diamondWireframe').checked;
  const mesh = diamondStage.children.find((child) => child.isMesh);
  if (mesh) mesh.material.wireframe = false;
}

$('diamondFacetsSlider').addEventListener('input', () => {
  const facets = parseInt(String($('diamondFacetsSlider').value), 10) || 16;
  $('diamondFacetsValue').textContent = String(facets);
});
$('diamondFacetsSlider').addEventListener('change', setDiamondUI);
$('diamondWireframe').addEventListener('change', () => {
  const outline = diamondStage.children.find((child) => child.isLineSegments);
  if (outline) outline.visible = $('diamondWireframe').checked;
});
$('diamondAxes').addEventListener('change', () => {
  diamondScene.axes.visible = $('diamondAxes').checked;
});

replaceDiamond(currentDiamondFacets, false);
