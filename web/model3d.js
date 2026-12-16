/* Ray UI 3D: GLB import + render. Exposes window.Model3D.
 * Loads three.min.js and GLTFLoader.js lazily (only when a 3D model is used).
 * One shared WebGL renderer is reused for posters and live Play views.
 */
(() => {
  "use strict";
  const MAX_BYTES = 25 * 1024 * 1024;
  let libP = null, renderer = null, THREE_ = null;
  const parsed = new Map(); // mid -> Promise<{root, radius}>

  const loadScript = (src) => new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load " + src + ". Keep it beside index.html."));
    document.head.appendChild(s);
  });
  function ensure() {
    if (!libP) libP = (window.THREE ? Promise.resolve() : loadScript("three.min.js"))
      .then(() => (window.THREE.GLTFLoader ? null : loadScript("GLTFLoader.js")))
      .then(() => { THREE_ = window.THREE; }).catch((e) => { libP = null; throw e; });
    return libP;
  }
  function getRenderer() {
    if (renderer) return renderer;
    const c = document.createElement("canvas");
    renderer = new THREE_.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = THREE_.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);
    c.addEventListener("webglcontextlost", (e) => { e.preventDefault(); });
    c.addEventListener("webglcontextrestored", () => { /* next draw re-uploads */ });
    return renderer;
  }
  const dataURLToBuffer = (u) => {
    const b = atob(u.slice(u.indexOf(",") + 1)), a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a.buffer;
  };
  function bufferToDataURL(buf) {
    const u8 = new Uint8Array(buf); let s = "";
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return "data:model/gltf-binary;base64," + btoa(s);
  }
  function parse(buf) {
    return new Promise((res, rej) => {
      new THREE_.GLTFLoader().parse(buf, "", (g) => {
        const root = g.scene, box = new THREE_.Box3().setFromObject(root);
        if (box.isEmpty()) return rej(new Error("The model has no visible geometry."));
        const c = box.getCenter(new THREE_.Vector3()), sph = box.getBoundingSphere(new THREE_.Sphere());
        const holder = new THREE_.Group(); root.position.sub(c); holder.add(root);
        res({ root: holder, radius: Math.max(1e-6, sph.radius) });
      }, (err) => rej(new Error("Not a valid GLB: " + (err && err.message || err))));
    });
  }
  const load = (mid, dataURL) => {
    if (!parsed.has(mid)) parsed.set(mid, ensure().then(() => parse(dataURLToBuffer(dataURL))).catch((e) => { parsed.delete(mid); throw e; }));
    return parsed.get(mid);
  };
  const forget = (mid) => parsed.delete(mid);

  // Renders into the shared canvas at w x h and returns that canvas.
  function draw(entry, o, w, h) {
    const r = getRenderer();
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    r.setSize(w, h, false);
    const scene = new THREE_.Scene();
    if (o.bg3d) { scene.background = new THREE_.Color(o.bg3d); } else { scene.background = null; }
    scene.add(entry.root);
    scene.add(new THREE_.HemisphereLight(0xffffff, 0x666677, 0.9 * (o.light == null ? 1 : o.light)));
    const cam = new THREE_.PerspectiveCamera(35, w / h, entry.radius * 0.01, entry.radius * 100);
    const fov = cam.fov * Math.PI / 180, fit = entry.radius / Math.sin(Math.min(fov / 2, Math.atan(Math.tan(fov / 2) * (w / h))));
    const dist = fit * 1.05 / Math.max(0.2, o.zoom3d || 1);
    const yaw = (o.yaw || 0) * Math.PI / 180, pitch = Math.max(-89, Math.min(89, o.pitch == null ? 15 : o.pitch)) * Math.PI / 180;
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(0, 0, 0);
    const key = new THREE_.DirectionalLight(0xffffff, 0.9 * (o.light == null ? 1 : o.light));
    key.position.copy(cam.position).add(new THREE_.Vector3(dist * 0.4, dist * 0.6, 0));
    scene.add(key);
    r.render(scene, cam);
    scene.remove(entry.root);
    return r.domElement;
  }
  async function poster(mid, dataURL, o, w, h) {
    const entry = await load(mid, dataURL);
    const k = Math.min(2, 800 / Math.max(w, h));
    const cv = draw(entry, o, w * k, h * k);
    return { url: cv.toDataURL("image/png"), pw: cv.width, ph: cv.height };
  }
  async function importFile(file) {
    if (!file) throw new Error("No file.");
    if (file.size > MAX_BYTES) throw new Error("File is over 25 MB. Compress it (e.g. gltf.report) and retry.");
    const buf = await file.arrayBuffer();
    const head = new Uint8Array(buf, 0, 4);
    if (String.fromCharCode(head[0], head[1], head[2], head[3]) !== "glTF")
      throw new Error("Only binary .glb files are supported. A .gltf with separate files will not work; export as GLB.");
    await ensure();
    const mid = "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const dataURL = bufferToDataURL(buf);
    const entry = await load(mid, dataURL);
    const p = await poster(mid, dataURL, { yaw: 25, pitch: 15, zoom3d: 1 }, 480, 480);
    return { mid, dataURL, poster: p.url, pw: p.pw, ph: p.ph, bytes: file.size };
  }
  window.Model3D = { ensure, load, draw, poster, importFile, forget, MAX_BYTES };
})();
