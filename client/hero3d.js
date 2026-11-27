// KAIEDU 첫 화면 3D — 입체 K와 점·선 구를 그린다.
// 묶는 법: npm run build:hero  →  public/static/hero/hero3d.js
import {
  AdditiveBlending, Group, LineBasicMaterial, MeshBasicMaterial, PerspectiveCamera,
  Points, PointsMaterial, Scene, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CAMERA_Z = 11.5;   // Blender 카메라와 같은 거리
const FOV = 19.5;        // Blender 카메라의 세로 시야각(도)
const K_WIDTH = 2.796;   // Blender에서 키운 K의 가로 폭

export async function start(canvas, glbUrl, onReady, onGiveUp, onStats) {
  const gltf = await new GLTFLoader().loadAsync(glbUrl);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const maxRatio = matchMedia('(max-width: 768px)').matches ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = CAMERA_Z;

  const kGroup = new Group();
  const netGroup = new Group();
  scene.add(kGroup, netGroup);

  const body = gltf.scene.getObjectByName('KBody');
  const circuit = gltf.scene.getObjectByName('KCircuit');
  const net = gltf.scene.getObjectByName('Network');
  body.material = new MeshBasicMaterial({ vertexColors: true, color: 0x9a9a9a })  // 글자 뒤에 놓이므로 밝기를 낮춘다;
  circuit.material = new MeshBasicMaterial({ color: 0xc8d4dc });
  net.material = new LineBasicMaterial({ color: 0x00d9ff, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false });
  const dots = new Points(net.geometry, new PointsMaterial({ color: 0x7fe9ff, size: 0.055, transparent: true, opacity: 0.9, depthWrite: false }));
  kGroup.add(body, circuit);
  netGroup.add(net, dots);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // 좁은 화면(휴대폰)에서는 K가 화면 폭의 85%를 넘지 않게 줄인다.
    const viewWidth = 2 * CAMERA_Z * Math.tan((FOV * Math.PI) / 360) * camera.aspect;
    kGroup.scale.setScalar(Math.min(1, (0.85 * viewWidth) / K_WIDTH));
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  // 마우스(휴대폰은 스크롤)에 따라 살짝 기운다.
  let targetX = 0, targetY = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    targetY = (e.clientX / window.innerWidth - 0.5) * 0.5;
    targetX = (e.clientY / window.innerHeight - 0.5) * 0.3;
  }, { passive: true });
  window.addEventListener('scroll', () => {
    const p = Math.min(1, window.scrollY / Math.max(1, canvas.clientHeight));
    targetX = p * 0.35;
  }, { passive: true });

  let visible = true, running = false, last = 0, t = 0;
  let frames = 0, slow = 0, warm = 0, spent = 0, stopped = false;

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    // 느린 기기 판정: 페이지가 막 열릴 때는 다른 작업 때문에 누구나 버벅이므로 처음 40장은 세지 않는다.
    // 그 뒤 120장 중 70% 이상이 느리면(초당 약 20장 미만) 3D를 끄고 정지 그림으로 돌아간다.
    // 250ms 넘게 벌어진 간격은 브라우저가 창을 쉬게 한 것이므로 세지 않는다.
    if (last && now - last < 250) {
      warm++;
      if (warm > 40 && frames < 120) {
        frames++; spent += now - last;
        if (now - last > 50) slow++;
        if (frames === 120) {
          if (onStats) onStats(Math.round(120000 / spent));
          if (slow > 84) { giveUp('slow'); return; }
        }
      }
    }
    last = now; t += dt;
    netGroup.rotation.y += dt * 0.045;
    netGroup.rotation.x = 0.2 + Math.sin(t * 0.1) * 0.05;
    kGroup.rotation.y += ((-0.42 + Math.sin(t * 0.5) * 0.16 + targetY) - kGroup.rotation.y) * 0.05;
    kGroup.rotation.x += ((-0.1 + targetX) - kGroup.rotation.x) * 0.05;
    kGroup.position.y = Math.sin(t * 0.8) * 0.05;
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  function update() {
    const should = visible && !document.hidden && !stopped;
    if (should && !running) { running = true; last = 0; requestAnimationFrame(frame); }
    else if (!should) running = false;
  }
  function giveUp(why) {
    stopped = true; running = false;
    renderer.dispose();
    if (onGiveUp) onGiveUp(why);
  }
  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; update(); }).observe(canvas);
  document.addEventListener('visibilitychange', update);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); giveUp('lost'); });

  kGroup.rotation.set(-0.1, -0.42, 0);
  netGroup.rotation.set(0.2, 0.35, 0);
  renderer.render(scene, camera);
  if (onReady) onReady();
  update();
}
