/* Animate workspace.
   A bottom panel with a keyframe timeline, a curve (easing) editor, and Scratch-style block scripts.
   It edits the data the runtime and the export already use:
   - o.motion: keyframes (frames with t, dx, dy, rot, scale, op, and an optional ease per segment)
   - o.triggers: what runs on tap, swipe, screen open, etc. Blocks compile into these (marked blk: true).
   The original Design-panel controls keep working; this is a faster way to reach the same data. */
(function () {
  "use strict";
  const R = window.RayApi;
  if (!R) return;
  const S = R.state;
  const esc = R.esc;

  const A = {
    open: false, tab: "timeline", pps: 90, frameMode: false, more: false,
    t: 0, playing: false, t0: 0, raf: 0, stopAt: null,
    kf: null,          // { oid, idx } the selected keyframe
    script: null,      // index of the script that taps add blocks to
    justDragged: false, lastSel: undefined, css: false,
    gifFps: 12, gifScale: 1, gifLoop: true,
  };
  let root = null;
  let drag = null;

  // Easing presets: the names from the keyframe graph. "hold" = no easing (frame by frame).
  const PRESETS = [
    ["None", "hold"], ["Linear", "cubic-bezier(0,0,1,1)"], ["Ease In", "cubic-bezier(.42,0,1,1)"],
    ["Quad In", "cubic-bezier(.55,.085,.68,.53)"], ["Cubic In", "cubic-bezier(.55,.055,.675,.19)"],
    ["Ease Out", "cubic-bezier(0,0,.58,1)"], ["Quad Out", "cubic-bezier(.25,.46,.45,.94)"],
    ["Cubic Out", "cubic-bezier(.215,.61,.355,1)"], ["Ease", "cubic-bezier(.42,0,.58,1)"],
    ["Quad Ease", "cubic-bezier(.455,.03,.515,.955)"], ["Cubic Ease", "cubic-bezier(.645,.045,.355,1)"],
    ["Circular Ease", "cubic-bezier(.785,.135,.15,.86)"], ["Rebound In", "cubic-bezier(.6,-.28,.735,.045)"],
    ["Rebound Out", "cubic-bezier(.175,.885,.32,1.275)"],
  ];
  const HATS = [
    ["click", "When tapped"], ["load", "When screen opens"], ["swipe-left", "When swiped left"],
    ["swipe-right", "When swiped right"], ["swipe-up", "When swiped up"], ["swipe-down", "When swiped down"],
    ["hover", "When hovered"], ["scroll", "When scrolled"], ["drag", "When dragged"],
  ];
  // Block kinds: c = colour group, p = the one setting the block has (target element, screen, seconds)
  const BLOCKS = {
    play: { label: "Play animation", c: "an", p: "target" },
    playwait: { label: "Play and wait", c: "an", p: "target" },
    show: { label: "Show", c: "lk", p: "target" },
    hide: { label: "Hide", c: "lk", p: "target" },
    toggle: { label: "Toggle", c: "lk", p: "target" },
    wait: { label: "Wait", c: "ct", p: "secs" },
    goto: { label: "Go to screen", c: "sc", p: "screen" },
    overlay: { label: "Open pop-up", c: "sc", p: "screen" },
    close: { label: "Close pop-up", c: "sc", p: null },
    back: { label: "Go back", c: "sc", p: null },
  };
  const PALETTE = [
    { g: "Start when", items: HATS.map(([k, l]) => ({ id: "hat:" + k, label: l, c: "ev" })) },
    { g: "Animation", items: ["play", "playwait"].map((k) => ({ id: "blk:" + k, label: BLOCKS[k].label, c: BLOCKS[k].c })) },
    { g: "Looks", items: ["show", "hide", "toggle"].map((k) => ({ id: "blk:" + k, label: BLOCKS[k].label, c: BLOCKS[k].c })) },
    { g: "Control", items: ["wait"].map((k) => ({ id: "blk:" + k, label: BLOCKS[k].label, c: BLOCKS[k].c })) },
    { g: "Screens", items: ["goto", "overlay", "close", "back"].map((k) => ({ id: "blk:" + k, label: BLOCKS[k].label, c: BLOCKS[k].c })) },
  ];

  // ---------- data helpers ----------
  const objs = () => S.objects.filter((o) => o.type !== "frame" && !o.parentId);
  const animated = () => objs().filter((o) => R.hasMotion(o));
  const selObj = () => S.objects.find((o) => o.id === S.selectedId) || null;
  const fpsOf = (o) => (o && o.motion && o.motion.fps) || 12;
  const timelineLen = () => Math.max(2, ...animated().map((o) => o.motion.dur));
  const nameOf = (o) => R.labelOf(o);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const PAD = 10; // px between the label column and time 0
  const screenList = () => S.screens || [];
  const screenName = () => { const s = screenList().find((x) => x.id === S.activeScreen); return s ? s.name : ""; };
  function ensureMotion(o) {
    if (!R.hasMotion(o)) {
      o.motion = { dur: 2, loop: false, ease: "ease-in-out", start: "load", fps: 12, frames: [] }; // no keyframes until the user adds one
    }
    return o.motion;
  }
  function bezOf(name) {
    if (name === "hold") return null;
    const m = /^cubic-bezier\(([^)]+)\)$/.exec(name || "");
    if (m) return m[1].split(",").map(Number);
    const named = { linear: [0, 0, 1, 1], "ease-in": [.42, 0, 1, 1], "ease-out": [0, 0, .58, 1], "ease-in-out": [.42, 0, .58, 1], ease: [.25, .1, .25, 1] };
    return named[name] || [.42, 0, .58, 1];
  }
  // Path for an easing curve in a square box (pad = margin). Hold draws a step.
  function pathFor(ease, box, pad) {
    const span = box - 2 * pad, X = (x) => pad + x * span, Y = (y) => pad + span - y * span;
    if (ease === "hold") return `M${X(0)} ${Y(0)} H${X(1)} V${Y(1)}`;
    const b = bezOf(ease);
    return `M${X(0)} ${Y(0)} C${X(b[0])} ${Y(b[1])} ${X(b[2])} ${Y(b[3])} ${X(1)} ${Y(1)}`;
  }
  function segment() {
    let ob = A.kf && S.objects.find((q) => q.id === A.kf.oid);
    if (!(ob && R.hasMotion(ob))) {
      ob = animated()[0];
      A.kf = ob ? { oid: ob.id, idx: 0 } : null;
    }
    if (!ob || !A.kf) return null;
    const m = ob.motion;
    const idx = A.kf.idx >= m.frames.length - 1 ? m.frames.length - 2 : A.kf.idx;
    if (idx < 0) return null;
    return { ob, m, idx, f: m.frames[idx], next: m.frames[idx + 1] };
  }

  // ---------- playback and scrubbing ----------
  // Shows every animated element at time t (display only; the saved data does not change).
  // Playhead snapping: when the playhead is close to a keyframe, it lands exactly on it. Hold Shift for a wider snap.
  function snapTime(t, e) {
    const tol = (e && e.shiftKey ? 16 : 8) / A.pps;
    let best = null, bd = Infinity;
    animated().forEach((o) => o.motion.frames.forEach((f) => { const d = Math.abs(f.t - t); if (d < bd) { bd = d; best = f.t; } }));
    return best != null && bd <= tol ? best : t;
  }
  // Built-in animations. Each one writes real keyframes for the selected element, starting from where it is now.
  const BEZ_BOUNCE = "cubic-bezier(.175,.885,.32,1.275)", BEZ_SMOOTH = "cubic-bezier(.42,0,.58,1)";
  const MOTION_PRESETS = {
    fade: { label: "Fade in", build: (b) => [{ t: 0, ...b, op: 0, ease: BEZ_SMOOTH }, { t: 0.6, ...b }] },
    slide: { label: "Slide in", build: (b) => [{ t: 0, ...b, x: -b.w - 10, ease: BEZ_SMOOTH }, { t: 0.6, ...b }] },
    pop: { label: "Pop", build: (b) => [{ t: 0, ...b, x: b.x + b.w * 0.35, y: b.y + b.h * 0.35, w: b.w * 0.3, h: b.h * 0.3, ease: BEZ_BOUNCE }, { t: 0.5, ...b }] },
    spin: { label: "Spin", build: (b) => [{ t: 0, ...b, rot: 0, ease: BEZ_SMOOTH }, { t: 1, ...b, rot: 360 }] },
    bounce: { label: "Bounce", build: (b) => [{ t: 0, ...b, y: b.y - 120, ease: BEZ_SMOOTH }, { t: 0.8, ...b }] },
  };
  // Copy an animation to another element. Positions are stored as offsets from the element, so it lands in the right place.
  let animClip = null;
  function copyAnim() {
    const o = selObj(); if (!o || !R.hasMotion(o)) return R.flash("Select an animated element first.");
    normalize(o);
    animClip = { dur: o.motion.dur, ease: o.motion.ease, mode: modeOf(o.motion), frames: o.motion.frames.map((f) => ({
      t: f.t, ease: f.ease, dx: f.x - o.x, dy: f.y - o.y, dw: f.w - o.w, dh: f.h - o.h, drot: (f.rot || 0) - (o.rot || 0), op: f.op, fill: f.fill, rx: f.rx })) };
    R.flash("Animation copied. Select another element and tap Paste.");
    draw();
  }
  function pasteAnim() {
    const o = selObj(); if (!o || !animClip) return R.flash("Copy an animation first.");
    R.pushHistory();
    const m = o.motion || { dur: 2, loop: false, ease: "ease-in-out", start: "load", fps: 12 };
    m.dur = animClip.dur; m.ease = animClip.ease; m.mode = animClip.mode; m.loop = animClip.mode !== "once";
    m.frames = animClip.frames.map((c) => ({ t: c.t, ease: c.ease, x: o.x + c.dx, y: o.y + c.dy, w: Math.max(1, o.w + c.dw), h: Math.max(1, o.h + c.dh), rot: (o.rot || 0) + c.drot, op: c.op, fill: c.fill, rx: c.rx }));
    o.motion = m; A.kf = { oid: o.id, idx: 0 }; A.live = null;
    touch(); draw();
    R.flash("Animation pasted.");
  }
  // Exports as text: CSS for this element's animation, and the keyframes as JSON.
  function copyCSS() {
    const o = selObj(); if (!o || !R.hasMotion(o)) return;
    normalize(o);
    const css = `/* ${nameOf(o)} */\n${R.motionCSS([o])}\n#e${o.id} {\n  animation: ${R.motionRunCSS(o)};\n}\n`;
    R.showText("Animation as CSS.", css, "animation.css", "text/css");
  }
  function copyJSON() {
    const o = selObj(); if (!o || !R.hasMotion(o)) return;
    normalize(o);
    const m = o.motion;
    const data = { name: nameOf(o), duration_seconds: m.dur, delay_seconds: m.delay || 0, playback: modeOf(m), keyframes: m.frames.map((f) => {
      const a = R.frameAbs(o, f);
      return { time_seconds: +f.t.toFixed(3), x: Math.round(a.x), y: Math.round(a.y), width: Math.round(a.w), height: Math.round(a.h), rotation_degrees: Math.round(a.rot), opacity_percent: Math.round(a.op), colour: a.fill || null, corner_radius: a.rx == null ? null : Math.round(a.rx), easing_to_next: f.ease || m.ease };
    }) };
    R.showText("Animation as JSON.", JSON.stringify(data, null, 2), "animation.json", "application/json");
  }
  // Records the screen, playing the animations once through, to a WebM video file.
  async function recordVideo() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return R.flash("This browser cannot record video.");
    const fr = S.objects.find((q) => q.type === "frame");
    const W = fr ? Math.round(fr.w) : 390, H = fr ? Math.round(fr.h) : 844, X0 = fr ? fr.x : 0, Y0 = fr ? fr.y : 0;
    const cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H;
    const ctx = cvs.getContext("2d");
    const rec = new MediaRecorder(cvs.captureStream(30), { mimeType: "video/webm" });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const total = Math.max(0.5, timelineLen());
    const wasPreview = S.preview;
    if (A.playing) stop(false);
    S.preview = true; R.drawWorld(); // no selection handles in the video
    const world = document.getElementById("world");
    const svgText = () => {
      const clone = world.cloneNode(true); clone.removeAttribute("transform");
      return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="${X0} ${Y0} ${W} ${H}">${new XMLSerializer().serializeToString(clone)}</svg>`;
    };
    R.flash("Recording… " + total.toFixed(1) + " s");
    rec.start(200);
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = async () => {
        const t = (performance.now() - t0) / 1000;
        if (t >= total) return resolve();
        poseAll(t);
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText());
        try { await img.decode(); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H); ctx.drawImage(img, 0, 0, W, H); } catch (err) { /* skip a frame that fails to draw */ }
        setTimeout(step, 1000 / 30);
      };
      step();
    });
    await new Promise((resolve) => { rec.onstop = resolve; rec.stop(); });
    S.preview = wasPreview; R.drawWorld(); poseAll(A.t);
    if (!chunks.length) return R.flash("Could not record this screen.");
    R.saveBlob("animation.webm", new Blob(chunks, { type: "video/webm" }));
    R.flash("Video saved as animation.webm.");
  }
  // Export GIF: the same frames as the video, one per 1/fps second, packed by gif.js (216-colour palette).
  async function exportGif() {
    if (!window.RayGif) return R.flash("GIF export is not available here.");
    const fr = S.objects.find((q) => q.type === "frame");
    const sc = A.gifScale || 1;
    const W = Math.round((fr ? fr.w : 390) * sc), H = Math.round((fr ? fr.h : 844) * sc);
    const X0 = fr ? fr.x : 0, Y0 = fr ? fr.y : 0, FW = fr ? Math.round(fr.w) : 390, FH = fr ? Math.round(fr.h) : 844;
    const total = Math.max(0.5, timelineLen());
    let fps = A.gifFps || 12;
    if (total * fps > 300) fps = Math.max(4, Math.floor(300 / total)); // keep the file a sensible size
    const n = Math.max(2, Math.ceil(total * fps));
    if (A.playing) stop(false);
    const wasPreview = S.preview;
    S.preview = true; R.drawWorld();
    const world = document.getElementById("world");
    const cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H;
    const ctx = cvs.getContext("2d", { willReadFrequently: true });
    const frames = [];
    R.flash("Making GIF…");
    try {
      for (let i = 0; i < n; i++) {
        poseAll(i / fps);
        const clone = world.cloneNode(true); clone.removeAttribute("transform");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${FW}" height="${FH}" viewBox="${X0} ${Y0} ${FW} ${FH}">${new XMLSerializer().serializeToString(clone)}</svg>`;
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        await img.decode();
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        frames.push(ctx.getImageData(0, 0, W, H).data);
      }
      const bytes = window.RayGif.encode(frames, W, H, Math.max(1, Math.round(100 / fps)), A.gifLoop);
      R.saveBlob("animation.gif", new Blob([bytes], { type: "image/gif" }));
      R.flash("GIF saved as animation.gif (" + n + " frames, " + fps + " fps" + (A.gifLoop ? ", loops" : "") + ").");
    } catch (err) {
      R.flash("Could not make the GIF. Try a smaller size or a shorter animation.");
    } finally {
      S.preview = wasPreview; R.drawWorld(); poseAll(A.t);
    }
  }
  function applyPreset(name) {
    const o = selObj(); const P = MOTION_PRESETS[name];
    if (!o || !P) return R.flash("Select an element first.");
    R.pushHistory();
    const base = R.absOf(o);
    const frames = P.build(base).map((f) => ({ ...f, rot: f.rot || 0, op: f.op ?? 100 }));
    const m = o.motion || { dur: 2, loop: false, ease: "ease-in-out", start: "load", fps: 12 };
    m.frames = frames;
    m.dur = Math.max(m.dur || 2, ...frames.map((f) => f.t));
    o.motion = m;
    A.kf = { oid: o.id, idx: 0 }; A.showKey = false; A.live = null; A.t = 0;
    R.flash(P.label + " added. Press Play to see it.");
    touch(); draw();
  }
  // Easing curves you save are kept on this device and listed under "Saved curves".
  let savedCurves = (() => { try { return JSON.parse(localStorage.getItem("rayui.curves") || "[]"); } catch (e) { return []; } })();
  function saveCurve(ease) {
    if (!ease) return R.flash("Pick a curve first.");
    if (savedCurves.some((c) => c.ease === ease)) return R.flash("That curve is already saved.");
    savedCurves.push({ name: "Curve " + (savedCurves.length + 1), ease });
    try { localStorage.setItem("rayui.curves", JSON.stringify(savedCurves)); } catch (e) { /* storage may be off: the curve still works this session */ }
    R.flash("Curve saved. Pick it from the list.");
    draw();
  }
  function modeOf(m) { return m.mode || (m.loop ? "loop" : "once"); }
  function timeOf(o, t) {
    const m = o.motion;
    const tt = Math.max(0, t - (m.delay || 0));
    const mode = modeOf(m);
    if (mode === "loop") return tt % m.dur;
    if (mode === "pingpong") { const u = tt % (2 * m.dur); return u <= m.dur ? u : 2 * m.dur - u; }
    return Math.min(tt, m.dur);
  }
  function poseOf(o, t) { return R.poseFor(o, timeOf(o, t)); }
  // Keyframes hold the element's real values. Older keyframes (offsets) are converted in place.
  function normalize(o) {
    if (o.motion && o.motion.frames) o.motion.frames = o.motion.frames.map((f) => ({ ...R.frameAbs(o, f) }));
  }
  // What the element looks like at time t, as real values. This is what a new keyframe records.
  function snapshotAt(o, t) {
    if (A.live === o.id) return R.absOf(o);
    return R.absAt(o, timeOf(o, t));
  }
  // Selection handles follow the element's animated position, so what you see is what you grab.
  function selOffset(o) {
    if (!A.open || !o || !R.hasMotion(o)) return "";
    const p = poseOf(o, A.t);
    return p.dx || p.dy ? `translate(${p.dx} ${p.dy})` : "";
  }
  function syncSel() {
    document.querySelectorAll("[data-selpose]").forEach((g) => {
      const o = S.objects.find((q) => String(q.id) === g.dataset.selpose);
      const off = selOffset(o);
      if (off) g.setAttribute("transform", off); else g.removeAttribute("transform");
    });
  }
  R.hooks.selOffset = selOffset;
  function poseAll(t) {
    const sel = A.open ? selObj() : null;
    animated().forEach((o) => {
      if (A.solo && A.open && (!sel || o.id !== sel.id)) { // "play only this element": the others stay put
        const n = R.nodeOf(o.id); if (n) { n.style.transform = ""; n.style.opacity = ""; }
        return;
      }
      if (A.live === o.id) return; // moved by hand at a time with no keyframe: stays where it was put
      const node = R.nodeOf(o.id);
      if (!node) return;
      R.applyPose(node, poseOf(o, t));
    });
    syncSel();
    if (A.open && !S.preview) R.reorderWorld(tOfA);
  }
  // Any change to keys or blocks: save, and mark the canvas CSS for a rebuild (done once, on the next refresh).
  function touch() { A.css = true; R.scheduleSave(); }
  function flushCss() { if (A.css) { A.css = false; R.drawWorld(); } }
  function softRefresh() {
    flushCss();
    if (!root || A.tab !== "timeline") return moveHead();
    const L = timelineLen(), W = Math.ceil(L * A.pps) + 40 + PAD;
    const inner = root.querySelector(".apTlInner"); if (inner) inner.style.width = (W + 86) + "px";
    const ruler = root.querySelector(".apRuler");
    if (ruler) { ruler.style.width = W + "px"; ruler.innerHTML = rulerInner(L, A.pps); }
    root.querySelectorAll(".apLane").forEach((l) => { l.style.width = (W + 86) + "px"; });
    root.querySelectorAll(".apTrack").forEach((t) => { t.style.width = W + "px"; });
    root.querySelectorAll(".apKey").forEach((k) => {
      const ob = S.objects.find((q) => q.id === Number(k.dataset.kfo));
      const f = ob && ob.motion && ob.motion.frames[Number(k.dataset.kfi)];
      if (f) k.style.left = (f.t * A.pps + PAD) + "px";
    });
    moveHead();
    if (!A.playing) poseAll(A.t);
  }
  function refreshCurve() {
    const seg = segment(); const svg = root && root.querySelector("#apCurve");
    if (seg && svg) svg.outerHTML = curveEditor(seg);
  }
  function keyIndexAt(o, t) {
    const fps = fpsOf(o), tt = Math.round(t * fps) / fps;
    return o.motion.frames.findIndex((f) => Math.abs(f.t - tt) < 1e-6);
  }
  function moveHead() {
    if (!root) return;
    const h = root.querySelector("#apHead");
    if (h) h.style.left = (A.t * A.pps + PAD) + "px";
    const tm = root.querySelector("#apTime");
    if (tm) tm.textContent = A.t.toFixed(2) + " / " + timelineLen().toFixed(2) + " s";
    const kb = root.querySelector("#apKeyBtn");
    if (kb) {
      const so = selObj();
      const on = !!(so && R.hasMotion(so) && keyIndexAt(so, A.t) >= 0);
      kb.classList.toggle("on", on);
      kb.style.setProperty("--kfill", on ? "currentColor" : "none");
      kb.disabled = !so;
    }
    const so = root.querySelector("#apSolo"); if (so) so.classList.toggle("on", !!A.solo);
    const lp = root.querySelector("#apLoop");
    if (lp) {
      const so = selObj(), has = !!(so && R.hasMotion(so));
      const md = has ? modeOf(so.motion) : "once";
      lp.textContent = { once: "1×", loop: "↻", pingpong: "⇄" }[md];
      lp.title = { once: "Play once", loop: "Loop", pingpong: "Back and forth" }[md];
      lp.setAttribute("aria-label", lp.title);
      lp.classList.toggle("on", md !== "once"); lp.disabled = !has;
    }
    const pb = root.querySelector("#apPlay");
    if (pb) { pb.textContent = A.playing ? "❚❚" : "▶"; pb.classList.toggle("on", A.playing); pb.setAttribute("aria-label", A.playing ? "Pause" : "Play"); }
  }
  function play() {
    if (A.playing) return;
    A.live = null;
    const L = A.stopAt != null ? A.stopAt : timelineLen();
    if (A.t >= L) A.t = A.stopAt != null ? A.t : 0;
    const loops = animated().some((o) => R.playsForever(o.motion));
    A.playing = true;
    A.t0 = performance.now() - A.t * 1000;
    const tick = (now) => {
      A.t = (now - A.t0) / 1000;
      if (!loops && A.t >= L) { A.t = L; stop(false); return; }
      poseAll(A.t); moveHead();
      A.raf = requestAnimationFrame(tick);
    };
    A.raf = requestAnimationFrame(tick);
    moveHead();
  }
  function stop(reset) {
    cancelAnimationFrame(A.raf);
    A.playing = false;
    A.stopAt = null;
    if (reset) { A.t = 0; R.drawWorld(); }
    else poseAll(A.t);
    moveHead();
  }
  function setTime(t) {
    if (A.playing) stop(false);
    A.t = clamp(Math.round(t * 1000) / 1000, 0, timelineLen()); A.live = null;
    poseAll(A.t); moveHead();
  }
  function stepFrame(dir) {
    const o = selObj() || animated()[0];
    setTime(A.t + dir / fpsOf(o));
  }

  // ---------- keyframes ----------
  // Adds a keyframe at time t with the element's real values, or updates the one already there.
  function setKeyAt(o, t, v) {
    const m = o.motion, fps = fpsOf(o);
    normalize(o);
    t = Math.max(0, Math.round(t * fps) / fps);
    if (t > m.dur) m.dur = t;
    const vals = { x: v.x, y: v.y, w: v.w, h: v.h, rot: v.rot, op: v.op, fill: v.fill, rx: v.rx, rX: v.rX || 0, rY: v.rY || 0, dep: v.dep || 0 };
    let idx = m.frames.findIndex((f) => Math.abs(f.t - t) < 1e-6);
    if (idx < 0) {
      m.frames.push({ t, ...vals });
      m.frames.sort((p, q) => p.t - q.t);
      idx = m.frames.findIndex((f) => Math.abs(f.t - t) < 1e-6);
      if (A.frameMode) { m.frames[idx].ease = "hold"; if (idx > 0) m.frames[idx - 1].ease = "hold"; }
    } else Object.assign(m.frames[idx], vals);
    return idx;
  }
  // A move on the canvas while the panel is open becomes a key at the playhead, like Figma and CapCut.
  // The element is put back at its base spot; only the key holds the movement.
  let canvasSnap = null;
  function snapPositions() {
    if (!A.open || A.playing) return null;
    const map = new Map();
    animated().forEach((o) => map.set(o.id, { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot || 0 }));
    return map.size ? map : null;
  }
  function autoKeyFromDrag(snap) {
    if (!A.open) return;
    let changed = false;
    animated().forEach((o) => {
      const s = snap.get(o.id); if (!s) return;
      const d = { x: o.x - s.x, y: o.y - s.y, w: o.w - s.w, h: o.h - s.h, rot: (o.rot || 0) - s.rot };
      if (Object.values(d).every((v) => Math.abs(v) < 0.5)) return;
      changed = true;
      const idx = keyIndexAt(o, A.t);
      if (idx >= 0) {
        // A keyframe is at the playhead: the move changes that keyframe. The element goes back to its base spot.
        Object.assign(o, { x: s.x, y: s.y, w: s.w, h: s.h, rot: s.rot });
        normalize(o);
        const f = o.motion.frames[idx];
        f.x += d.x; f.y += d.y; f.w += d.w; f.h += d.h; f.rot += d.rot;
        A.kf = { oid: o.id, idx }; A.showKey = true; A.live = null;
      } else {
        // No keyframe here: the element stays where you put it until you tap ◇.
        A.live = o.id;
        R.flash("Tap ◇ to keep this position as a keyframe.");
      }
    });
    if (changed) { touch(); draw(); }
  }
  let redirecting = false;
  document.addEventListener("pointerdown", (e) => {
    if (!A.open || !e.target.closest || !e.target.closest("#canvas")) return;
    // Swapping places: two elements can sit on top of each other. A press inside the selected element
    // grabs the selected one, not whichever is drawn on top.
    const sel = selObj();
    if (sel && !redirecting && !A.playing) {
      const hit = e.target.closest("[data-id]");
      const special = e.target.closest("[data-handle],[data-vertex],[data-radius],[data-rotate],[data-arc],[data-hole],[data-eangle]");
      const node = R.nodeOf(sel.id);
      if (hit && !special && node && Number(hit.dataset.id) !== sel.id && !(hit.contains && hit.contains(node))) {
        const r = node.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          e.stopImmediatePropagation(); e.preventDefault();
          redirecting = true;
          try {
            node.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons }));
          } finally { redirecting = false; }
          canvasSnap = snapPositions();
          return;
        }
      }
    }
    canvasSnap = snapPositions();
  }, true);
  document.addEventListener("pointerup", () => {
    const snap = canvasSnap;
    canvasSnap = null;
    if (snap) setTimeout(() => autoKeyFromDrag(snap), 0); // after the app has finished its own drag
  }, true);

  function addKey() {
    const o = selObj();
    if (!o) return R.flash("Select an element first.");
    R.pushHistory();
    ensureMotion(o);
    normalize(o);
    const t = Math.round(A.t * fpsOf(o)) / fpsOf(o);
    const existing = keyIndexAt(o, t);
    if (existing >= 0) { A.kf = { oid: o.id, idx: existing }; A.showKey = true; A.live = null; touch(); return draw(); }
    const idx = setKeyAt(o, t, snapshotAt(o, t));
    A.kf = { oid: o.id, idx }; A.showKey = true; A.live = null;
    touch();
    draw();
  }
  function deleteKey() {
    if (!A.kf) return;
    const o = S.objects.find((q) => q.id === A.kf.oid);
    if (!o || !R.hasMotion(o)) return;
    const m = o.motion;
    R.pushHistory();
    m.frames.splice(A.kf.idx, 1);
    A.kf = null; A.showKey = false;
    if (!m.frames.length) o.motion = null;
    touch();
    draw();
  }
  function setKeyField(field, raw) {
    if (!A.kf) return;
    const o = S.objects.find((q) => q.id === A.kf.oid);
    if (!o || !R.hasMotion(o)) return;
    normalize(o);
    const m = o.motion, i = A.kf.idx, f = m.frames[i];
    if (!f) return draw();
    R.pushHistory();
    if (field === "ease") {
      if (i < m.frames.length - 1) f.ease = raw;
    } else if (field === "t") {
      const gap = 1 / fpsOf(o);
      const lo = i > 0 ? m.frames[i - 1].t + gap : 0, hi = i < m.frames.length - 1 ? m.frames[i + 1].t - gap : Infinity;
      const v = clamp(Number(raw), lo, hi);
      if (isNaN(v)) return draw();
      f.t = Math.round(v * 1000) / 1000;
      if (f.t > m.dur) m.dur = f.t;
    } else if (field === "fill") {
      if (/^#[0-9a-f]{6}$/i.test(raw)) f.fill = raw;
    } else {
      const v = Number(raw);
      if (!isNaN(v)) f[field] = (field === "w" || field === "h") ? Math.max(1, v) : (field === "rx" ? Math.max(0, v) : v);
    }
    touch();
    softRefresh();
  }

  // ---------- layers while Animate is open: the change is stored on the key at the playhead ----------
  // The element's real layer (its place in the Layers list) is not changed.
  const tOfA = (o) => (o.motion ? timeOf(o, A.t) : A.t);
  function setLayerAt(o, z) {
    R.pushHistory();
    ensureMotion(o);
    normalize(o);
    const t = Math.round(A.t * fpsOf(o)) / fpsOf(o);
    let idx = keyIndexAt(o, t);
    if (idx < 0) idx = setKeyAt(o, t, snapshotAt(o, t));
    o.motion.frames[idx].z = z;
    A.kf = { oid: o.id, idx }; A.showKey = true; A.live = null;
    touch();
    draw();
    poseAll(A.t);
  }
  R.hooks.afterDraw = () => { if (A.open && !S.preview) poseAll(A.t); };
  R.hooks.layerOrder = () => (A.open ? R.rootsInOrder(tOfA).concat(S.objects.filter((o) => o.parentId)) : S.objects);
  R.hooks.layerMove = (o, delta) => {
    if (!A.open) return false;
    const list = R.rootsInOrder(tOfA), pos = list.indexOf(o);
    if (pos < 0) return true;
    const nb = list[pos + delta];
    if (nb) setLayerAt(o, R.orderKey(nb, tOfA(nb)) + (delta > 0 ? 0.5 : -0.5));
    return true;
  };
  R.hooks.layerDrop = (id, overId) => {
    if (!A.open) return false;
    const o = S.objects.find((q) => q.id === id), ov = S.objects.find((q) => q.id === overId);
    if (!o || !ov || o.parentId || ov.parentId) return false;
    const ko = R.orderKey(ov, tOfA(ov)), km = R.orderKey(o, tOfA(o));
    setLayerAt(o, ko + (ko > km ? 0.5 : -0.5));
    return true;
  };

  // ---------- blocks: scripts compile to triggers ----------
  function screenIdOf(v) {
    const s = screenList().find((x) => String(x.id) === String(v));
    return s ? s.id : null;
  }
  function rangeOf(b, on) { return on === "scroll" || on === "drag" ? { mode: b.mode || "trigger", from: Number(b.from) || 0, to: Number(b.to) || 0 } : {}; }
  function toTrigger(b, on) {
    const base = { on };
    const tgt = b.target === undefined || b.target === "" ? null : Number(b.target);
    switch (b.k) {
      case "play": return tgt == null ? null : { ...base, act: "play", target: tgt, ...rangeOf(b, on) };
      case "playwait": return tgt == null ? null : { ...base, act: "play", target: tgt, await: true, ...rangeOf(b, on) };
      case "show": case "hide": case "toggle": return tgt == null ? null : { ...base, act: b.k, target: tgt };
      case "wait": return { ...base, act: "wait", secs: Math.max(0, Number(b.secs) || 0) };
      case "goto": { const sid = screenIdOf(b.target); return sid == null ? null : { ...base, act: "goto", target: sid, ...R.FLOW_DEFAULT }; }
      case "overlay": { const sid = screenIdOf(b.target); return sid == null ? null : { ...base, act: "overlay", target: sid }; }
      case "close": case "back": return { ...base, act: b.k };
      default: return null;
    }
  }
  // Keep the triggers the Design panel made; replace only the ones made from blocks.
  function compile(o) {
    const keep = (o.triggers || []).filter((t) => !t.blk);
    const made = [];
    (o.scripts || []).forEach((sc) => sc.blocks.forEach((b) => {
      const t = toTrigger(b, sc.on);
      if (t) made.push({ ...t, blk: true });
    }));
    o.triggers = keep.concat(made);
  }
  function defaultBlock(k) {
    const o = selObj();
    const b = { k };
    const p = BLOCKS[k].p;
    if (p === "target") b.target = o ? o.id : "";
    if (p === "screen") b.target = screenList()[0] ? screenList()[0].id : "";
    if (p === "secs") b.secs = 1;
    if (k === "play" || k === "playwait") { b.mode = "trigger"; b.from = 0; b.to = 300; }
    return b;
  }
  function insertFromPalette(id, si, bi) {
    const o = selObj();
    if (!o) return R.flash("Select an element first.");
    o.scripts = o.scripts || [];
    R.pushHistory();
    if (id.startsWith("hat:")) {
      o.scripts.push({ on: id.slice(4), blocks: [] });
      A.script = o.scripts.length - 1;
    } else {
      if (!o.scripts.length) { o.scripts.push({ on: "click", blocks: [] }); }
      if (si == null) si = A.script != null && o.scripts[A.script] ? A.script : o.scripts.length - 1;
      const blocks = o.scripts[si].blocks;
      if (bi == null) bi = blocks.length;
      blocks.splice(bi, 0, defaultBlock(id.slice(4)));
    }
    compile(o);
    touch();
    draw();
  }

  // ---------- panel ----------
  function ensureRoot() {
    if (root) return root;
    root = document.createElement("section");
    root.id = "animPanel";
    root.className = "apPanel hidden";
    root.setAttribute("aria-label", "Animate");
    root.innerHTML =
      '<div class="apGrip" data-ap="grip" aria-label="Show or hide the panel"><span></span></div>' +
      '<div class="apTop">' +
        '<button class="apBtn" data-ap="close" aria-label="Close Animate">✕</button>' +
        '<button class="apBtn" data-ap="play" id="apPlay" aria-label="Play">▶</button>' +
        '<span class="apTime" id="apTime"></span>' +
        '<span id="apScreen" hidden></span>' +
        '<button class="apBtn apLoop" data-ap="loop" id="apLoop" aria-label="Loop the animation">↻</button>' +
        '<button class="apBtn apEye" data-ap="solo" id="apSolo" aria-label="Play only the selected element" title="Play only the selected element"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>' +
        '<button class="apKeyBtn" data-ap="keybtn" id="apKeyBtn" aria-label="Add or remove a keyframe here"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" fill="var(--kfill,none)" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg></button>' +
        '<button class="apBtn" data-ap="more" aria-label="More">⋯</button>' +
      '</div>' +
      '<div class="apMore hidden" id="apMore"></div>' +
      '<div class="apTabs" id="apTabs"></div>' +
      '<div class="apBody" id="apBody"></div>';
    document.getElementById("editor").appendChild(root);
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    root.addEventListener("pointerdown", onDown);
    return root;
  }
  function chipRow() {
    const list = objs();
    if (!list.length) return '<p class="apHint">Add an element to this screen first.</p>';
    return '<div class="apRow">' + list.map((o) =>
      `<button class="apChip${R.hasMotion(o) ? " anim" : ""}${o.id === S.selectedId ? " on" : ""}" data-apsel="${o.id}">${esc(nameOf(o))}</button>`).join("") + "</div>";
  }
  function extraRow() {
    const o = selObj(), has = !!(o && R.hasMotion(o));
    const dis = (ok) => (ok ? "" : " disabled");
    return `<div class="wide" style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="apBtn" style="flex:1" data-ap="copyanim"${dis(has)}>Copy animation</button>
      <button class="apBtn" style="flex:1" data-ap="pasteanim"${dis(o && animClip)}>Paste animation</button>
      <button class="apBtn" style="flex:1" data-ap="css"${dis(has)}>Copy as CSS</button>
      <button class="apBtn" style="flex:1" data-ap="json"${dis(has)}>Copy as JSON</button>
      <button class="apBtn" style="flex:1" data-ap="video">Record video</button></div>
      <div class="wide" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <label class="apLab">GIF speed <select data-gif="fps">${[8, 12, 15, 24].map((v) => `<option value="${v}"${A.gifFps === v ? " selected" : ""}>${v} fps</option>`).join("")}</select></label>
      <label class="apLab">Size <select data-gif="scale">${[[0.5, "50%"], [1, "100%"]].map(([v, l]) => `<option value="${v}"${A.gifScale === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="apLab"><input type="checkbox" data-gif="loop"${A.gifLoop ? " checked" : ""}> Loop</label>
      <button class="apBtn" style="flex:1" data-ap="gif">Export GIF</button></div>`;
  }
  function presetRow() {
    return '<div class="apRow apPresetRow">' + Object.entries(MOTION_PRESETS).map(([k, v]) => `<button class="apChip" data-mpreset="${k}">${v.label}</button>`).join("") + "</div>";
  }
  function moreHTML() {
    const o = selObj();
    const nav = `<div class="wide" style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="apBtn" style="flex:1" data-ap="opengraph">Curve graph</button>
      <button class="apBtn" style="flex:1" data-ap="openblocks">Tap / swipe actions</button>
      <button class="apBtn" style="flex:1" data-ap="openlayers">Layers</button>
      <button class="apBtn" style="flex:1" data-ap="rewind">Back to start</button></div>
      <div class="wide" style="display:flex;gap:6px"><button class="apBtn" style="flex:1" data-ap="stepback">◀ Frame</button><button class="apBtn" style="flex:1" data-ap="stepfwd">Frame ▶</button>
      <button class="apBtn" style="width:44px" data-ap="zoomout">−</button><button class="apBtn" style="width:44px" data-ap="zoomin">+</button></div>${extraRow()}`;
    if (!o) return nav;
    if (!R.hasMotion(o)) return nav + `<div class="wide"><p class="apHint">Ready-made animations for ${esc(nameOf(o))}:</p>${presetRow()}</div>`;
    const m = o.motion;
    const fpsOpts = [6, 12, 24, 30].map((v) => `<option value="${v}"${m.fps === v ? " selected" : ""}>${v} fps</option>`).join("");
    return nav+`<label>Length (s)<input type="number" step="0.1" min="0.1" data-mo="dur" value="${m.dur}"></label>
      <label>Frames per second<select data-mo="fps">${fpsOpts}</select></label>
      <label class="wide">Starts<select data-mo="start"><option value="load"${m.start !== "block" ? " selected" : ""}>When the screen opens</option><option value="block"${m.start === "block" ? " selected" : ""}>Only when a Play block runs it</option></select></label>
      <label class="wide">Playback<select data-mo="mode"><option value="once"${modeOf(m) === "once" ? " selected" : ""}>Play once</option><option value="loop"${modeOf(m) === "loop" ? " selected" : ""}>Loop</option><option value="pingpong"${modeOf(m) === "pingpong" ? " selected" : ""}>Back and forth</option></select></label>
      <label class="chk"><input type="checkbox" data-mo="frameMode"${A.frameMode ? " checked" : ""}> Frame by frame</label>
      <div class="wide"><button class="apBtn" style="width:100%;height:36px" data-ap="clearanim">Delete this animation</button></div>`;
  }
  function rulerInner(L, pps) {
    const step = pps >= 120 ? 0.25 : 0.5;
    let h = "";
    for (let s = 0; s <= L + 1e-6; s += step) {
      const x = s * pps;
      h += `<span style="left:${x + PAD}px">${Number.isInteger(s) ? s + "s" : s.toFixed(2)}</span><i style="left:${x + PAD}px"></i>`;
    }
    return h;
  }
  function timelineHTML() {
    const L = timelineLen(), pps = A.pps, W = Math.ceil(L * pps) + 40 + PAD, o = selObj();
    // The chips, hint and timeline stay pinned at the top; only the values below scroll (so the ruler is always reachable).
    let h = '<div class="apStick">' + chipRow();
    if (!o) h += '<p class="apHint">Tap an element on the canvas to animate it.</p>';
    else if (!R.hasMotion(o)) h += `<p class="apHint">Tap <b>◇</b> to set the start, or pick a ready-made animation:</p>${presetRow()}`;
    else h += `<p class="apHint">Drag the playhead to a time, then move ${esc(nameOf(o))}. A keyframe is added for you.</p>`;
    h += `<div class="apTlWrap" id="apTlWrap"><div class="apTlInner" style="width:${W + 86}px">`;
    h += `<div class="apRuler" style="width:${W}px" data-ap="ruler">${rulerInner(L, pps)}</div>`;
    animated().forEach((ob) => {
      const m = ob.motion;
      h += `<div class="apLane" style="width:${W + 86}px"><div class="apLbl${ob.id === S.selectedId ? " on" : ""}" data-apsel="${ob.id}">${esc(nameOf(ob))}</div><div class="apTrack" data-track="${ob.id}" style="width:${W}px">`;
      m.frames.forEach((f, i) => {
        const on = A.kf && A.kf.oid === ob.id && A.kf.idx === i;
        h += `<i class="apKey${on ? " on" : ""}${f.ease === "hold" ? " hold" : ""}" data-kfo="${ob.id}" data-kfi="${i}" style="left:${f.t * pps + PAD}px"></i>`;
      });
      h += "</div></div>";
    });
    h += '<div class="apHead" id="apHead"></div></div></div>';
    h += '</div>';
    if (A.kf && A.showKey) {
      const ob = S.objects.find((q) => q.id === A.kf.oid);
      const f = ob && R.hasMotion(ob) ? ob.motion.frames[A.kf.idx] : null;
      if (f) {
        const n = ob.motion.frames.length, first = A.kf.idx === 0, last = A.kf.idx === n - 1;
        const fa = R.frameAbs(ob, f);
        const cur = f.ease || "";
        const FRIENDLY = [["Smooth", "cubic-bezier(.42,0,.58,1)"], ["Linear", "cubic-bezier(0,0,1,1)"], ["Fast start", "cubic-bezier(0,0,.58,1)"], ["Slow start", "cubic-bezier(.42,0,1,1)"], ["Bounce", "cubic-bezier(.175,.885,.32,1.275)"], ["Jump (no easing)", "hold"]];
        const known = FRIENDLY.some(([, v]) => v === cur);
        const saved = savedCurves.length ? `<optgroup label="Saved curves">${savedCurves.map((c) => `<option value="${esc(c.ease)}"${c.ease === cur ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</optgroup>` : "";
        const opts = (cur && !known && !savedCurves.some((c) => c.ease === cur) ? `<option value="${esc(cur)}" selected>Custom curve</option>` : "") +
          (cur ? "" : `<option value="" selected>Smooth</option>`) +
          FRIENDLY.map(([l, v]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("") + saved;
        h += `<div class="apKeyBox">
          <div class="wide apKeyHead"><b>Keyframe at ${f.t.toFixed(2)} s</b>
            <button class="apBtn" data-ap="delkey" aria-label="Delete this keyframe">Delete</button></div>
          <label class="wide">How it moves to the next keyframe<select data-kff="ease"${last ? " disabled" : ""}>${opts}</select></label>
          ${last ? "" : `<div class="wide"><button class="apBtn" data-ap="savecurve" style="height:34px">Save this curve</button></div>`}
          <label>X<input type="number" step="1" data-kff="x" value="${Math.round(fa.x)}"></label>
          <label>Y<input type="number" step="1" data-kff="y" value="${Math.round(fa.y)}"></label>
          <label>Width<input type="number" step="1" min="1" data-kff="w" value="${Math.round(fa.w)}"></label>
          <label>Height<input type="number" step="1" min="1" data-kff="h" value="${Math.round(fa.h)}"></label>
          <label>Rotate (°)<input type="number" step="1" data-kff="rot" value="${Math.round(fa.rot)}"></label>
          <label>Tilt X (°)<input type="number" step="1" data-kff="rX" value="${Math.round(fa.rX || 0)}"></label>
          <label>Tilt Y (°)<input type="number" step="1" data-kff="rY" value="${Math.round(fa.rY || 0)}"></label>
          <label>Depth (px)<input type="number" step="1" data-kff="dep" value="${Math.round(fa.dep || 0)}"></label>
          <label>Opacity %<input type="number" step="1" data-kff="op" value="${Math.round(fa.op)}"></label>
          ${fa.fill ? `<label>Colour<input type="color" data-kff="fill" value="${fa.fill}"></label>` : ""}
          ${ob.type === "rect" ? `<label>Corner radius<input type="number" step="1" min="0" data-kff="rx" value="${Math.round(fa.rx || 0)}"></label>` : ""}
          <label>Time (s)<input type="number" step="0.05" min="0" data-kff="t" value="${f.t.toFixed(2)}"></label>
        </div>`;
      }
    }
    return h;
  }
  function curveEditor(seg) {
    const cur = seg.f.ease || seg.m.ease;
    if (seg.f.ease === "hold") {
      return `<svg class="apCurve" id="apCurve" viewBox="0 0 200 200"><rect x="0" y="0" width="200" height="200" fill="#fbfbfc"/><path d="${pathFor("hold", 200, 20)}" fill="none" stroke="#17191d" stroke-width="3"/></svg>`;
    }
    const b = bezOf(cur);
    const X = (x) => 20 + x * 160, Y = (y) => 180 - y * 160;
    let grid = "";
    [0, .5, 1].forEach((v) => { grid += `<line x1="${X(v)}" y1="20" x2="${X(v)}" y2="180" stroke="#e6e8ee"/><line x1="20" y1="${Y(v)}" x2="180" y2="${Y(v)}" stroke="#e6e8ee"/>`; });
    return `<svg class="apCurve" id="apCurve" viewBox="0 0 200 200">
      <rect x="0" y="0" width="200" height="200" fill="#fbfbfc"/>${grid}
      <path d="${pathFor(seg.f.ease || seg.m.ease, 200, 20)}" fill="none" stroke="#17191d" stroke-width="3"/>
      <line x1="${X(0)}" y1="${Y(0)}" x2="${X(b[0])}" y2="${Y(b[1])}" stroke="#ff6b57" stroke-width="2"/>
      <line x1="${X(1)}" y1="${Y(1)}" x2="${X(b[2])}" y2="${Y(b[3])}" stroke="#ff6b57" stroke-width="2"/>
      <circle cx="${X(b[0])}" cy="${Y(b[1])}" r="9" fill="#ff6b57" data-h="1" style="cursor:grab"/>
      <circle cx="${X(b[2])}" cy="${Y(b[3])}" r="9" fill="#ff6b57" data-h="2" style="cursor:grab"/>
    </svg>`;
  }
  function graphHTML() {
    const seg = segment();
    if (!seg) return chipRow() + '<p class="apHint">Add an animation and a key first. Then the curve for each part of the movement is set here.</p>';
    const cur = seg.f.ease || "";
    const presets = PRESETS.map(([l, v]) => `<button class="${cur === v ? "on" : ""}" data-appreset="${esc(v)}">${`<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${pathFor(v, 100, 8)}"/></svg>`}<span>${l}</span></button>`).join("");
    const b = bezOf(seg.f.ease || seg.m.ease);
    const nums = b ? `<div class="apCurveBar">${[0, 1, 2, 3].map((i) => `<input type="number" step="0.01" data-cv="${i}" value="${b[i].toFixed(2)}" aria-label="curve value ${i + 1}">`).join("")}</div>` : "";
    return chipRow() + `<p class="apHint">${esc(nameOf(seg.ob))}: from ${seg.f.t.toFixed(2)} s to ${seg.next.t.toFixed(2)} s. Drag the orange dots, or tap a preset.</p>
      <div class="apGraphGrid"><div>${curveEditor(seg)}${nums}</div><div class="apPresets">${presets}</div></div>
      <div class="apTools"><button data-ap="previewseg">▶ Preview this part</button></div>`;
  }
  // Mode and range for a Play block under a scroll or drag hat.
  function rangeControls(b, si, bi, on) {
    const unit = on === "scroll" ? "scroll px" : "drag px";
    const mode = b.mode || "trigger";
    const at = `data-si="${si}" data-bi="${bi}"`;
    return `<span class="blkRange"><select data-bp="mode" ${at}><option value="trigger"${mode === "trigger" ? " selected" : ""}>Trigger: play fully</option><option value="follow"${mode === "follow" ? " selected" : ""}>Follow ${on === "scroll" ? "scroll" : "drag"}</option></select>` +
      `<label>from <input type="number" min="0" step="1" value="${b.from || 0}" data-bp="from" ${at}></label>` +
      (mode === "follow" ? ` <label>to <input type="number" min="0" step="1" value="${b.to || 0}" data-bp="to" ${at}></label>` : "") +
      ` <span class="muted">${unit}</span></span>`;
  }
  function blockCard(b, si, bi, on) {
    const d = BLOCKS[b.k];
    if (!d) return "";
    let ctrl = "";
    const ranged = (b.k === "play" || b.k === "playwait") && (on === "scroll" || on === "drag");
    const extra = ranged ? rangeControls(b, si, bi, on) : "";
    if (d.p === "target") {
      ctrl = `<select data-bp="target" data-si="${si}" data-bi="${bi}">${objs().map((x) => `<option value="${x.id}"${String(b.target) === String(x.id) ? " selected" : ""}>${esc(nameOf(x))}${R.hasMotion(x) ? "" : " (no animation)"}</option>`).join("")}</select>`;
    } else if (d.p === "screen") {
      ctrl = `<select data-bp="target" data-si="${si}" data-bi="${bi}">${screenList().map((s) => `<option value="${s.id}"${String(b.target) === String(s.id) ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
    } else if (d.p === "secs") {
      ctrl = `<input type="number" min="0" step="0.1" value="${b.secs}" data-bp="secs" data-si="${si}" data-bi="${bi}" aria-label="seconds"> s`;
    }
    return `<div class="blkCard cat-${d.c}" data-blk="${si}:${bi}"><span class="blkName">${d.label}</span>${ctrl}${extra}<span class="blkBtns"><button data-bup="${si}:${bi}" aria-label="Move up">↑</button><button data-bdown="${si}:${bi}" aria-label="Move down">↓</button><button data-bdel="${si}:${bi}" aria-label="Delete block">✕</button></span></div>`;
  }
  function blocksHTML() {
    let h = chipRow();
    const o = selObj();
    if (!o) return h + '<p class="apHint">Select an element to give it blocks.</p>';
    o.scripts = o.scripts || [];
    if (!o.scripts.length) {
      h += '<div class="blkScript" data-script="new"><p class="apHint" style="margin:0">Drop a yellow “When…” block here to start a script, or tap one below.</p></div>';
    }
    o.scripts.forEach((sc, si) => {
      h += `<div class="blkScript" data-script="${si}"><div class="blkHat"><select data-hat="${si}" aria-label="Start when">${HATS.map(([k, l]) => `<option value="${k}"${sc.on === k ? " selected" : ""}>${l}</option>`).join("")}</select><button class="apBtn" style="height:34px;min-width:0;padding:0 8px" data-delscript="${si}">Delete</button></div>`;
      h += sc.blocks.map((b, bi) => blockCard(b, si, bi, sc.on)).join("");
      h += `<p class="apHint" style="margin:2px 0 0 14px">${sc.blocks.length ? "Drop more blocks here" : "Drop blocks here"}</p></div>`;
    });
    h += '<div class="blkGroup">Blocks: tap, or drag into a script</div>';
    PALETTE.forEach((grp) => {
      h += `<div class="apRow blkPal"><span class="blkGroupName">${esc(grp.g)}</span>` +
        grp.items.map((it) => `<button class="cat-${it.c}" data-pal="${it.id}">${esc(it.label)}</button>`).join("") + "</div>";
    });
    return h;
  }
  // Layers while Animate is open: the same stacking the playback uses at the playhead. Up/down change the key here only.
  function layersHTML() {
    const list = R.rootsInOrder(tOfA).slice().reverse(); // top first, like the Layers sheet
    const sel = selObj();
    const rows = list.map((o) => `<li class="apLyr${sel && sel.id === o.id ? " on" : ""}" data-aplyr="${o.id}"><span>${esc(nameOf(o))}</span>` +
      `<span class="apLyrBtns"><button data-lyr="${o.id}" data-d="1" aria-label="Move up">▲</button><button data-lyr="${o.id}" data-d="-1" aria-label="Move down">▼</button></span></li>`).join("");
    return `<p class="apHint">Changes here apply to this animation only, from the playhead time. Your real layer order is not changed.</p>` +
      `<ul class="apLyrList">${rows || '<li class="apHint">No layers yet</li>'}</ul>`;
  }
  function draw() {
    if (!A.open || !root) return;
    flushCss();
    root.querySelector("#apScreen").textContent = [screenName(), (selObj() ? nameOf(selObj()) : "")].filter(Boolean).join(" · ");
    root.querySelector("#apMore").classList.toggle("hidden", !A.more);
    if (A.more) root.querySelector("#apMore").innerHTML = moreHTML();
    const tabs = [["timeline", "Timeline"], ["graph", "Graph"], ["blocks", "Blocks"], ["layers", "Layers"]];
    root.querySelector("#apTabs").innerHTML = A.tab === "timeline" ? "" : `<button data-aptab="timeline" class="on">← Timeline</button>` + tabs.filter(([k]) => k !== "timeline" && k !== A.tab).map(([k, l]) => `<button data-aptab="${k}">${l}</button>`).join("");
    root.querySelector("#apTabs").hidden = A.tab === "timeline";
    const body = root.querySelector("#apBody");
    const keep = body.scrollTop;
    body.innerHTML = A.tab === "graph" ? graphHTML() : A.tab === "blocks" ? blocksHTML() : A.tab === "layers" ? layersHTML() : timelineHTML();
    body.scrollTop = keep;
    const tlw = root.querySelector("#apTlWrap");
    if (tlw && A.tab === "timeline") tlw.scrollLeft = Math.max(0, A.t * A.pps - 120);
    moveHead();
    if (!A.playing) poseAll(A.t);
  }
  function open() {
    ensureRoot();
    A.open = true;
    document.getElementById("editor").classList.add("animOpen");
    document.querySelectorAll('[data-action="animate"]').forEach((b) => b.classList.add("active"));
    S.sheet = "closed"; S.menuOpen = false; S.elMenu = false;
    if (S.selectedId == null) {
      const first = animated()[0] || objs()[0];
      if (first) R.setSel(first.id);
    }
    root.classList.remove("hidden");
    R.render();
    draw();
  }
  function close() {
    if (!root) return;
    stop(true);
    A.open = false;
    document.getElementById("editor").classList.remove("animOpen");
    document.querySelectorAll('[data-action="animate"]').forEach((b) => b.classList.remove("active"));
    setTimeout(syncSel, 0);
    root.classList.add("hidden");
    R.render();
  }
  function selectChip(id) {
    R.setSel(id);
    S.sheet = "closed";
    if (A.kf && A.kf.oid !== id) A.kf = null;
    A.showKey = false;
    draw();
  }

  // ---------- events ----------
  function onClick(e) {
    if (A.justDragged) return;
    const mp = e.target.closest("[data-mpreset]"); if (mp) return applyPreset(mp.dataset.mpreset);
    const t = e.target;
    const ap = t.closest("[data-ap]");
    const act = ap ? ap.dataset.ap : null;
    const tab = t.closest("[data-aptab]");
    const chip = t.closest("[data-apsel]");
    const pre = t.closest("[data-appreset]");
    const pal = t.closest("[data-pal]");
    const ds = t.closest("[data-delscript]");
    const up = t.closest("[data-bup]"), down = t.closest("[data-bdown]"), del = t.closest("[data-bdel]");
    const trackEl = t.closest(".apTrack");
    const rulerEl = t.closest(".apRuler");
    const blockScript = t.closest(".blkScript");
    if (blockScript && !t.closest("select,input,button")) A.script = Number(blockScript.dataset.script);

    const lyrBtn = t.closest("[data-lyr]"), lyrRow = t.closest("[data-aplyr]");
    if (lyrBtn) { const lo = S.objects.find((q) => q.id === Number(lyrBtn.dataset.lyr)); if (lo) R.hooks.layerMove(lo, Number(lyrBtn.dataset.d)); return draw(); }
    if (lyrRow) return selectChip(Number(lyrRow.dataset.aplyr));
    if (tab) { A.tab = tab.dataset.aptab; return draw(); }
    if (chip) return selectChip(Number(chip.dataset.apsel));
    if (pal) {
      const id = pal.dataset.pal;
      if (id.startsWith("hat:")) return insertFromPalette(id);
      return insertFromPalette(id);
    }
    if (pre) {
      const seg = segment(); if (!seg) return;
      R.pushHistory(); seg.f.ease = pre.dataset.appreset; touch(); return draw();
    }
    if (ds) {
      const o = selObj(); if (!o) return;
      R.pushHistory(); o.scripts.splice(Number(ds.dataset.delscript), 1); A.script = null; compile(o); touch(); return draw();
    }
    if (up || down || del) {
      const [si, bi] = (up || down || del).dataset[up ? "bup" : down ? "bdown" : "bdel"].split(":").map(Number);
      const o = selObj(); if (!o || !o.scripts || !o.scripts[si]) return;
      const bl = o.scripts[si].blocks;
      R.pushHistory();
      if (del) bl.splice(bi, 1);
      else { const j = up ? bi - 1 : bi + 1; if (j < 0 || j >= bl.length) return; [bl[bi], bl[j]] = [bl[j], bl[bi]]; }
      compile(o); touch(); return draw();
    }
    if (trackEl && !t.closest(".apKey")) {
      const r = trackEl.getBoundingClientRect();
      return setTime(snapTime((e.clientX - r.left - PAD) / A.pps, e));
    }
    if (rulerEl) {
      const r = rulerEl.getBoundingClientRect();
      return setTime(snapTime((e.clientX - r.left - PAD) / A.pps, e));
    }
    if (!ap) return;
    switch (act) {
      case "grip": root.dataset.mini = root.dataset.mini === "1" ? "0" : "1"; return;
      case "close": return close();
      case "play": return A.playing ? stop(false) : play();
      case "rewind": return stop(true);
      case "more": A.more = !A.more; return draw();
      case "create": {
        const o = selObj(); if (!o) return;
        R.pushHistory(); ensureMotion(o); touch(); return draw();
      }
      case "addkey": return addKey();
      case "keybtn": {
        const o = selObj(); if (!o) return;
        // ◇ only adds a keyframe here, or selects the one that is already here. It never deletes:
        // deleting is the Delete button in the keyframe box, so a tap can't remove your keyframe by accident.
        if (R.hasMotion(o)) {
          const i = keyIndexAt(o, A.t);
          if (i >= 0) { A.kf = { oid: o.id, idx: i }; A.showKey = true; A.live = null; return draw(); }
        }
        return addKey();
      }
      case "loop": {
        const o = selObj(); if (!o || !R.hasMotion(o)) return;
        R.pushHistory();
        const next = { once: "loop", loop: "pingpong", pingpong: "once" }[modeOf(o.motion)];
        o.motion.mode = next; o.motion.loop = next !== "once"; touch(); stop(false); return draw();
      }
      case "openblocks": A.tab = "blocks"; A.more = false; return draw();
      case "openlayers": A.tab = "layers"; A.more = false; return draw();
      case "stepback": return stepFrame(-1);
      case "stepfwd": return stepFrame(1);
      case "zoomin": A.pps = clamp(A.pps * 1.25, 40, 320); return draw();
      case "zoomout": A.pps = clamp(A.pps / 1.25, 40, 320); return draw();
      case "frametoggle": A.frameMode = !A.frameMode; return draw();
      case "delkey": A.showKey = false; return deleteKey();
      case "opengraph": A.tab = "graph"; A.more = false; return draw();
      case "previewseg": {
        const seg = segment(); if (!seg) return;
        stop(false); A.t = seg.f.t; A.stopAt = seg.next.t; return play();
      }
      case "savecurve": {
        const o = selObj(); const f = o && R.hasMotion(o) && A.kf ? o.motion.frames[A.kf.idx] : null;
        return saveCurve(f && (f.ease || o.motion.ease));
      }
      case "copyanim": return copyAnim();
      case "pasteanim": return pasteAnim();
      case "css": return copyCSS();
      case "json": return copyJSON();
      case "video": return recordVideo();
      case "gif": return exportGif();
      case "solo": {
        A.solo = !A.solo;
        R.drawWorld(); poseAll(A.t); draw();
        return;
      }
      case "clearanim": {
        const o = selObj(); if (!o) return;
        R.pushHistory(); o.motion = null; A.kf = null; A.more = false; touch(); return draw();
      }
      default: return;
    }
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset.gif !== undefined) {
      if (t.dataset.gif === "fps") A.gifFps = Number(t.value);
      if (t.dataset.gif === "scale") A.gifScale = Number(t.value);
      if (t.dataset.gif === "loop") A.gifLoop = t.checked;
      return;
    }
    if (t.dataset.kff !== undefined) return setKeyField(t.dataset.kff, t.value);
    if (t.dataset.mo !== undefined) {
      const o = selObj(); if (!o || !R.hasMotion(o)) return;
      const m = o.motion, k = t.dataset.mo;
      R.pushHistory();
      if (k === "dur") m.dur = Math.max(0.1, Number(t.value) || 2);
      else if (k === "fps") m.fps = Number(t.value) || 12;
      else if (k === "start") m.start = t.value;
      else if (k === "loop") { m.loop = t.checked; m.mode = t.checked ? "loop" : "once"; }
      else if (k === "mode") { m.mode = t.value; m.loop = t.value !== "once"; }
      else if (k === "frameMode") A.frameMode = t.checked;
      touch(); return softRefresh();
    }
    if (t.dataset.cv !== undefined) {
      const seg = segment(); if (!seg) return;
      const b = bezOf(seg.f.ease || seg.m.ease).slice();
      b[Number(t.dataset.cv)] = Number(t.value) || 0;
      R.pushHistory(); seg.f.ease = `cubic-bezier(${b.map((v) => +v.toFixed(3)).join(",")})`; touch(); return refreshCurve();
    }
    if (t.dataset.hat !== undefined) {
      const o = selObj(); if (!o || !o.scripts[Number(t.dataset.hat)]) return;
      R.pushHistory(); o.scripts[Number(t.dataset.hat)].on = t.value; compile(o); touch(); return;
    }
    if (t.dataset.bp !== undefined) {
      const o = selObj(); if (!o || !o.scripts) return;
      const b = o.scripts[Number(t.dataset.si)].blocks[Number(t.dataset.bi)];
      if (!b) return;
      R.pushHistory();
      const bp = t.dataset.bp;
      if (bp === "secs") b.secs = Math.max(0, Number(t.value) || 0);
      else if (bp === "from" || bp === "to") b[bp] = Math.max(0, Number(t.value) || 0);
      else if (bp === "mode") b.mode = t.value;
      else b.target = t.value;
      compile(o); touch(); if (bp === "mode") draw(); return;
    }
  }

  function onDown(e) {
    const key = e.target.closest(".apKey");
    if (key) {
      const ob = S.objects.find((q) => q.id === Number(key.dataset.kfo));
      if (!ob || !R.hasMotion(ob)) return;
      const idx = Number(key.dataset.kfi);
      const st = { kind: "key", ob, idx, x0: e.clientX, t0: ob.motion.frames[idx].t, moved: false };
      return startPointer(st, e);
    }
    if (e.target.closest("#apHead, .apRuler")) {
      const st = { kind: "head" };
      startPointer(st, e);
      onMove(e); // jump the playhead to the touch point right away
      return;
    }
    if (e.target.closest("[data-ap='grip']")) return;
    if (e.target.closest("[data-curve], #apCurve")) {
      const h = e.target.closest("[data-h]");
      if (!h) return;
      const seg = segment(); if (!seg) return;
      return startPointer({ kind: "handle", h: Number(h.dataset.h), seg, svg: root.querySelector("#apCurve"), moved: false }, e);
    }
    const pal = e.target.closest("[data-pal]");
    if (pal) {
      const label = pal.textContent.trim();
      return startPointer({ kind: "pal", id: pal.dataset.pal, label, cat: pal.className }, e);
    }
    const card = e.target.closest("[data-blk]");
    if (card && !e.target.closest("select,input,button")) {
      const [si, bi] = card.dataset.blk.split(":").map(Number);
      return startPointer({ kind: "card", si, bi, label: card.querySelector(".blkName").textContent, cat: card.className }, e);
    }
  }
  // Pointer handling for keys, the playhead, curve handles and block drags.
  function startPointer(st, e) {
    st.x0 = st.x0 != null ? st.x0 : e.clientX;
    st.y0 = e.clientY;
    st.moved = false;
    drag = st;
    if (st.kind === "pal" || st.kind === "card") { /* decided on move: tap vs drag */ }
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }
  function cleanup() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  }
  function onCancel() { cleanup(); if (drag && drag.ghost) drag.ghost.remove(); drag = null; }
  function dropZoneAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest(".blkScript") : null;
  }
  function onMove(e) {
    const d = drag; if (!d) return;
    const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
    if (d.kind === "key") {
      if (!d.moved && dist < 4) return;
      const m = d.ob.motion, f = m.frames[d.idx], fps = fpsOf(d.ob);
      if (!d.moved) { d.moved = true; R.pushHistory(); }
      e.preventDefault();
      const dt = (e.clientX - d.x0) / A.pps;
      const lo = d.idx > 0 ? m.frames[d.idx - 1].t + 1 / fps : 0;
      const hi = d.idx < m.frames.length - 1 ? m.frames[d.idx + 1].t - 1 / fps : Infinity;
      let nt = Math.round((d.t0 + dt) * fps) / fps;
      nt = clamp(nt, lo, hi);
      f.t = nt;
      if (nt > m.dur) m.dur = nt;
      const el = root.querySelector(`[data-kfo="${d.ob.id}"][data-kfi="${d.idx}"]`);
      if (el) el.style.left = (nt * A.pps) + "px";
      moveHead();
      return;
    }
    if (d.kind === "head") {
      e.preventDefault();
      const wrap = root.querySelector("#apTlWrap");
      if (!wrap) return;
      const r = wrap.getBoundingClientRect();
      const x = e.clientX - r.left + wrap.scrollLeft - 86 - PAD;
      if (A.playing) stop(false);
      A.t = snapTime(clamp(Math.round(x / A.pps * 1000) / 1000, 0, timelineLen()), e); A.live = null;
      poseAll(A.t); moveHead();
      return;
    }
    if (d.kind === "handle") {
      e.preventDefault();
      const r = d.svg.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width * 200, py = (e.clientY - r.top) / r.height * 200;
      const x = clamp((px - 20) / 160, 0, 1), y = clamp((180 - py) / 160, -0.6, 1.6);
      const b = bezOf(d.seg.f.ease || d.seg.m.ease).slice();
      b[d.h === 1 ? 0 : 2] = +x.toFixed(3);
      b[d.h === 1 ? 1 : 3] = +y.toFixed(3);
      if (!d.moved) { d.moved = true; R.pushHistory(); }
      d.seg.f.ease = `cubic-bezier(${b.map((v) => +v.toFixed(3)).join(",")})`;
      d.svg.outerHTML = curveEditor(d.seg);
      d.svg = root.querySelector("#apCurve");
      return;
    }
    if (d.kind === "pal" || d.kind === "card") {
      if (!d.moved) {
        if (dist < 6) return;
        d.moved = true;
        const g = document.createElement("div");
        g.className = `blkCard blkGhost ${d.cat.split(" ").find((c) => c.startsWith("cat-")) || ""}`;
        g.textContent = d.label;
        document.body.appendChild(g);
        d.ghost = g;
      }
      e.preventDefault();
      d.ghost.style.left = e.clientX + "px";
      d.ghost.style.top = (e.clientY - 22) + "px";
      const zone = dropZoneAt(e.clientX, e.clientY);
      root.querySelectorAll(".blkScript.drop").forEach((z) => { if (z !== zone) z.classList.remove("drop"); });
      if (zone) zone.classList.add("drop");
    }
  }
  function insertIndex(zone, y) {
    const cards = [...zone.querySelectorAll(".blkCard")];
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) return i;
    }
    return cards.length;
  }
  function onUp(e) {
    cleanup();
    const d = drag; drag = null;
    if (!d) return;
    if (d.ghost) d.ghost.remove();
    root.querySelectorAll(".blkScript.drop").forEach((z) => z.classList.remove("drop"));
    if (d.kind === "key") {
      // Selecting a keyframe also moves the playhead to it, so the canvas shows that keyframe
      // and any move or value change applies to it (like Figma and CapCut).
      const f = d.ob.motion.frames[d.idx];
      if (!d.moved) { A.kf = { oid: d.ob.id, idx: d.idx }; A.showKey = true; A.justDragged = false; }
      else { A.kf = { oid: d.ob.id, idx: d.idx }; A.showKey = true; A.justDragged = true; setTimeout(() => { A.justDragged = false; }, 0); }
      if (f) { if (A.playing) stop(false); A.t = f.t; A.live = null; poseAll(A.t); }
      return draw();
    }
    if (d.kind === "head") return;
    if (d.kind === "handle") { touch(); return draw(); }
    if (!d.moved) return; // a tap: the click handler does the work
    A.justDragged = true;
    setTimeout(() => { A.justDragged = false; }, 0);
    const o = selObj(); if (!o) return;
    const zone = dropZoneAt(e.clientX, e.clientY);
    if (d.kind === "pal") {
      if (d.id.startsWith("hat:")) return insertFromPalette(d.id);
      if (!zone) return;
      const si = zone.dataset.script === "new" ? null : Number(zone.dataset.script);
      return insertFromPalette(d.id, si, si == null ? null : insertIndex(zone, e.clientY));
    }
    if (d.kind === "card") {
      o.scripts = o.scripts || [];
      const src = o.scripts[d.si]; if (!src) return;
      R.pushHistory();
      if (!zone) { src.blocks.splice(d.bi, 1); }
      else {
        const dst = Number(zone.dataset.script);
        let bi = insertIndex(zone, e.clientY);
        const [blk] = src.blocks.splice(d.bi, 1);
        if (dst === d.si && d.bi < bi) bi -= 1;
        o.scripts[dst].blocks.splice(bi, 0, blk);
      }
      compile(o); touch(); return draw();
    }
  }

  // Dock button and playback sync
  document.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="animate"]')) { e.preventDefault(); open(); }
  });
  // Re-read the panel when the selection changes on the canvas, and show the poses of the current time.
  setInterval(() => {
    if (!A.open) return;
    if (S.selectedId !== A.lastSel) {
      A.lastSel = S.selectedId;
      if (A.kf && A.kf.oid !== S.selectedId) A.kf = null;
      draw();
    }
  }, 300);
  // After the user edits on the canvas (drag, resize), refresh the panel. Taps inside the panel handle themselves.
  document.addEventListener("pointerup", (e) => {
    if (!A.open || !root || root.contains(e.target) || A.playing) return;
    setTimeout(draw, 30);
  }, true);
})();
