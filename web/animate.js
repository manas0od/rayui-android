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
    ["hover", "When hovered"],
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
      const end = R.NEUTRAL(2); end.auto = true; // placeholder: follows the newest position until you move it
      o.motion = { dur: 2, loop: false, ease: "ease-in-out", start: "load", fps: 12, frames: [R.NEUTRAL(0), end] };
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
  function poseAll(t) {
    animated().forEach((o) => {
      const m = o.motion, node = R.nodeOf(o.id);
      if (!node) return;
      let tt = Math.max(0, t - (m.delay || 0));
      tt = m.loop ? tt % m.dur : Math.min(tt, m.dur);
      R.applyPose(node, R.poseAt(m, tt));
    });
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
  function moveHead() {
    if (!root) return;
    const h = root.querySelector("#apHead");
    if (h) h.style.left = (A.t * A.pps + PAD) + "px";
    const tm = root.querySelector("#apTime");
    if (tm) tm.textContent = A.t.toFixed(2) + " / " + timelineLen().toFixed(2) + " s";
    const pb = root.querySelector("#apPlay");
    if (pb) { pb.textContent = A.playing ? "❚❚" : "▶"; pb.classList.toggle("on", A.playing); pb.setAttribute("aria-label", A.playing ? "Pause" : "Play"); }
  }
  function play() {
    if (A.playing) return;
    const L = A.stopAt != null ? A.stopAt : timelineLen();
    if (A.t >= L) A.t = A.stopAt != null ? A.t : 0;
    const loops = animated().some((o) => o.motion.loop);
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
    A.t = clamp(Math.round(t * 1000) / 1000, 0, timelineLen());
    poseAll(A.t); moveHead();
  }
  function stepFrame(dir) {
    const o = selObj() || animated()[0];
    setTime(A.t + dir / fpsOf(o));
  }

  // ---------- keyframes ----------
  // Sets the key at time t. The last key is a placeholder (auto) that keeps the newest position, so the
  // element stays where the last movement left it. Moving the element later replaces it.
  function setKeyAt(o, t, v) {
    const m = o.motion, fps = fpsOf(o);
    t = clamp(Math.round(t * fps) / fps, 0, m.dur);
    const same = (f) => Math.abs(f.t - t) < 1e-6;
    let idx = m.frames.findIndex(same);
    if (idx < 0) {
      m.frames.push({ t, dx: v.dx, dy: v.dy, rot: v.rot, scale: v.scale, op: v.op });
      m.frames.sort((a, b) => a.t - b.t);
      idx = m.frames.findIndex(same);
      if (A.frameMode) {
        m.frames[idx].ease = "hold";
        if (idx > 0) m.frames[idx - 1].ease = "hold";
      }
    } else {
      Object.assign(m.frames[idx], { dx: v.dx, dy: v.dy, rot: v.rot, scale: v.scale, op: v.op });
    }
    const end = m.frames[m.frames.length - 1];
    if (end.auto) {
      if (end.t > t + 1e-6) { end.dx = v.dx; end.dy = v.dy; }
      else if (same(end)) delete end.auto;
    }
    return idx;
  }
  // A move on the canvas while the panel is open becomes a key at the playhead, like Figma and CapCut.
  // The element is put back at its base spot; only the key holds the movement.
  let canvasSnap = null;
  function snapPositions() {
    if (!A.open || A.playing) return null;
    const map = new Map();
    animated().forEach((o) => map.set(o.id, { x: o.x, y: o.y }));
    return map.size ? map : null;
  }
  function autoKeyFromDrag(snap) {
    if (!A.open) return;
    const fps = (o) => fpsOf(o);
    let made = null;
    animated().forEach((o) => {
      const s = snap.get(o.id);
      if (!s) return;
      const dx = o.x - s.x, dy = o.y - s.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      o.x = s.x; o.y = s.y;
      const m = o.motion;
      const t = clamp(Math.round(A.t * fps(o)) / fps(o), 0, m.dur);
      const pose = R.poseAt(m, t);
      const idx = setKeyAt(o, t, { dx: Math.round(pose.dx + dx), dy: Math.round(pose.dy + dy), rot: pose.rot, scale: pose.scale, op: pose.op });
      made = { oid: o.id, idx };
    });
    if (made) { A.kf = made; touch(); draw(); }
  }
  document.addEventListener("pointerdown", (e) => {
    if (!A.open || !e.target.closest || !e.target.closest("#canvas")) return;
    canvasSnap = snapPositions();
  }, true);
  document.addEventListener("pointerup", () => {
    const snap = canvasSnap;
    canvasSnap = null;
    if (snap) setTimeout(() => autoKeyFromDrag(snap), 0); // after the app has finished its own drag
  }, true);

  function addKey() {
    const o = selObj();
    if (!o) return flash("Select an element first.");
    ensureMotion(o);
    const m = o.motion;
    const t = Math.round(A.t * fpsOf(o)) / fpsOf(o);
    const existing = m.frames.findIndex((f) => Math.abs(f.t - t) < 1e-6);
    if (existing >= 0) { A.kf = { oid: o.id, idx: existing }; return draw(); }
    if (t <= 0) return flash("The first key is at 0 s. Move the playhead forward to add one.");
    R.pushHistory();
    if (t > m.dur) { m.dur = t; m.frames[m.frames.length - 1].t = t; }
    const pose = R.poseAt(m, t);
    const idx = setKeyAt(o, t, { dx: Math.round(pose.dx), dy: Math.round(pose.dy), rot: Math.round(pose.rot), scale: Math.round(pose.scale), op: Math.round(pose.op) });
    A.kf = { oid: o.id, idx };
    touch();
    draw();
  }
  function deleteKey() {
    if (!A.kf) return;
    const o = S.objects.find((q) => q.id === A.kf.oid);
    if (!o || !R.hasMotion(o)) return;
    const m = o.motion;
    if (A.kf.idx === 0 || A.kf.idx === m.frames.length - 1) return flash("The first and last keys stay. Delete the whole animation instead.");
    R.pushHistory();
    m.frames.splice(A.kf.idx, 1);
    A.kf = null;
    touch();
    draw();
  }
  function setKeyField(field, raw) {
    if (!A.kf) return;
    const o = S.objects.find((q) => q.id === A.kf.oid);
    if (!o || !R.hasMotion(o)) return;
    const m = o.motion, i = A.kf.idx, f = m.frames[i];
    R.pushHistory();
    delete f.auto;
    if (field === "ease") {
      if (i < m.frames.length - 1) f.ease = raw;
    } else if (field === "t") {
      if (i === 0) return draw();
      const lo = i > 0 ? m.frames[i - 1].t : 0, hi = i < m.frames.length - 1 ? m.frames[i + 1].t : Infinity;
      const v = clamp(Number(raw) || 0, lo + 1 / fpsOf(o), i === m.frames.length - 1 ? Infinity : hi - 1 / fpsOf(o));
      f.t = Math.round(v * 1000) / 1000;
      if (i === m.frames.length - 1) m.dur = f.t;
    } else {
      const v = Number(raw);
      if (!isNaN(v)) f[field] = v;
    }
    touch();
    softRefresh();
  }

  // ---------- blocks: scripts compile to triggers ----------
  function screenIdOf(v) {
    const s = screenList().find((x) => String(x.id) === String(v));
    return s ? s.id : null;
  }
  function toTrigger(b, on) {
    const base = { on };
    const tgt = b.target === undefined || b.target === "" ? null : Number(b.target);
    switch (b.k) {
      case "play": return tgt == null ? null : { ...base, act: "play", target: tgt };
      case "playwait": return tgt == null ? null : { ...base, act: "play", target: tgt, await: true };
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
    return b;
  }
  function insertFromPalette(id, si, bi) {
    const o = selObj();
    if (!o) return flash("Select an element first.");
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
        '<div class="apTitle"><b>Animate</b><span id="apScreen"></span></div>' +
        '<button class="apBtn" data-ap="rewind" aria-label="Back to start">⏮</button>' +
        '<button class="apBtn" data-ap="play" id="apPlay" aria-label="Play">▶</button>' +
        '<span class="apTime" id="apTime"></span>' +
        '<button class="apBtn" data-ap="more" aria-label="More settings">⋯</button>' +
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
  function moreHTML() {
    const o = selObj();
    if (!o || !R.hasMotion(o)) return '<p class="apHint wide">Select an element that has an animation to change its settings.</p>';
    const m = o.motion;
    const fpsOpts = [6, 12, 24, 30].map((v) => `<option value="${v}"${m.fps === v ? " selected" : ""}>${v} fps</option>`).join("");
    return `<label>Length (s)<input type="number" step="0.1" min="0.1" data-mo="dur" value="${m.dur}"></label>
      <label>Frames per second<select data-mo="fps">${fpsOpts}</select></label>
      <label class="wide">Starts<select data-mo="start"><option value="load"${m.start !== "block" ? " selected" : ""}>When the screen opens</option><option value="block"${m.start === "block" ? " selected" : ""}>Only when a Play block runs it</option></select></label>
      <label class="chk"><input type="checkbox" data-mo="loop"${m.loop ? " checked" : ""}> Loop</label>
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
    let h = chipRow();
    h += '<div class="apTools">';
    if (o && !R.hasMotion(o)) h += `<button class="on" data-ap="create">+ Animate ${esc(nameOf(o))}</button>`;
    else if (o) h += `<button class="on" data-ap="addkey">◆ Add key here</button>`;
    h += `<button data-ap="stepback">◀ Frame</button><button data-ap="stepfwd">Frame ▶</button>`;
    h += `<button data-ap="frametoggle" class="${A.frameMode ? "on" : ""}">Frame by frame: ${A.frameMode ? "on" : "off"}</button>`;
    h += '<button data-ap="zoomout">−</button><button data-ap="zoomin">+</button></div>';
    if (!animated().length) {
      h += '<p class="apHint">1. Select an element. 2. Tap “+ Animate”. A key at 0 s is added for you.</p>';
    } else {
      h += '<p class="apHint">Move the playhead to a time, then drag the element on the canvas. A key is added for you.</p>';
    }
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
    if (A.kf) {
      const ob = S.objects.find((q) => q.id === A.kf.oid);
      const f = ob && R.hasMotion(ob) ? ob.motion.frames[A.kf.idx] : null;
      if (f) {
        const n = ob.motion.frames.length, first = A.kf.idx === 0, last = A.kf.idx === n - 1;
        const cur = f.ease || "";
        const presetOpts = PRESETS.map(([l, v]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("");
        const custom = cur && !PRESETS.some(([, v]) => v === cur) ? `<option value="${esc(cur)}" selected>Custom curve</option>` : "";
        h += `<div style="height:10px"></div><div class="apKeyBox">
          <label>Time (s)<input type="number" step="0.05" min="0" data-kff="t" value="${f.t.toFixed(2)}"${first ? " disabled" : ""}></label>
          <label>Opacity %<input type="number" step="1" data-kff="op" value="${Math.round(f.op)}"></label>
          <label>Move X (px)<input type="number" step="1" data-kff="dx" value="${Math.round(f.dx)}"></label>
          <label>Move Y (px)<input type="number" step="1" data-kff="dy" value="${Math.round(f.dy)}"></label>
          <label>Scale %<input type="number" step="1" data-kff="scale" value="${Math.round(f.scale)}"></label>
          <label>Rotate (°)<input type="number" step="1" data-kff="rot" value="${Math.round(f.rot)}"></label>
          <label class="wide">Easing to the next key<select data-kff="ease"${last ? " disabled" : ""}>${custom}${presetOpts}</select></label>
          <div class="wide" style="display:flex;gap:6px"><button class="apBtn" style="flex:1;height:36px" data-ap="opengraph">Edit curve</button><button class="apBtn" style="flex:1;height:36px" data-ap="delkey"${first || last ? " disabled" : ""}>Delete key</button></div>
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
  function blockCard(b, si, bi) {
    const d = BLOCKS[b.k];
    if (!d) return "";
    let ctrl = "";
    if (d.p === "target") {
      ctrl = `<select data-bp="target" data-si="${si}" data-bi="${bi}">${objs().map((x) => `<option value="${x.id}"${String(b.target) === String(x.id) ? " selected" : ""}>${esc(nameOf(x))}${R.hasMotion(x) ? "" : " (no animation)"}</option>`).join("")}</select>`;
    } else if (d.p === "screen") {
      ctrl = `<select data-bp="target" data-si="${si}" data-bi="${bi}">${screenList().map((s) => `<option value="${s.id}"${String(b.target) === String(s.id) ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>`;
    } else if (d.p === "secs") {
      ctrl = `<input type="number" min="0" step="0.1" value="${b.secs}" data-bp="secs" data-si="${si}" data-bi="${bi}" aria-label="seconds"> s`;
    }
    return `<div class="blkCard cat-${d.c}" data-blk="${si}:${bi}"><span class="blkName">${d.label}</span>${ctrl}<span class="blkBtns"><button data-bup="${si}:${bi}" aria-label="Move up">↑</button><button data-bdown="${si}:${bi}" aria-label="Move down">↓</button><button data-bdel="${si}:${bi}" aria-label="Delete block">✕</button></span></div>`;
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
      h += sc.blocks.map((b, bi) => blockCard(b, si, bi)).join("");
      h += `<p class="apHint" style="margin:2px 0 0 14px">${sc.blocks.length ? "Drop more blocks here" : "Drop blocks here"}</p></div>`;
    });
    h += '<div class="blkGroup">Blocks: tap, or drag into a script</div>';
    PALETTE.forEach((grp) => {
      h += `<div class="apRow blkPal"><span class="blkGroupName">${esc(grp.g)}</span>` +
        grp.items.map((it) => `<button class="cat-${it.c}" data-pal="${it.id}">${esc(it.label)}</button>`).join("") + "</div>";
    });
    return h;
  }
  function draw() {
    if (!A.open || !root) return;
    flushCss();
    root.querySelector("#apScreen").textContent = [screenName(), (selObj() ? nameOf(selObj()) : "")].filter(Boolean).join(" · ");
    root.querySelector("#apMore").classList.toggle("hidden", !A.more);
    if (A.more) root.querySelector("#apMore").innerHTML = moreHTML();
    const tabs = [["timeline", "Timeline"], ["graph", "Graph"], ["blocks", "Blocks"]];
    root.querySelector("#apTabs").innerHTML = tabs.map(([k, l]) => `<button data-aptab="${k}" class="${A.tab === k ? "on" : ""}">${l}</button>`).join("");
    const body = root.querySelector("#apBody");
    const keep = body.scrollTop;
    body.innerHTML = A.tab === "graph" ? graphHTML() : A.tab === "blocks" ? blocksHTML() : timelineHTML();
    body.scrollTop = keep;
    const tlw = root.querySelector("#apTlWrap");
    if (tlw && A.tab === "timeline") tlw.scrollLeft = Math.max(0, A.t * A.pps - 120);
    moveHead();
    if (!A.playing) poseAll(A.t);
  }
  function open() {
    ensureRoot();
    A.open = true;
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
    root.classList.add("hidden");
    R.render();
  }
  function selectChip(id) {
    R.setSel(id);
    S.sheet = "closed";
    if (A.kf && A.kf.oid !== id) A.kf = null;
    draw();
  }

  // ---------- events ----------
  function onClick(e) {
    if (A.justDragged) return;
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
      return setTime((e.clientX - r.left - PAD) / A.pps);
    }
    if (rulerEl) {
      const r = rulerEl.getBoundingClientRect();
      return setTime((e.clientX - r.left - PAD) / A.pps);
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
      case "stepback": return stepFrame(-1);
      case "stepfwd": return stepFrame(1);
      case "zoomin": A.pps = clamp(A.pps * 1.25, 40, 320); return draw();
      case "zoomout": A.pps = clamp(A.pps / 1.25, 40, 320); return draw();
      case "frametoggle": A.frameMode = !A.frameMode; return draw();
      case "delkey": return deleteKey();
      case "opengraph": A.tab = "graph"; return draw();
      case "previewseg": {
        const seg = segment(); if (!seg) return;
        stop(false); A.t = seg.f.t; A.stopAt = seg.next.t; return play();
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
    if (t.dataset.kff !== undefined) return setKeyField(t.dataset.kff, t.value);
    if (t.dataset.mo !== undefined) {
      const o = selObj(); if (!o || !R.hasMotion(o)) return;
      const m = o.motion, k = t.dataset.mo;
      R.pushHistory();
      if (k === "dur") { m.dur = Math.max(0.1, Number(t.value) || 2); m.frames[m.frames.length - 1].t = m.dur; m.frames.forEach((f) => { if (f.t > m.dur) f.t = m.dur; }); }
      else if (k === "fps") m.fps = Number(t.value) || 12;
      else if (k === "start") m.start = t.value;
      else if (k === "loop") m.loop = t.checked;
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
      if (t.dataset.bp === "secs") b.secs = Math.max(0, Number(t.value) || 0);
      else b.target = t.value;
      compile(o); touch(); return;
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
    if (e.target.closest("#apHead")) return startPointer({ kind: "head" }, e);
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
      if (d.idx === 0) return;
      nt = clamp(nt, lo, hi);
      f.t = nt;
      if (d.idx === m.frames.length - 1) m.dur = nt;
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
      A.t = clamp(Math.round(x / A.pps * 1000) / 1000, 0, timelineLen());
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
      if (!d.moved) { A.kf = { oid: d.ob.id, idx: d.idx }; A.justDragged = false; }
      else { A.justDragged = true; setTimeout(() => { A.justDragged = false; }, 0); }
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
