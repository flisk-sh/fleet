// The Fleet mark as a solid object: three pills, set into a stack of green glass. Needs three.min.js (0.128, MIT).
// fleetMark(canvas, calm) gives { kick }, or null where the browser has no WebGL.
function fleetMark(canvas, calm) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const world = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60), root = new THREE.Group();
  cam.position.set(0, 0, 10.4); world.add(root);

  // Soft studio light, baked once into the reflections.
  const studio = new THREE.Scene(); studio.background = new THREE.Color(0xaebbb0);
  const panel = (w, h, x, y, z, v) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
  panel(9, 7, -2, 9, 3, 3); panel(4, 9, -9, 1, 5, 2.4); panel(3, 8, 9, 1, 2, 1.3); panel(10, 3, 0, -8, 0, 0.6);
  world.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.04).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(-4, 6, 7); world.add(sun);

  const col = (hex) => new THREE.Color(hex).convertSRGBToLinear();
  const mat = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18, envMapIntensity: 0.68, ...o });
  const rounded = (P, w, h, r) => { const p = new P(), x = w / 2 - r, y = h / 2 - r; p.moveTo(-x, -h / 2); p.absarc(x, -y, r, -Math.PI / 2, 0); p.absarc(x, y, r, 0, Math.PI / 2); p.absarc(-x, y, r, Math.PI / 2, Math.PI); p.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); return p; };
  const solid = (shape, depth, b) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 28 }); g.translate(0, 0, -depth / 2); return g; };

  const thin = solid(rounded(THREE.Shape, 3.1, 3.1, 0.86), 0.05, 0.05);
  const slabs = [...Array(5)].map((_, i) => { const m = new THREE.Mesh(thin, mat({ color: col('#5fc98a'), transparent: true, opacity: 0.34, depthWrite: false })); m.renderOrder = i; root.add(m); return m; });
  const front = new THREE.Mesh(solid(rounded(THREE.Shape, 3.1, 3.1, 0.86), 0.3, 0.09), mat({ color: col('#a5e3bb'), transparent: true, opacity: 0.9 })); front.renderOrder = 9; root.add(front);

  // The pills of the icon, each a blend from one colour to the other.
  const pill = (w, a, b) => {
    const g = solid(rounded(THREE.Shape, w, 0.56, 0.279), 0.2, 0.06), p = g.attributes.position, c = [], A = col(a), B = col(b);
    for (let i = 0; i < p.count; i++) { const k = A.clone().lerp(B, Math.min(1, Math.max(0, p.getX(i) / w + 0.5))); c.push(k.r, k.g, k.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return new THREE.Mesh(g, mat({ color: 0xffffff, vertexColors: true }));
  };
  const pills = [[1.7, '#8eea4d', '#0fb58a', 0.2, 0.8], [2.1, '#35e6c1', '#1692ff', 0, 0], [1.7, '#8eea4d', '#0fb58a', -0.2, -0.8]].map(([w, a, b, x, y]) => {
    const g = new THREE.Group(), body = pill(w, a, b), eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.scale.z = 0.4; eye.position.set(-w / 2 + 0.32, 0, 0.17); body.renderOrder = 10; eye.renderOrder = 11; g.add(body, eye); g.position.set(x, y, 0); g.userData.x = x; g.scale.setScalar(0.9); root.add(g); return g;
  });

  const dot = document.createElement('canvas'); dot.width = dot.height = 128;
  const x = dot.getContext('2d'), fade = x.createRadialGradient(64, 64, 4, 64, 64, 62); fade.addColorStop(0, 'rgba(10,50,28,.34)'); fade.addColorStop(1, 'rgba(10,50,28,0)'); x.fillStyle = fade; x.fillRect(0, 0, 128, 128);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.85), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false })); shade.position.set(0.1, -2.02, -0.6); world.add(shade);

  let kick = 0, tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, visible = true;
  const t0 = performance.now();
  const draw = (now) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = renderer.getPixelRatio();
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const t = calm.matches ? 0 : (now - t0) / 1000;
    kick = calm.matches ? 0 : Math.max(0, kick - 0.02); cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
    const open = Math.sin(kick * Math.PI);
    root.rotation.set(0.08 + cy * 0.2 + Math.sin(t * 0.7) * 0.03, 0.42 + cx * 0.34 + Math.sin(t * 0.5) * 0.08, 0);
    root.position.y = Math.sin(t * 0.9) * 0.05;
    slabs.forEach((m, i) => { m.position.z = -0.95 + i * 0.15 - open * (5 - i) * 0.07; });
    front.position.z = 0.02 + open * 0.05;
    // On a new request the pills slide past one another, one after the other.
    pills.forEach((g, i) => { const k = Math.sin(Math.min(1, Math.max(0, (1 - kick) * 1.6 - i * 0.3)) * Math.PI * 2) * (kick > 0 ? 0.16 : 0); g.position.x = g.userData.x + k; g.position.z = 0.27 + open * 0.2; });
    renderer.render(world, cam);
  };
  const loop = (now) => { raf = 0; if (!visible) return; draw(now); if (!calm.matches) raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && visible) raf = requestAnimationFrame(loop); };
  new IntersectionObserver((all) => { visible = all.at(-1).isIntersecting; wake(); }).observe(canvas);
  new ResizeObserver(wake).observe(canvas); calm.addEventListener('change', wake);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; } }, { passive: true });
  return { kick: () => { kick = 1; wake(); } };
}
