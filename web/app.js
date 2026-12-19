/* UIForge v1 editor
 * Plain script, no modules, so it runs when index.html is opened through any
 * static server (and is easy to edit in Acode).
 * Coordinates: objects live in "world" space; the <g id="world"> transform maps
 * world -> screen using zoom and pan.
 */
(() => {
  "use strict";

  const svg = document.getElementById("canvas");
  const world = document.getElementById("world");
  const layersEl = document.getElementById("layers");
  const propsEl = document.getElementById("props");
  const zoomLabel = document.getElementById("zoomLabel");
  const hint = document.getElementById("hint");
  const STORAGE_KEY = "uiforge-v1";
  const ACCENT = "#ff6b57";

  const TOOL_HINTS = {
    select: "Click to select. Drag a screen corner to move that screen. Drag on empty space to select.",
    ngon: "Tap the center, then tap a corner. Then pick the number of sides.",
    rect: "Drag on the canvas to draw a rectangle.",
    ellipse: "Drag on the canvas to draw a circle or oval. Drag the centre dot outward to cut a hole (donut).",
    
    text: "Click on the canvas to place text. Edit it in Properties.",
    poly: "Tap to add corners, or drag to trace a freehand outline. Enter or double-click closes a tapped polygon.",
    cut: "Drag a line across a shape. It must cross the shape's edge twice; the shape is cut into two pieces.",
    hand: "Drag to pan. Pinch or scroll to zoom."
  };

  const state = {
    objects: [],
    selectedId: null,
    tool: "select",
    zoom: 1,
    panX: 60,
    panY: 40,
    draft: null, // points of an unfinished polygon
    proto: false, // Prototype view: all screens side by side
    overlays: [], // screens open on top of the current one (Play mode)
    navStack: [], // screens to go back to (Play mode)
    preview: false, // animation preview mode (editing disabled)
    selectedIds: [], multiSelect: false,
    view: "home", sheet: "closed", menuOpen: false, ngon: null, elMenu: false, scroll: 0, cropMode: false, hidden: new Set(), screens: [], activeScreen: null, playState: {}
  };

  // ---------- animation presets (Tier 1) ----------
  // One shared keyframe sheet: used by the editor preview AND the HTML export.
  const PRESETS = ["none", "fadeIn", "slideUp", "slideLeft", "pulse", "bounce", "spin", "custom"];
  const EASINGS = ["ease-out", "ease-in-out", "ease-in", "linear", "ease"];
  const KEYFRAMES = [
    "@keyframes uf-fadeIn{from{opacity:0}to{opacity:1}}",
    "@keyframes uf-slideUp{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}",
    "@keyframes uf-slideLeft{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}",
    "@keyframes uf-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}",
    "@keyframes uf-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-24px)}}",
    "@keyframes uf-spin{to{transform:rotate(360deg)}}"
  ].join("\n    ");
  const kfStyle = document.createElement("style");
  kfStyle.textContent = KEYFRAMES;
  document.head.appendChild(kfStyle);

  // 50 UI fonts + Noto Sans Malayalam bundled in /fonts (work on every Android phone). "(device)" entries keep older projects' fonts selectable.
  const FONTS = [["System", "system-ui, sans-serif", "Sans"], ["Inter", "'Inter', system-ui, sans-serif", "Sans"], ["Roboto", "'Roboto', system-ui, sans-serif", "Sans"], ["Poppins", "'Poppins', system-ui, sans-serif", "Sans"], ["Open Sans", "'Open Sans', system-ui, sans-serif", "Sans"], ["Montserrat", "'Montserrat', system-ui, sans-serif", "Sans"], ["Lato", "'Lato', system-ui, sans-serif", "Sans"], ["Nunito", "'Nunito', system-ui, sans-serif", "Rounded"], ["Raleway", "'Raleway', system-ui, sans-serif", "Sans"], ["Work Sans", "'Work Sans', system-ui, sans-serif", "Sans"], ["DM Sans", "'DM Sans', system-ui, sans-serif", "Sans"], ["Manrope", "'Manrope', system-ui, sans-serif", "Sans"], ["Plus Jakarta Sans", "'Plus Jakarta Sans', system-ui, sans-serif", "Sans"], ["Outfit", "'Outfit', system-ui, sans-serif", "Sans"], ["Sora", "'Sora', system-ui, sans-serif", "Sans"], ["Urbanist", "'Urbanist', system-ui, sans-serif", "Sans"], ["Lexend", "'Lexend', system-ui, sans-serif", "Sans"], ["Figtree", "'Figtree', system-ui, sans-serif", "Sans"], ["Source Sans 3", "'Source Sans 3', system-ui, sans-serif", "Sans"], ["IBM Plex Sans", "'IBM Plex Sans', system-ui, sans-serif", "Sans"], ["Noto Sans", "'Noto Sans', system-ui, sans-serif", "Sans"], ["Rubik", "'Rubik', system-ui, sans-serif", "Rounded"], ["Karla", "'Karla', system-ui, sans-serif", "Sans"], ["Mulish", "'Mulish', system-ui, sans-serif", "Sans"], ["Quicksand", "'Quicksand', system-ui, sans-serif", "Rounded"], ["Cabin", "'Cabin', system-ui, sans-serif", "Sans"], ["Barlow", "'Barlow', system-ui, sans-serif", "Sans"], ["Archivo", "'Archivo', system-ui, sans-serif", "Sans"], ["Public Sans", "'Public Sans', system-ui, sans-serif", "Sans"], ["Red Hat Display", "'Red Hat Display', system-ui, sans-serif", "Sans"], ["Libre Franklin", "'Libre Franklin', system-ui, sans-serif", "Sans"], ["Josefin Sans", "'Josefin Sans', system-ui, sans-serif", "Sans"], ["Space Grotesk", "'Space Grotesk', system-ui, sans-serif", "Sans"], ["Hanken Grotesk", "'Hanken Grotesk', system-ui, sans-serif", "Sans"], ["Be Vietnam Pro", "'Be Vietnam Pro', system-ui, sans-serif", "Sans"], ["Jost", "'Jost', system-ui, sans-serif", "Sans"], ["Oswald", "'Oswald', Impact, sans-serif", "Display"], ["Bebas Neue", "'Bebas Neue', Impact, sans-serif", "Display"], ["Anton", "'Anton', Impact, sans-serif", "Display"], ["Playfair Display", "'Playfair Display', Georgia, serif", "Serif"], ["Merriweather", "'Merriweather', Georgia, serif", "Serif"], ["Lora", "'Lora', Georgia, serif", "Serif"], ["DM Serif Display", "'DM Serif Display', Georgia, serif", "Serif"], ["Cormorant Garamond", "'Cormorant Garamond', Georgia, serif", "Serif"], ["JetBrains Mono", "'JetBrains Mono', ui-monospace, monospace", "Mono"], ["Fira Code", "'Fira Code', ui-monospace, monospace", "Mono"], ["IBM Plex Mono", "'IBM Plex Mono', ui-monospace, monospace", "Mono"], ["Space Mono", "'Space Mono', ui-monospace, monospace", "Mono"], ["Caveat", "'Caveat', cursive", "Script"], ["Pacifico", "'Pacifico', cursive", "Script"], ["Dancing Script", "'Dancing Script', cursive", "Script"], ["Noto Sans Malayalam", "'Noto Sans Malayalam', system-ui, sans-serif", "Malayalam"], ["Georgia (device)", "Georgia, serif", "Device"], ["Times (device)", "'Times New Roman', serif", "Device"], ["Trebuchet (device)", "'Trebuchet MS', sans-serif", "Device"], ["Impact (device)", "Impact, sans-serif", "Device"], ["Comic Sans (device)", "'Comic Sans MS', cursive", "Device"], ["Mono (device)", "ui-monospace, Menlo, monospace", "Device"]];
  const GFONT = {"Inter": "Inter:wght@400;700", "Roboto": "Roboto:wght@400;700", "Poppins": "Poppins:wght@400;700", "Open Sans": "Open+Sans:wght@400;700", "Montserrat": "Montserrat:wght@400;700", "Lato": "Lato:wght@400;700", "Nunito": "Nunito:wght@400;700", "Raleway": "Raleway:wght@400;700", "Work Sans": "Work+Sans:wght@400;700", "DM Sans": "DM+Sans:wght@400;700", "Manrope": "Manrope:wght@400;700", "Plus Jakarta Sans": "Plus+Jakarta+Sans:wght@400;700", "Outfit": "Outfit:wght@400;700", "Sora": "Sora:wght@400;700", "Urbanist": "Urbanist:wght@400;700", "Lexend": "Lexend:wght@400;700", "Figtree": "Figtree:wght@400;700", "Source Sans 3": "Source+Sans+3:wght@400;700", "IBM Plex Sans": "IBM+Plex+Sans:wght@400;700", "Noto Sans": "Noto+Sans:wght@400;700", "Rubik": "Rubik:wght@400;700", "Karla": "Karla:wght@400;700", "Mulish": "Mulish:wght@400;700", "Quicksand": "Quicksand:wght@400;700", "Cabin": "Cabin:wght@400;700", "Barlow": "Barlow:wght@400;700", "Archivo": "Archivo:wght@400;700", "Public Sans": "Public+Sans:wght@400;700", "Red Hat Display": "Red+Hat+Display:wght@400;700", "Libre Franklin": "Libre+Franklin:wght@400;700", "Josefin Sans": "Josefin+Sans:wght@400;700", "Space Grotesk": "Space+Grotesk:wght@400;700", "Hanken Grotesk": "Hanken+Grotesk:wght@400;700", "Be Vietnam Pro": "Be+Vietnam+Pro:wght@400;700", "Jost": "Jost:wght@400;700", "Oswald": "Oswald:wght@400;700", "Bebas Neue": "Bebas+Neue", "Anton": "Anton", "Playfair Display": "Playfair+Display:wght@400;700", "Merriweather": "Merriweather:wght@400;700", "Lora": "Lora:wght@400;700", "DM Serif Display": "DM+Serif+Display", "Cormorant Garamond": "Cormorant+Garamond:wght@400;700", "JetBrains Mono": "JetBrains+Mono:wght@400;700", "Fira Code": "Fira+Code:wght@400;700", "IBM Plex Mono": "IBM+Plex+Mono:wght@400;700", "Space Mono": "Space+Mono:wght@400;700", "Caveat": "Caveat:wght@400;700", "Pacifico": "Pacifico", "Dancing Script": "Dancing+Script:wght@400;700", "Noto Sans Malayalam": "Noto+Sans+Malayalam:wght@400;700"};
  function fontSelect(o) {
    const cur = o.font || FONTS[0][1], known = FONTS.some(([, v]) => v === cur);
    const groups = ["Sans", "Rounded", "Serif", "Display", "Mono", "Script", "Malayalam", "Device"];
    return `<select data-key="font">${known ? "" : `<option value="${esc(cur)}" selected>Current font</option>`}` +
      groups.map((g) => `<optgroup label="${g}">${FONTS.filter((f) => f[2] === g).map(([n, v]) => `<option value="${esc(v)}"${cur === v ? " selected" : ""}>${n}</option>`).join("")}</optgroup>`).join("") + `</select>`;
  }
  function fontLink(all) {
    const used = Object.keys(GFONT).filter((n) => all.some((q) => q.font && q.font.includes("'" + n + "'")));
    return used.length ? `  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${used.map((n) => "family=" + GFONT[n]).join("&")}&display=swap">\n` : "";
  }
  const FX_DEFAULT = { brightness: 100, contrast: 100, saturate: 100, hue: 0, blur: 0, gray: 0, sepia: 0, invert: 0 };
  const SH_DEFAULT = { on: false, angle: 45, distance: 12, blur: 12, color: "#000000", opacity: 0.5 };
  const fxOf = (o) => (o.fx = o.fx || { ...FX_DEFAULT });
  const shOf = (o) => (o.shadow = o.shadow || { ...SH_DEFAULT });
  const openSec = {};
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
  const fillOp = (o) => (o.fillOp != null && o.fillOp < 100 ? ` fill-opacity="${o.fillOp / 100}"` : "");
  const GRAD_TYPES = ["rect", "ellipse", "poly", "text", "el", "arc"];
  const BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn",
    "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
  const blendCSS = (o) => (o.blend && o.blend !== "normal" ? `mix-blend-mode:${o.blend};` : "");
  const bstyle = (o) => (o.dash === "dashed" ? "dashed" : o.dash === "dotted" ? "dotted" : "solid");
  const dashAttr = (o) => {
    const w = o.strokeWidth || 1;
    if (o.dash === "dashed") return ` stroke-dasharray="${w * 3} ${w * 2}"`;
    if (o.dash === "dotted") return ` stroke-dasharray="0 ${w * 2}" stroke-linecap="round"`;
    return "";
  };
  // Start = fill color, optional middle, end = c2.
  const stopsOf = (o) => {
    const g = o.grad;
    if (!g) return [o.fill];
    return g.mid ? [o.fill, g.mid, g.c2] : [o.fill, g.c2];
  };
  const stopsSVG = (o, fo) => {
    const st = stopsOf(o), n = st.length - 1;
    return st.map((c, i) => `<stop offset="${i / n}" stop-color="${esc(c)}"${fo < 1 ? ` stop-opacity="${fo}"` : ""}/>`).join("");
  };
  const bgOf = (o) => {
    const fo = o.fillOp == null ? 1 : o.fillOp / 100;
    if (o.grad && GRAD_TYPES.includes(o.type)) {
      const cs = stopsOf(o).map((c) => (fo < 1 ? hexA(c, fo) : c)).join(", ");
      return o.grad.type === "radial" ? `radial-gradient(circle, ${cs})` : `linear-gradient(${(o.grad.angle || 0) + 90}deg, ${cs})`;
    }
    return fo < 1 ? hexA(o.fill, fo) : o.fill;
  };
  const fillRef = (o) => (o.grad && GRAD_TYPES.includes(o.type) ? `url(#g${o.id})` : esc(o.fill));

  function gradDef(o) {
    const g = o.grad;
    if (!g || !GRAD_TYPES.includes(o.type)) return "";
    const fo = o.fillOp == null ? 1 : o.fillOp / 100;
    if (g.type === "radial") return `<radialGradient id="g${o.id}">${stopsSVG(o, fo)}</radialGradient>`;
    const a = (g.angle || 0) * Math.PI / 180, x = Math.cos(a) / 2, y = Math.sin(a) / 2;
    return `<linearGradient id="g${o.id}" x1="${0.5 - x}" y1="${0.5 - y}" x2="${0.5 + x}" y2="${0.5 + y}">${stopsSVG(o, fo)}</linearGradient>`;
  }

  function setGrad(o, k, v) {
    if (k === "type") {
      o.grad = v === "solid" ? null : { type: v, c2: (o.grad && o.grad.c2) || "#ff5a8a", mid: (o.grad && o.grad.mid) || null, angle: (o.grad && o.grad.angle) || 90 };
    } else if (k === "start") {
      o.fill = v;
    } else if (k === "mid") {
      if (o.grad) o.grad.mid = v || null;
    } else if (o.grad) o.grad[k] = k === "angle" ? parseFloat(v) : v;
  }

  // Text style: fill, outline only (outline color only), or both.
  const tmode = (o) => o.tmode || "fill";
  function textPaint(o) {
    const m = tmode(o);
    return {
      fill: m === "outline" ? "none" : fillRef(o),
      stroke: m === "fill" ? "" : ` stroke="${esc(o.ocolor || "#ff6b57")}" stroke-width="${o.ow || 1.5}"`
    };
  }
  function textCSS(o) {
    const m = tmode(o);
    let c = m === "outline" ? "color:transparent;" : `color:${o.fill};`;
    if (o.grad) c = `background:${bgOf(o)};-webkit-background-clip:text;background-clip:text;color:transparent;`;
    if (m !== "fill") c += `-webkit-text-stroke:${o.ow || 1.5}px ${o.ocolor || "#ff6b57"};`;
    return c;
  }

  // Line or bar chart drawn from a list of numbers.
  function chartBody(o, ox, oy) {
    const vals = (o.values && o.values.length ? o.values : [2, 5, 3, 8, 6, 9]).map((v) => (isFinite(Number(v)) ? Number(v) : 0));
    const mn = Math.min(...vals), mx = Math.max(...vals), span = (mx - mn) || 1;
    const pad = 6, W = o.w - pad * 2, H = o.h - pad * 2, n = vals.length;
    const col = esc(o.fill || "#ff6b57"), sw = o.ow || 2.5;
    if (o.ckind === "bar") {
      const slot = W / n, bw = slot * 0.6;
      return vals.map((v, i) => {
        const h = Math.max(1, (v - mn) / span * H);
        const x = ox + pad + slot * i + (slot - bw) / 2;
        return `<rect x="${x}" y="${oy + pad + H - h}" width="${bw}" height="${h}" rx="3" fill="${col}"/>`;
      }).join("");
    }
    const pts = vals.map((v, i) => [ox + pad + (n > 1 ? W * i / (n - 1) : W / 2), oy + pad + H - (v - mn) / span * H]);
    const line = `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const dots = o.dots ? pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${sw + 1}" fill="${col}"/>`).join("") : "";
    return line + dots;
  }

  // SVG filter: wave distortion, RGB split, film grain (one filter per element, chained).
  function filterDef(o) {
    const f = o.fx2;
    if (!f || !(f.wave || f.grain || f.rgb)) return "";
    let s = `<filter id="uf-f${o.id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">`, cur = "SourceGraphic";
    if (f.wave) {
      s += `<feTurbulence type="fractalNoise" baseFrequency="0.015" numOctaves="2" seed="4" result="wn"/><feDisplacementMap in="${cur}" in2="wn" scale="${f.wave}" xChannelSelector="R" yChannelSelector="G" result="w1"/>`;
      cur = "w1";
    }
    if (f.rgb) {
      s += `<feColorMatrix in="${cur}" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cr"/>` +
        `<feColorMatrix in="${cur}" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cg"/>` +
        `<feColorMatrix in="${cur}" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="cb"/>` +
        `<feOffset in="cr" dx="${-f.rgb}" dy="0" result="cr2"/><feOffset in="cb" dx="${f.rgb}" dy="0" result="cb2"/>` +
        `<feBlend in="cr2" in2="cg" mode="screen" result="rg"/><feBlend in="rg" in2="cb2" mode="screen" result="rgbo"/>`;
      cur = "rgbo";
    }
    if (f.grain) {
      s += `<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="gn"/><feColorMatrix in="gn" type="saturate" values="0" result="gg"/>` +
        `<feComposite in="gg" in2="SourceAlpha" operator="in" result="gc"/><feComponentTransfer in="gc" result="ga"><feFuncA type="linear" slope="${f.grain / 100}"/></feComponentTransfer>` +
        `<feBlend in="ga" in2="${cur}" mode="overlay"/>`;
    }
    return s + `</filter>`;
  }

  const RADIUS_EL = ["button", "input", "textarea", "select", "date", "file"];
  const hasRadius = (o) => o.type === "rect" || o.type === "image" || o.type === "model" || o.type === "poly" ||
    (o.type === "el" && RADIUS_EL.includes(o.kind));

  // Polygon with rounded corners: each corner is cut back by r and joined with a curve.
  function roundPath(pts, r) {
    const n = pts.length;
    if (!r || n < 3) return "M" + pts.map((p) => `${p.x} ${p.y}`).join("L") + "Z";
    let d = "";
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      const l1 = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1, l2 = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const t1 = Math.min(r, l1 / 2), t2 = Math.min(r, l2 / 2);
      const a = { x: p1.x + (p0.x - p1.x) / l1 * t1, y: p1.y + (p0.y - p1.y) / l1 * t1 };
      const b = { x: p1.x + (p2.x - p1.x) / l2 * t2, y: p1.y + (p2.y - p1.y) / l2 * t2 };
      d += (i ? "L" : "M") + `${a.x} ${a.y}Q${p1.x} ${p1.y} ${b.x} ${b.y}`;
    }
    return d + "Z";
  }

  function filterCSS(o) {
    const f = o.fx, p = [];
    if (f) {
      if (f.brightness !== 100) p.push(`brightness(${f.brightness}%)`);
      if (f.contrast !== 100) p.push(`contrast(${f.contrast}%)`);
      if (f.saturate !== 100) p.push(`saturate(${f.saturate}%)`);
      if (f.hue) p.push(`hue-rotate(${f.hue}deg)`);
      if (f.blur) p.push(`blur(${f.blur}px)`);
      if (f.gray) p.push(`grayscale(${f.gray}%)`);
      if (f.sepia) p.push(`sepia(${f.sepia}%)`);
      if (f.invert) p.push(`invert(${f.invert}%)`);
    }
    const sh = o.shadow;
    if (sh && sh.on) {
      const r = sh.angle * Math.PI / 180;
      p.push(`drop-shadow(${Math.round(Math.cos(r) * sh.distance)}px ${Math.round(Math.sin(r) * sh.distance)}px ${sh.blur}px ${hexA(sh.color, sh.opacity)})`);
    }
    const dp = clamp(o.depth || 0, 0, 100) / 100;
    if (dp > 0) p.push(`drop-shadow(0 ${(2 + 8 * dp).toFixed(1)}px ${(3 + 6 * dp).toFixed(1)}px rgba(20,16,50,${(0.12 + 0.12 * dp).toFixed(2)}))`, `drop-shadow(0 ${(10 * dp).toFixed(1)}px ${(24 * dp).toFixed(1)}px rgba(20,16,50,${(0.1 + 0.12 * dp).toFixed(2)}))`);
    const gl = o.glow;
    if (gl && gl.on) p.push(`drop-shadow(0 0 ${gl.size}px ${hexA(gl.color, gl.opacity)})`);
    const f2 = o.fx2;
    if (f2 && (f2.wave || f2.grain || f2.rgb)) p.push(`url(#uf-f${o.id})`);
    return p.join(" ");
  }

  const TRANS = [["none", "No transition"], ["fade", "Fade"], ["slide-left", "Slide left"], ["slide-up", "Slide up"]];
  const ACTS = [["goto", "Go to screen"], ["overlay", "Open overlay (pop-up screen)"], ["close", "Close overlay"], ["back", "Go back"], ["show", "Show element"], ["hide", "Hide element"], ["toggle", "Toggle element"], ["play", "Play animation"], ["wait", "Wait"]];
  const SWIPES = [["swipe-left", "swiped left"], ["swipe-right", "swiped right"], ["swipe-up", "swiped up"], ["swipe-down", "swiped down"]];
  const PALETTE = ["#111111", "#ffffff", "#ff6b57", "#ff9f1c", "#f6b93b", "#ffd60a", "#22c55e", "#14b8a6", "#3d9bff", "#7b61ff", "#ff5a8a", "#ef4444", "#64748b", "#f1eefc"];
  const palRow = (key) => `<div class="pal">${PALETTE.map((c) => `<button class="sw" style="background:${c}" data-sw="${key}" data-val="${c}" aria-label="${c}"></button>`).join("")}</div>`;

  // ---------- HTML elements (drawn on canvas, exported as real HTML) ----------
  const EL_DEFS = {
    button: { w: 200, h: 48, text: "Button", fill: "#14b8a6", color: "#ffffff", rx: 12 },
    input: { w: 240, h: 44, text: "Enter text", fill: "#ffffff", color: "#111111", rx: 8, sw: 1.5 },
    textarea: { w: 240, h: 100, text: "Write here", fill: "#ffffff", color: "#111111", rx: 8, sw: 1.5 },
    checkbox: { w: 180, h: 28, text: "Checkbox", fill: "#14b8a6" },
    switch: { w: 170, h: 32, text: "Switch", fill: "#14b8a6" },
    select: { w: 200, h: 44, text: "Choose...", fill: "#ffffff", color: "#111111", rx: 8, sw: 1.5 },
    slider: { w: 220, h: 28, text: "", fill: "#14b8a6" },
    link: { w: 120, h: 28, text: "Link", fill: "#14b8a6" },
    radio: { w: 180, h: 28, text: "Option", fill: "#14b8a6" },
    date: { w: 200, h: 44, text: "dd/mm/yyyy", fill: "#ffffff", color: "#111111", rx: 8, sw: 1.5 },
    file: { w: 200, h: 44, text: "Choose file", fill: "#241f44", color: "#ffffff", rx: 8 }
  };
  const UF_EL_CSS = ".uf-switch{appearance:none;-webkit-appearance:none;width:52px;height:30px;border-radius:15px;background:#c9c6d8;position:relative;margin:0;cursor:pointer;transition:background .2s}" +
    ".uf-switch::after{content:'';position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .2s}" +
    ".uf-switch:checked{background:var(--c)}.uf-switch:checked::after{left:25px}";

  function elSVG(o, id) {
    if (state.preview) {
      // Play mode: use the REAL HTML control so typing, toggling and choosing work.
      let h = exportEl(o, "position:absolute;left:0;top:0;width:100%;height:100%;");
      if (o.kind === "link") h = h.replace(/<a href="[^"]*"/, '<a href="#" onclick="return false"');
      return `<g ${id}><foreignObject x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:100%;height:100%">${h}</div></foreignObject></g>`;
    }
    const x = o.x, y = o.y, w = o.w, h = o.h, cy = y + h / 2;
    const f = fillRef(o), tc = esc(o.color || "#111111"), ff = esc(o.font || FONTS[0][1]);
    const sw = o.strokeWidth ? ` stroke="${esc(o.stroke)}" stroke-width="${o.strokeWidth}"` : "";
    const fs = o.size || 16;
    // In Play mode elements start unchecked/empty and react to taps (see playTap).
    const ps = (state.preview && state.playState[o.id]) || {};
    const label = ps.value != null ? ps.value : o.text;
    const on = state.preview ? !!ps.on : true;
    const txt = (tx, ty, anchor, color) => `<text x="${tx}" y="${ty}" font-size="${fs}" font-family="${ff}" fill="${color || tc}" text-anchor="${anchor}" dominant-baseline="central">${esc(label || "")}</text>`;
    const box = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx || 0}" fill="${f}"${fillOp(o)}${sw}/>`;
    let body = "";
    if (o.kind === "button") body = box + txt(x + w / 2, cy, "middle");
    else if (o.kind === "input" || o.kind === "date") body = box + txt(x + 12, cy, "start") + (o.kind === "date" ? `<rect x="${x + w - 34}" y="${cy - 9}" width="18" height="18" rx="3" fill="none" stroke="${tc}" stroke-width="1.8"/><path d="M${x + w - 34} ${cy - 3}h18" stroke="${tc}" stroke-width="1.8"/>` : "");
    else if (o.kind === "textarea") body = box + txt(x + 12, y + 22, "start");
    else if (o.kind === "file") body = box + txt(x + w / 2, cy, "middle");
    else if (o.kind === "select") body = box + txt(x + 12, cy, "start") + `<path d="M${x + w - 26} ${cy - 3}l7 7 7-7" fill="none" stroke="${tc}" stroke-width="2" stroke-linecap="round"/>`;
    else if (o.kind === "checkbox") {
      const q = Math.min(h, 24);
      body = `<rect x="${x}" y="${cy - q / 2}" width="${q}" height="${q}" rx="5" fill="${on ? f : "#fff"}"${on ? "" : ` stroke="${f}" stroke-width="2"`}/>` +
        (on ? `<path d="M${x + q * 0.25} ${cy} l${q * 0.22} ${q * 0.22} l${q * 0.35} -${q * 0.4}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : "") + txt(x + q + 10, cy, "start");
    } else if (o.kind === "radio") {
      const q = Math.min(h, 24);
      body = `<circle cx="${x + q / 2}" cy="${cy}" r="${q / 2 - 1}" fill="#fff" stroke="${f}" stroke-width="2"/>` + (on ? `<circle cx="${x + q / 2}" cy="${cy}" r="${q / 4}" fill="${f}"/>` : "") + txt(x + q + 10, cy, "start");
    } else if (o.kind === "switch") {
      const tw = Math.min(52, w), th = Math.min(30, h);
      body = `<rect x="${x}" y="${cy - th / 2}" width="${tw}" height="${th}" rx="${th / 2}" fill="${on ? f : "#c9c6d8"}"/><circle cx="${on ? x + tw - th / 2 : x + th / 2}" cy="${cy}" r="${th / 2 - 3}" fill="#fff"/>` + txt(x + tw + 10, cy, "start");
    } else if (o.kind === "slider") {
      const v = ps.val != null ? ps.val : 0.5;
      body = `<rect x="${x}" y="${cy - 3}" width="${w}" height="6" rx="3" fill="#c9c6d8"/><rect x="${x}" y="${cy - 3}" width="${w * v}" height="6" rx="3" fill="${f}"/><circle cx="${x + w * v}" cy="${cy}" r="${Math.min(12, h / 2)}" fill="${f}" stroke="#fff" stroke-width="3"/>`;
    } else if (o.kind === "link") {
      const lw = Math.min(w, (o.text || "").length * fs * 0.55);
      body = txt(x, cy, "start", f) + `<line x1="${x}" x2="${x + lw}" y1="${cy + fs / 2 + 2}" y2="${cy + fs / 2 + 2}" stroke="${f}" stroke-width="1.5"/>`;
    }
    return `<g ${id}><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>${body}</g>`;
  }

  function playTap(id, wx) {
    const o = state.objects.find((q) => q.id === id);
    if (!o || o.type !== "el") return;
    const ps = (state.playState[id] = state.playState[id] || {});
    if (o.kind === "checkbox" || o.kind === "switch") ps.on = !ps.on;
    else if (o.kind === "radio") {
      state.objects.forEach((q) => { if (q.type === "el" && q.kind === "radio") (state.playState[q.id] = state.playState[q.id] || {}).on = false; });
      ps.on = true;
    } else if (o.kind === "select") {
      const opts = o.options && o.options.length ? o.options : ["Option 1", "Option 2", "Option 3"];
      ps.value = opts[(opts.indexOf(ps.value) + 1) % opts.length];
    } else if (o.kind === "input" || o.kind === "textarea" || o.kind === "date") {
      uiDialog({ title: o.kind === "date" ? "Enter a date" : "Enter text", input: { value: ps.value || "", placeholder: o.text || "" }, confirmText: "Done" })
        .then((v) => { if (v === null) return; ps.value = v; world.dataset.pv = "0"; drawWorld(); });
      return;
    } else if (o.kind === "slider") ps.val = clamp((wx - o.x) / o.w, 0, 1);
    else return;
    world.dataset.pv = "0"; // rebuild (restarts animations, keeps scroll)
    drawWorld();
  }

  function exportEl(o, pos) {
    const t = esc(o.text || ""), ff = o.font || FONTS[0][1];
    const bd = o.strokeWidth ? `border:${o.strokeWidth}px ${bstyle(o)} ${o.stroke};` : "border:none;";
    const base = `${pos}box-sizing:border-box;font-size:${o.size || 16}px;font-family:${ff};color:${o.color || "#111111"};`;
    const field = `${base}background:${bgOf(o)};${bd}border-radius:${o.rx || 0}px;padding:0 12px;`;
    switch (o.kind) {
      case "button": return `<button style="${base}background:${bgOf(o)};${bd}border-radius:${o.rx || 0}px;cursor:pointer">${t}</button>`;
      case "input": return `<input type="text" placeholder="${t}" style="${field}">`;
      case "textarea": return `<textarea placeholder="${t}" style="${field}padding:12px;resize:none"></textarea>`;
      case "select": return `<select style="${field}"><option value="" disabled selected>${t}</option>${(o.options && o.options.length ? o.options : ["Option 1", "Option 2", "Option 3"]).map((x) => `<option>${esc(x)}</option>`).join("")}</select>`;
      case "checkbox": return `<label style="${base}display:flex;align-items:center;gap:10px"><input type="checkbox" style="width:22px;height:22px;margin:0;accent-color:${o.fill}">${t}</label>`;
      case "switch": return `<label style="${base}display:flex;align-items:center;gap:10px"><input type="checkbox" class="uf-switch" style="--c:${o.fill}">${t}</label>`;
      case "slider": return `<input type="range" style="${pos}accent-color:${o.fill}">`;
      case "radio": return `<label style="${base}display:flex;align-items:center;gap:10px"><input type="radio" name="group1" style="width:22px;height:22px;margin:0;accent-color:${o.fill}">${t}</label>`;
      case "date": return `<input type="date" style="${field}">`;
      case "file": return `<input type="file" style="${field}padding:8px">`;
      case "link": return `<a href="${/^\s*javascript:/i.test(o.href || "") ? "#" : esc(o.href || "#")}" style="${base}color:${o.fill};text-decoration:underline;display:flex;align-items:center">${t}</a>`;
    }
    return "";
  }

  // ---------- 3D models (GLB). Binary lives in modelStore + IndexedDB blobs; the object keeps a PNG poster. ----------
  const modelStore = new Map(); // mid -> data URL
  const pickerTmp = {}; // transient gradient-picker state per object id (never saved)
  const MODEL_DEFAULT = { yaw: 25, pitch: 15, zoom3d: 1, light: 1, spin: 0, interact: true };
  const posterKey = (o) => [o.yaw, o.pitch, o.zoom3d, o.light, o.bg3d || "", (o.w / o.h).toFixed(2)].join("|");
  let posterTimer = 0, posterWarned = false;
  function schedulePoster(o) {
    clearTimeout(posterTimer);
    posterTimer = setTimeout(async function run() {
      if (drag) { posterTimer = setTimeout(run, 300); return; }
      const mid = o.mid, data = modelStore.get(mid);
      if (!data || !window.Model3D) return;
      const key = posterKey(o);
      try {
        const r = await Model3D.poster(mid, data, o, o.w, o.h);
        if (!state.objects.includes(o)) return;
        o.poster = r.url; o.pw = r.pw; o.ph = r.ph; o.pkey = key;
        drawWorld(); scheduleSave();
        if (posterKey(o) !== key) schedulePoster(o);
      } catch (err) { if (!posterWarned) { posterWarned = true; flash("3D preview failed: " + err.message); } }
    }, 350);
  }
  function checkPosters() {
    if (state.preview) return;
    const stale = state.objects.find((o) => o.type === "model" && o.pkey !== posterKey(o) && modelStore.has(o.mid));
    if (stale) schedulePoster(stale);
  }
  async function loadProjectModels(id, screens) {
    const mids = new Set();
    screens.forEach((sc) => sc.objects.forEach((o) => { if (o.type === "model" && o.mid) mids.add(o.mid); }));
    await Promise.all([...mids].map(async (mid) => {
      if (modelStore.has(mid)) return;
      try { const v = await UIStore.getBlob(id + "/" + mid); if (v) modelStore.set(mid, v); } catch (_) {}
    }));
  }
  async function addModel(file) {
    if (!currentId) return;
    if (!window.Model3D) { flash("model3d.js is missing. Keep it beside index.html."); return; }
    flash("Importing 3D model...");
    let r;
    try { r = await Model3D.importFile(file); } catch (err) { flash(err.message); return; }
    try { await UIStore.putBlob(currentId + "/" + r.mid, r.dataURL); } catch (_) { flash("Could not store the model on this device."); return; }
    modelStore.set(r.mid, r.dataURL);
    pushHistory();
    const w = 240, h = 240;
    const fr = state.objects.find((q) => q.type === "frame");
    const rc = svg.getBoundingClientRect();
    let x = (rc.width / 2 - state.panX) / state.zoom - w / 2, y = (rc.height / 2 - state.panY) / state.zoom - h / 2;
    if (fr) { x = fr.x + (fr.w - w) / 2; y = clamp(y, fr.y + 48, fr.y + (fr.viewH || fr.h) - h - 16); }
    const o = { id: nextId++, type: "model", mid: r.mid, poster: r.poster, pw: r.pw, ph: r.ph, x, y, w, h, rx: 0, fill: "#1a1630", ...MODEL_DEFAULT };
    o.pkey = posterKey(o);
    state.objects.push(o);
    state.selectedId = o.id; state.tool = "select"; state.elMenu = false;
    render();
    flash("3D model added (" + (r.bytes / 1048576).toFixed(1) + " MB). Open Design to set the angle; Play to rotate it.");
    schedulePoster(o);
  }
  document.getElementById("modelInput").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) addModel(f);
  });

  // ---------- Phosphor icons (MIT). Data files in /icons are loaded only when needed; each icon object keeps its own markup. ----------
  const ICON_WEIGHTS = ["regular", "bold", "fill", "light", "thin", "duotone"];
  const ICON_RE = /^(<path d="[-0-9A-Za-z.,\s]*"( opacity="[0-9.]+")?\/>)+$/; // Phosphor icons are paths only; anything else is dropped
  const safeIcon = (m) => (typeof m === "string" && ICON_RE.test(m) ? m : "");
  const iconLoads = {};
  function loadIconFile(name) {
    if (!iconLoads[name]) iconLoads[name] = new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = "icons/" + name + ".js";
      sc.onload = res; sc.onerror = () => { delete iconLoads[name]; rej(new Error("Could not load icons/" + name + ".js. Keep the icons folder beside index.html.")); };
      document.head.appendChild(sc);
    });
    return iconLoads[name];
  }
  const iconWeightData = async (w) => { await loadIconFile(w); return (window.PH_W && window.PH_W[w]) || {}; };
  const iconPicker = { weight: "regular", q: "", shown: 90, replaceId: null, list: [] };
  async function openIconPicker(replaceId) {
    if (!currentId) return;
    iconPicker.replaceId = replaceId == null ? null : replaceId;
    const rep = replaceId != null ? state.objects.find((q) => q.id === replaceId) : null;
    iconPicker.weight = rep ? (rep.weight || "regular") : iconPicker.weight;
    iconPicker.q = ""; iconPicker.shown = 90;
    document.getElementById("iconSearch").value = "";
    document.getElementById("iconTitle").textContent = rep ? "Replace icon" : "Add icon";
    document.getElementById("iconModal").classList.remove("hidden");
    state.elMenu = false; renderChrome && renderChrome();
    try { await loadIconFile("meta"); } catch (e) { flash(e.message); document.getElementById("iconModal").classList.add("hidden"); return; }
    renderIconPicker();
  }
  async function renderIconPicker() {
    const grid = document.getElementById("iconGrid"), more = document.getElementById("iconMore");
    document.getElementById("iconWeights").innerHTML = ICON_WEIGHTS.map((w) => `<button class="chip${w === iconPicker.weight ? " on" : ""}" data-iw="${w}">${w}</button>`).join("");
    let data;
    try { data = await iconWeightData(iconPicker.weight); } catch (e) { flash(e.message); return; }
    const terms = iconPicker.q.toLowerCase().split(/\s+/).filter(Boolean);
    const scored = [];
    for (const [name, tags, cats] of window.PH_META) {
      if (!data[name]) continue;
      if (!terms.length) { scored.push([0, name]); continue; }
      let sc = 0, hit = true;
      for (const t of terms) {
        if (name === t) sc += 4; else if (name.startsWith(t)) sc += 3; else if (name.includes(t)) sc += 2; else if (tags.includes(t) || cats.includes(t)) sc += 1; else { hit = false; break; }
      }
      if (hit && terms.length > 1 && name === terms.join("-")) sc += 10;
      if (hit) scored.push([sc, name]);
    }
    scored.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]));
    iconPicker.list = scored.map((x) => x[1]);
    const part = iconPicker.list.slice(0, iconPicker.shown);
    grid.innerHTML = part.length ? part.map((n) => `<button class="iconCell" data-icon="${n}" aria-label="${n.replace(/-/g, " ")}"><svg viewBox="0 0 256 256" fill="currentColor">${safeIcon(data[n])}</svg><small>${n}</small></button>`).join("")
      : `<p class="muted">No icons match "${esc(iconPicker.q)}".</p>`;
    more.style.display = iconPicker.list.length > iconPicker.shown ? "" : "none";
    more.textContent = "Show more (" + (iconPicker.list.length - iconPicker.shown) + " left)";
    document.getElementById("iconCount").textContent = iconPicker.list.length + " icons";
  }
  let iconSearchTimer = 0;
  document.getElementById("iconSearch").addEventListener("input", (e) => {
    clearTimeout(iconSearchTimer);
    iconSearchTimer = setTimeout(() => { iconPicker.q = e.target.value; iconPicker.shown = 90; renderIconPicker(); }, 150);
  });
  document.getElementById("iconModal").addEventListener("click", async (e) => {
    const w = e.target.closest("[data-iw]");
    if (w) { iconPicker.weight = w.dataset.iw; iconPicker.shown = 90; renderIconPicker(); return; }
    if (e.target.closest("#iconMore")) { iconPicker.shown += 90; renderIconPicker(); return; }
    const c = e.target.closest("[data-icon]");
    if (c) {
      const name = c.dataset.icon, markup = safeIcon(((await iconWeightData(iconPicker.weight)) || {})[name]);
      if (!markup) return;
      document.getElementById("iconModal").classList.add("hidden");
      placeIcon(name, iconPicker.weight, markup);
    }
  });
  function placeIcon(name, weight, markup) {
    pushHistory();
    const rep = iconPicker.replaceId != null ? state.objects.find((q) => q.id === iconPicker.replaceId && q.type === "icon") : null;
    if (rep) { rep.name = name; rep.weight = weight; rep.svg = markup; iconPicker.replaceId = null; render(); return; }
    const w = 64, h = 64, fr = state.objects.find((q) => q.type === "frame"), rc = svg.getBoundingClientRect();
    let x = (rc.width / 2 - state.panX) / state.zoom - w / 2, y = (rc.height / 2 - state.panY) / state.zoom - h / 2;
    if (fr) { x = fr.x + (fr.w - w) / 2; y = clamp(y, fr.y + 48, fr.y + (fr.viewH || fr.h) - h - 16); }
    const o = { id: nextId++, type: "icon", name, weight, svg: markup, x, y, w, h, fill: "#17191d" };
    state.objects.push(o);
    state.selectedId = o.id; state.selectedIds = [o.id]; state.tool = "select";
    render();
  }
  propsEl.addEventListener("change", async (e) => {
    if (e.target.dataset.ic !== "weight") return;
    const o = getSel(); if (!o || o.type !== "icon") return;
    const w = e.target.value;
    try {
      const m = safeIcon((await iconWeightData(w))[o.name]);
      if (!m) { flash("That icon has no " + w + " version."); return; }
      pushHistory(); o.weight = w; o.svg = m; render();
    } catch (err) { flash(err.message); }
  });

  // ---------- live 3D in Play mode: HTML canvases laid over the SVG ----------
  const modelLayer = document.createElement("div");
  modelLayer.style.cssText = "position:absolute;overflow:hidden;pointer-events:none;display:none;z-index:2";
  svg.parentElement.appendChild(modelLayer);
  const live = new Map(); // object id -> { cv, ctx, yaw, pitch, zoom, w, h, entry }
  let liveRaf = 0;
  function liveDraw(L, o) {
    if (!L.entry) return;
    try {
      const src = Model3D.draw(L.entry, { bg3d: o.bg3d, light: o.light, yaw: L.yaw, pitch: L.pitch, zoom3d: L.zoom }, L.cv.width, L.cv.height);
      L.ctx.clearRect(0, 0, L.cv.width, L.cv.height);
      L.ctx.drawImage(src, 0, 0);
      L.cv.style.opacity = "1";
    } catch (_) {}
  }
  function liveTick(t) {
    liveRaf = 0;
    if (!state.preview) return;
    let again = false;
    live.forEach((L, id) => {
      const o = state.objects.find((q) => q.id === id);
      if (!o) return;
      if (o.spin && !L.dragging) { L.yaw += o.spin / 60; L.dirty = true; }
      if (L.dirty) { L.dirty = false; liveDraw(L, o); }
      if (o.spin) again = true;
    });
    if (again) liveRaf = requestAnimationFrame(liveTick);
  }
  const kickLive = () => { if (!liveRaf) liveRaf = requestAnimationFrame(liveTick); };
  function clearModels() { live.forEach((L) => L.cv.remove()); live.clear(); modelLayer.style.display = "none"; }
  function layoutModels() {
    if (!state.preview || !window.Model3D) { if (live.size) clearModels(); return; }
    const fr = state.objects.find((q) => q.type === "frame");
    const pr = svg.parentElement.getBoundingClientRect(), sr = svg.getBoundingClientRect();
    const toX = (wx) => sr.left - pr.left + state.panX + state.zoom * wx;
    const toY = (wy) => sr.top - pr.top + state.panY + state.zoom * (wy - state.scroll);
    const vis = visibleObjs().filter((q) => q.type === "model" && !q.parentId && modelStore.has(q.mid));
    if (!vis.length) { if (live.size) clearModels(); return; }
    // clip to the frame viewport (frame is not scrolled)
    const cx = fr ? sr.left - pr.left + state.panX + state.zoom * fr.x : 0, cy = fr ? sr.top - pr.top + state.panY + state.zoom * fr.y : 0;
    const cw = fr ? state.zoom * fr.w : pr.width, ch = fr ? state.zoom * (fr.viewH || fr.h) : pr.height;
    Object.assign(modelLayer.style, { display: "block", left: cx + "px", top: cy + "px", width: cw + "px", height: ch + "px" });
    const keep = new Set();
    vis.forEach((o) => {
      keep.add(o.id);
      let L = live.get(o.id);
      if (!L) {
        const cv = document.createElement("canvas");
        cv.style.cssText = "position:absolute;touch-action:none;opacity:0;pointer-events:auto";
        L = { cv, ctx: cv.getContext("2d"), yaw: o.yaw || 0, pitch: o.pitch == null ? 15 : o.pitch, zoom: o.zoom3d || 1, entry: null, dirty: true };
        live.set(o.id, L);
        modelLayer.appendChild(cv);
        Model3D.load(o.mid, modelStore.get(o.mid)).then((en) => { L.entry = en; L.dirty = true; kickLive(); }).catch(() => {});
        cv.addEventListener("pointerdown", (e) => {
          if (o.interact === false) return;
          e.stopPropagation(); cv.setPointerCapture(e.pointerId);
          L.dragging = true; L.px = e.clientX; L.py = e.clientY;
        });
        cv.addEventListener("pointermove", (e) => {
          if (!L.dragging) return;
          L.yaw -= (e.clientX - L.px) * 0.6; L.pitch = clamp(L.pitch + (e.clientY - L.py) * 0.5, -89, 89);
          L.px = e.clientX; L.py = e.clientY; L.dirty = true; kickLive();
        });
        const up = () => { L.dragging = false; };
        cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const sw = Math.max(2, state.zoom * o.w), sh = Math.max(2, state.zoom * o.h);
      const pw = Math.min(1024, Math.round(sw * dpr)), ph = Math.min(1024, Math.round(sh * dpr));
      if (L.cv.width !== pw || L.cv.height !== ph) { L.cv.width = pw; L.cv.height = ph; L.dirty = true; }
      const st = L.cv.style;
      st.left = (toX(o.x) - cx) + "px"; st.top = (toY(o.y) - cy) + "px"; st.width = sw + "px"; st.height = sh + "px";
      st.borderRadius = (o.rx || 0) * state.zoom + "px";
      st.transform = o.rot ? `rotate(${o.rot}deg)` : "";
      st.pointerEvents = o.interact === false ? "none" : "auto";
      st.opacity = L.entry ? String(o.opacity == null ? 1 : o.opacity) : "0";
    });
    live.forEach((L, id) => { if (!keep.has(id)) { L.cv.remove(); live.delete(id); } });
    kickLive();
  }

  // ---------- in-app dialogs (replace confirm/prompt, which WebViews block) ----------
  function uiDialog(opt) {
    return new Promise((resolve) => {
      const m = document.getElementById("dialogModal"), inp = document.getElementById("dlgInput"), fld = document.getElementById("dlgField");
      const ok = document.getElementById("dlgOk"), cancel = document.getElementById("dlgCancel"), msg = document.getElementById("dlgMsg");
      document.getElementById("dlgTitle").textContent = opt.title || "";
      msg.textContent = opt.message || ""; msg.style.display = opt.message ? "" : "none";
      fld.style.display = opt.input ? "" : "none";
      if (opt.input) { inp.value = opt.input.value || ""; inp.placeholder = opt.input.placeholder || ""; }
      ok.textContent = opt.confirmText || "OK";
      ok.classList.toggle("dangerBtn", !!opt.danger);
      cancel.style.display = opt.hideCancel ? "none" : "";
      const done = (v) => { m.classList.add("hidden"); ok.onclick = cancel.onclick = null; m.cancelDialog = null; resolve(v); };
      ok.onclick = () => done(opt.input ? inp.value : true);
      cancel.onclick = () => done(opt.input ? null : false);
      m.cancelDialog = () => done(opt.input ? null : false);
      m.classList.remove("hidden");
      if (opt.input) setTimeout(() => inp.focus(), 50);
    });
  }

  // ---------- back button + lifecycle ----------
  function visibleModal() { return [...document.querySelectorAll(".modal:not(.hidden)")].pop() || null; }
  function handleBack() {
    const m = visibleModal();
    if (m) {
      if (m.cancelDialog) m.cancelDialog(); else m.classList.add("hidden");
      return true;
    }
    if (state.view === "editor") {
      const sheetBtn = document.querySelector('[data-action="closesheet"]');
      if (state.sheet && state.sheet !== "closed" && sheetBtn && sheetBtn.offsetParent !== null) { sheetBtn.click(); return true; }
      setView("home"); return true;
    }
    return false; // at home with nothing open: let the system leave the app
  }
  try {
    window.history.replaceState({ ray: "base" }, "");
    window.history.pushState({ ray: "top" }, "");
    window.addEventListener("popstate", () => {
      if (handleBack()) window.history.pushState({ ray: "top" }, "");
      else window.history.back();
    });
  } catch (_) { /* history API unavailable */ }
  const flushSave = () => { clearTimeout(saveTimer); if (currentId) doSave(true); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });
  window.addEventListener("pagehide", flushSave);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {}

  // ---------- backup / restore ----------
  async function backupAll() {
    flushSave();
    const list = await UIStore.list();
    if (!list.length) { flash("Nothing to back up yet."); return; }
    const projects = [];
    for (const p of list) {
      const blobs = {};
      const data = (await UIStore.get(p.id)).data;
      const mids = new Set();
      (data.screens || []).forEach((sc) => (sc.objects || []).forEach((o) => { if (o.type === "model" && o.mid) mids.add(o.mid); }));
      for (const mid of mids) { try { const v = await UIStore.getBlob(p.id + "/" + mid); if (v) blobs[mid] = v; } catch (_) {} }
      projects.push({ id: p.id, name: p.name, updated: p.updated, data, blobs });
    }
    const ok = await uiDialog({ title: "Download backup", message: "This saves every project to one file. Downloads crash Acode's built-in browser; continue only in Chrome.", confirmText: "Download" });
    if (!ok) return;
    download("rayui-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify({ format: "rayui-backup", version: 1, projects }), "application/json");
    flash("Backup downloaded (" + projects.length + " projects).");
  }
  async function restoreBackup(file) {
    let b;
    try { b = JSON.parse(await file.text()); } catch (_) { flash("That file is not a valid backup."); return; }
    if (!b || b.format !== "rayui-backup" || !Array.isArray(b.projects)) { flash("That file is not a Ray UI backup."); return; }
    const existing = new Set((await UIStore.list()).map((p) => p.id));
    let n = 0;
    for (const p of b.projects) {
      if (!p || !p.data || typeof p.name !== "string") continue;
      let id = String(p.id || "");
      let name = p.name;
      if (!id || existing.has(id)) { id = "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); name = p.name + " (restored)"; }
      await putProject({ id, name, data: p.data });
      for (const mid of Object.keys(p.blobs || {})) await UIStore.putBlob(id + "/" + mid, p.blobs[mid]);
      n++;
    }
    flash("Restored " + n + " project" + (n === 1 ? "" : "s") + ". Existing projects were not overwritten.");
    document.getElementById("profileModal").classList.add("hidden");
    renderHome();
  }
  document.getElementById("restoreInput").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) restoreBackup(f);
  });
  const LICENSES = `THREE.JS (bundled: three.min.js, GLTFLoader.js) - MIT License
Copyright (c) 2010-2021 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

PHOSPHOR ICONS (folder icons/) - MIT License
Copyright (c) 2023 Phosphor Icons
The permission notice above applies to Phosphor Icons as well: permission to use, copy, modify, merge, publish, distribute, sublicense and sell copies is granted, provided the copyright and permission notice are included in all copies or substantial portions. Provided "AS IS", without warranty of any kind. Full text: icons/LICENSE.txt.

BUNDLED FONTS (folder fonts/, each font's own license text in fonts/licenses/)
50 UI fonts plus Noto Sans Malayalam, from the Fontsource packages. Each is under the SIL Open Font License 1.1; the file for each font names its copyright holder. Keep the fonts/licenses folder with the app.

GOOGLE MODEL-VIEWER (not bundled)
HTML exports that contain a 3D model load model-viewer 3.5.0 from Google's CDN. It is Apache License 2.0, (c) Google LLC.

EXPORTED PAGES
Exports that use these fonts link them from Google Fonts at view time.`;
  async function openSettings() {
    const m = document.getElementById("settingsModal");
    document.getElementById("setLicenses").textContent = LICENSES;
    let used = "unknown", persisted = "unknown";
    try {
      const e = await navigator.storage.estimate();
      used = (e.usage / 1048576).toFixed(1) + " MB of " + (e.quota / 1048576 / 1024).toFixed(1) + " GB available";
      persisted = (await navigator.storage.persisted()) ? "granted" : "not granted (the browser may clear data if the phone is low on space)";
    } catch (_) {}
    document.getElementById("setStorage").textContent = used;
    document.getElementById("setPersist").textContent = persisted;
    m.classList.remove("hidden");
  }
  async function purgeOrphanModels() {
    if (!currentId) return;
    try {
      syncActive();
      const used = new Set();
      state.screens.forEach((sc) => (sc.objects || []).forEach((o) => { if (o.type === "model" && o.mid) used.add(o.mid); }));
      const keys = await UIStore.blobKeys(currentId + "/");
      for (const k of keys) {
        const mid = String(k).slice(currentId.length + 1);
        if (!used.has(mid)) { await UIStore.delBlob(k); modelStore.delete(mid); if (window.Model3D) Model3D.forget(mid); }
      }
    } catch (_) {}
  }
  // Prefix ids inside a thumbnail so gradients/clips of different projects never collide.
  const prefixIds = (h, pfx) => h.replace(/(?<![-\w])id="([^"]+)"/g, (_, i) => `id="${pfx}${i}"`)
    .replace(/url\(#([^)]+)\)/g, (_, i) => `url(#${pfx}${i})`).replace(/href="#([^"]+)"/g, (_, i) => `href="#${pfx}${i}"`);

  function addImage(src, ratio, iw, ih) {
    pushHistory();
    const w = 240, h = Math.max(20, Math.round(w / ratio));
    const fr = state.objects.find((q) => q.type === "frame");
    const r = svg.getBoundingClientRect();
    let x = (r.width / 2 - state.panX) / state.zoom - w / 2, y = (r.height / 2 - state.panY) / state.zoom - h / 2;
    if (fr) { x = fr.x + (fr.w - w) / 2; y = clamp(y, fr.y + 48, fr.y + (fr.viewH || fr.h) - h - 16); }
    const o = { id: nextId++, type: "image", src, iw, ih, x, y, w, h, rx: 0, fill: "#1a1630" };
    state.objects.push(o);
    state.selectedId = o.id; state.tool = "select"; state.elMenu = false;
    render();
  }

  document.getElementById("imgInput").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const m = Math.min(1, 800 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * m); c.height = Math.round(img.height * m);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        addImage(c.toDataURL(f.type === "image/png" ? "image/png" : "image/jpeg", 0.8), img.width / img.height, c.width, c.height);
      };
      img.onerror = () => flash("That file is not a usable image.");
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  });

  function addElement(kind) {
    const d = EL_DEFS[kind];
    if (!d) return;
    pushHistory();
    const fr = state.objects.find((q) => q.type === "frame");
    const r = svg.getBoundingClientRect();
    const cx = (r.width / 2 - state.panX) / state.zoom, cy = (r.height / 2 - state.panY) / state.zoom;
    let x = cx - d.w / 2, y = cy - d.h / 2;
    if (fr) { x = fr.x + (fr.w - d.w) / 2; y = clamp(y, fr.y + 48, fr.y + (fr.viewH || fr.h) - d.h - 16); }
    const o = { id: nextId++, type: "el", kind, x, y, w: d.w, h: d.h, text: d.text, size: 16, fill: d.fill,
      color: d.color || "#111111", stroke: "#c9c6d8", strokeWidth: d.sw || 0, rx: d.rx || 0 };
    state.objects.push(o);
    state.selectedId = o.id; state.tool = "select"; state.elMenu = false;
    render();
  }

  const kfDynamic = document.createElement("style");
  document.head.appendChild(kfDynamic);
  const KF_DEFAULT = () => [{ p: 0, dx: 0, dy: 0, s: 1, r: 0, o: 1 }, { p: 50, dx: 0, dy: -40, s: 1.1, r: 0, o: 1 }, { p: 100, dx: 0, dy: 0, s: 1, r: 0, o: 1 }];
  function customKF() {
    return state.objects.filter((q) => q.anim && q.anim.preset === "custom" && Array.isArray(q.anim.kf)).map((q) =>
      `@keyframes uf-k${q.id}{${q.anim.kf.map((k) => `${k.p}%{transform:translate(${k.dx}px,${k.dy}px) scale(${k.s}) rotate(${k.r}deg);opacity:${k.o}}`).join("")}}`).join("\n    ");
  }

  // ---------- animation timeline ----------
  const tl = { id: null, t: 0, sel: 0 };
  const NEUTRAL = (t) => ({ t, dx: 0, dy: 0, rot: 0, scale: 100, op: 100 });
  // Keyframes hold the element's real values: x, y, w, h, rot and op (opacity %). Older keyframes stored
  // offsets from the base position; they are converted when read.
  // A solid colour (not a gradient) and a rectangle's corner radius can be animated too.
  const solidOf = (o) => (!o.grad && /^#[0-9a-f]{6}$/i.test(o.fill || "") ? o.fill : null);
  const absOf = (o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rot || 0, op: 100, fill: solidOf(o), rx: o.type === "rect" ? (o.rx || 0) : undefined, rX: o.rotX || 0, rY: o.rotY || 0, dep: o.depth || 0 });
  const lerpHex = (c1, c2, e) => { const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const A1 = p(c1), B1 = p(c2); return "#" + A1.map((v, i) => Math.round(v + (B1[i] - v) * e).toString(16).padStart(2, "0")).join(""); };
  const frameAbs = (o, f) => {
    if (f.x !== undefined) return f;
    const k = (f.scale ?? 100) / 100;
    return { t: f.t, ease: f.ease, x: o.x + (f.dx || 0), y: o.y + (f.dy || 0), w: o.w * k, h: o.h * k, rot: (o.rot || 0) + (f.rot || 0), op: f.op ?? 100, fill: undefined, rx: undefined, rX: o.rotX || 0, rY: o.rotY || 0, dep: o.depth || 0 };
  };
  // The element's real values at time t (t already adjusted for delay and looping).
  function absAt(o, t) {
    const m = o.motion;
    const fr = (m && m.frames || []).map((f) => ({ rX: 0, rY: 0, dep: 0, ...frameAbs(o, f) })).sort((p, q) => p.t - q.t);
    if (!fr.length) return absOf(o);
    const keep = (q) => ({ x: q.x, y: q.y, w: q.w, h: q.h, rot: q.rot, op: q.op, fill: q.fill, rx: q.rx, rX: q.rX, rY: q.rY, dep: q.dep });
    if (t <= fr[0].t) return keep(fr[0]);
    const last = fr[fr.length - 1];
    if (t >= last.t) return keep(last);
    for (let i = 0; i < fr.length - 1; i++) {
      const p = fr[i], q = fr[i + 1];
      if (t >= p.t && t <= q.t) {
        const span = q.t - p.t, e = easeOf(p.ease || m.ease)(span > 0 ? (t - p.t) / span : 1), L = (k) => p[k] + (q[k] - p[k]) * e;
        const colour = typeof p.fill === "string" && typeof q.fill === "string" ? lerpHex(p.fill, q.fill, e) : p.fill;
        return { x: L("x"), y: L("y"), w: L("w"), h: L("h"), rot: L("rot"), op: L("op"), fill: colour, rx: p.rx != null && q.rx != null ? L("rx") : p.rx, rX: L("rX"), rY: L("rY"), dep: L("dep") };
      }
    }
    return absOf(o);
  }
  // Turns real values into what the canvas needs: move the centre, scale each side, turn relative to the base.
  // ---------- 3D tilt (projected, SVG-safe) ----------
  // Objects carry rotX / rotY (tilt, degrees) and depth (px, positive = nearer). A frame's perspective is the
  // distance to the viewer (default 800 px). The shape is drawn flat; its corners are projected and the result is
  // applied as one matrix (a local affine fit at the centre), so it works in the SVG canvas.
  const D2R = Math.PI / 180;
  function frameAt(o) {
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    return state.objects.find((f) => f !== o && f.type === "frame" && cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + (f.viewH || f.h)) || null;
  }
  function perspOf(o) { const fr = frameAt(o); return fr && fr.persp ? fr.persp : 800; }
  function matrix3D(o, a) {
    const fr = frameAt(o), persp = perspOf(o);
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const F = fr ? { x: fr.x + fr.w / 2, y: fr.y + (fr.viewH || fr.h) / 2 } : { x: cx, y: cy };
    const cX = Math.cos((a.rX || 0) * D2R), sX = Math.sin((a.rX || 0) * D2R);
    const cY = Math.cos((a.rY || 0) * D2R), sY = Math.sin((a.rY || 0) * D2R);
    const P = (u, v) => {
      const y1 = v * cX, z1 = v * sX;            // tilt about X
      const x2 = u * cY + z1 * sY, z2 = -u * sY + z1 * cY; // tilt about Y
      const zz = z2 + (a.dep || 0);
      const s = persp / Math.max(persp - zz, persp * 0.05);
      return [F.x + (cx - F.x + x2) * s, F.y + (cy - F.y + y1) * s];
    };
    const p0 = P(0, 0), px = P(1, 0), py = P(0, 1);
    return [px[0] - p0[0], px[1] - p0[1], py[0] - p0[0], py[1] - p0[1], p0[0], p0[1]];
  }
  function needs3D(o) {
    if (o.rotX || o.rotY || o.depth) return true;
    const m = o.motion;
    return !!(m && m.frames && m.frames.some((f) => f.rX || f.rY || f.dep));
  }
  function transform3DCSS(o, a) {
    const P = perspOf(o);
    return `perspective(${P}px) rotateX(${a.rX || 0}deg) rotateY(${a.rY || 0}deg) translateZ(${a.dep || 0}px)`;
  }
  function poseFromAbs(o, a) {
    return { dx: (a.x + a.w / 2) - (o.x + o.w / 2), dy: (a.y + a.h / 2) - (o.y + o.h / 2), rot: (a.rot || 0) - (o.rot || 0), sx: a.w / (o.w || 1), sy: a.h / (o.h || 1), op: a.op, fill: a.fill, rx: a.rx, m3: matrix3D(o, a), t3: [a.rX || 0, a.rY || 0, a.dep || 0] };
  }
  const poseFor = (o, t) => poseFromAbs(o, absAt(o, t));
  const snapT = (m, t) => Math.round(Math.round(clamp(t, 0, m.dur) * (m.fps || 12)) / (m.fps || 12) * 1000) / 1000;
  function bezier(x1, y1, x2, y2) {
    return (u) => {
      if (u <= 0) return 0; if (u >= 1) return 1;
      let lo = 0, hi = 1, t = u;
      for (let i = 0; i < 30; i++) {
        const x = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
        if (Math.abs(x - u) < 1e-5) break;
        if (x < u) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
    };
  }
  const EASE_FN = { linear: (u) => u, ease: bezier(.25, .1, .25, 1), "ease-in": bezier(.42, 0, 1, 1), "ease-out": bezier(0, 0, .58, 1), "ease-in-out": bezier(.42, 0, .58, 1) };
  // Easing for one segment: "hold" = frame by frame (jump at the next key), "cubic-bezier(...)" = a curve from the graph editor.
  function easeOf(name) {
    if (name === "hold") return (u) => (u >= 1 ? 1 : 0);
    const cb = /^cubic-bezier\(([^)]+)\)$/.exec(name || "");
    if (cb) { const v = cb[1].split(",").map(Number); return bezier(v[0], v[1], v[2], v[3]); }
    return EASE_FN[name] || EASE_FN.linear;
  }
  // Pose at time t: each segment between two keyframes is eased on its own, exactly like the CSS animation does.
  function poseAt(m, t) {
    const fr = [...m.frames].sort((a, b) => a.t - b.t), last = fr[fr.length - 1];
    if (t <= fr[0].t) return { ...fr[0] };
    if (t >= last.t) return { ...last };
    for (let i = 0; i < fr.length - 1; i++) {
      const a = fr[i], b = fr[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = b.t - a.t, e = easeOf(a.ease || m.ease)(span > 0 ? (t - a.t) / span : 1), L = (k) => a[k] + (b[k] - a[k]) * e;
        return { t, dx: L("dx"), dy: L("dy"), rot: L("rot"), scale: L("scale"), op: L("op") };
      }
    }
    return { ...last };
  }
  function applyPose(node, p) {
    node.style.transformBox = "fill-box"; node.style.transformOrigin = "center";
    const sx = p.sx != null ? p.sx : (p.scale ?? 100) / 100, sy = p.sy != null ? p.sy : sx;
    node.style.transform = `translate(${p.dx}px,${p.dy}px) rotate(${p.rot}deg) scale(${sx},${sy})`;
    node.style.opacity = String(p.op / 100);
    if (p.fill) [node, ...node.querySelectorAll("[fill]")].forEach((el) => {
      const f = el.getAttribute && el.getAttribute("fill");
      if (f && f !== "none" && f !== "transparent" && !/url\(/.test(f)) el.style.fill = p.fill;
    });
    if (p.rx != null) [node, ...node.querySelectorAll("rect")].forEach((r) => { if (r.tagName && r.tagName.toLowerCase() === "rect") r.style.rx = p.rx + "px"; });
    const inner3 = node.querySelector && node.querySelector("[data-m3]");
    if (inner3 && p.m3) inner3.setAttribute("transform", `matrix(${p.m3.map((v) => v.toFixed(3)).join(",")})`);
  }
  const nodeOf = (id) => world.querySelector(`[data-id="${id}"]`);
  // ---------- layer order during animation ----------
  // A keyframe can hold a layer value "z" (set from the Layers panel while Animate is open). Playback orders the
  // top-level objects by that value, or by their normal position when no value is set. The normal order is untouched.
  function layerKeyAt(o, t) {
    const m = o.motion; if (!m || !m.frames) return null;
    let v = null;
    m.frames.slice().sort((a, b) => a.t - b.t).forEach((f) => { if (f.z != null && f.t <= t + 1e-9) v = f.z; });
    return v;
  }
  function orderKey(o, t) { const z = layerKeyAt(o, t); return z != null ? z : state.objects.indexOf(o); }
  // tOf(o) gives the local animation time of each object
  function rootsInOrder(tOf) {
    return state.objects.filter((o) => !o.parentId)
      .map((o, i) => ({ o, k: orderKey(o, tOf(o)), i }))
      .sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.o);
  }
  function reorderWorld(tOf) {
    const nodes = rootsInOrder(tOf).map((o) => nodeOf(o.id)).filter(Boolean);
    const first = nodes.find((n) => n.parentNode === world);
    if (!first) return;
    const mark = document.createComment("");
    world.insertBefore(mark, first);
    nodes.forEach((n) => world.insertBefore(n, mark));
    mark.remove();
  }
  // While the timeline section is open, the selected element shows its pose at the playhead (display only, never saved).
  function applyLivePose(o) {
    if (!hasMotion(o) || !openSec.mo || state.preview) return;
    const node = nodeOf(o.id); if (node) applyPose(node, poseFor(o, tl.t));
  }
  function tlNormalize(m) { // keep keyframes where the user put them: only sort them and fill in defaults
    m.frames.sort((a, b) => a.t - b.t);
    if (!m.fps) m.fps = 12;
  }
  // ---------- scroll and drag blocks ----------
  // Moves one element's animation to a progress value (0 = start, 1 = end) by pausing it at a negative delay.
  // Trigger mode plays the whole animation forward or back when the value passes "from".
  // Follow mode puts the animation at the value's place between "from" and "to".
  // This same function is copied into the exported page, so both behave the same.
  function rayScrubEngine() {
    var cfgs = new Map(), states = new Map();
    function clamp01(v) { return Math.max(0, Math.min(1, v)); }
    function paint(c, p) { c.el.style.animationDelay = (-clamp01(p) * c.dur) + "s"; }
    function arm(c) {
      c.el.style.transformBox = "fill-box"; c.el.style.transformOrigin = "center";
      c.el.style.animation = "uf-k" + c.id + " " + c.dur + "s " + c.ease + " 0s 1 both paused";
      paint(c, states.get(c.key).p);
    }
    function sync(list) {
      cfgs = new Map();
      list.forEach(function (c) {
        cfgs.set(c.key, c);
        if (!states.has(c.key)) states.set(c.key, { p: 0, target: 0, raf: 0 });
        arm(c);
        c.el._rayKey = c.key;
        if (c.on === "drag" && !c.el._rayDrag) {
          c.el._rayDrag = true;
          c.el.addEventListener("pointerdown", function (e) {
            var sx = e.clientX, sy = e.clientY;
            var move = function (ev) { drive(c.el._rayKey, Math.hypot(ev.clientX - sx, ev.clientY - sy)); };
            var up = function () { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); };
            document.addEventListener("pointermove", move);
            document.addEventListener("pointerup", up);
          });
        }
      });
    }
    function run(key, target) {
      var s = states.get(key);
      s.target = target;
      if (s.raf) return;
      var last = performance.now();
      var step = function (now) {
        var c = cfgs.get(key);
        if (!c) { s.raf = 0; return; }
        var dt = (now - last) / 1000; last = now;
        if (s.p < s.target) s.p = Math.min(s.target, s.p + dt / c.dur);
        else s.p = Math.max(s.target, s.p - dt / c.dur);
        paint(c, s.p);
        s.raf = s.p !== s.target ? requestAnimationFrame(step) : 0;
      };
      s.raf = requestAnimationFrame(step);
    }
    function drive(key, v) {
      var c = cfgs.get(key), s = states.get(key);
      if (!c || !s) return;
      if (c.mode === "follow") {
        if (s.raf) { cancelAnimationFrame(s.raf); s.raf = 0; }
        s.p = clamp01((v - c.from) / ((c.to - c.from) || 1));
        paint(c, s.p);
        return;
      }
      run(key, v > c.from ? 1 : 0);
    }
    function clear() {
      cfgs.forEach(function (c) { c.el.style.animation = ""; c.el.style.animationDelay = ""; });
      states.forEach(function (s) { if (s.raf) cancelAnimationFrame(s.raf); });
      cfgs = new Map(); states = new Map();
    }
    return { sync: sync, drive: drive, clear: clear };
  }
  let scrubber = null;
  function scrubList() {
    const list = [];
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      if (!hasMotion(o)) return;
      (o.triggers || []).forEach((t) => {
        if (t.on !== "scroll" && t.on !== "drag") return;
        const el = nodeOf(o.id); if (!el) return;
        list.push({ key: String(o.id), id: o.id, el, on: t.on, mode: t.mode || "trigger", from: Number(t.from) || 0, to: Number(t.to) || 0, dur: Math.max(0.1, o.motion.dur), ease: o.motion.ease || "linear" });
      });
    }));
    return list;
  }
  function scrubStart() {
    if (!scrubber) scrubber = rayScrubEngine();
    const list = scrubList();
    scrubber.sync(list);
    list.forEach((c) => { if (c.on === "scroll") scrubber.drive(c.key, state.scroll || 0); });
  }
  function scrubStop() { if (scrubber) { scrubber.clear(); scrubber = null; } }
  // What the exported page needs to run one element's scroll or drag block.
  function scrubSpec(o) {
    const t = (o.triggers || []).find((x) => x.on === "scroll" || x.on === "drag");
    if (!t || !hasMotion(o)) return null;
    return { on: t.on, mode: t.mode || "trigger", from: Number(t.from) || 0, to: Number(t.to) || 0, dur: Math.max(0.1, o.motion.dur), ease: o.motion.ease || "linear" };
  }

  function playAnim(id) { // used by Play-mode blocks and the editor preview; returns how long it runs (ms, 0 = endless)
    const o = state.objects.find((q) => q.id === id), node = nodeOf(id);
    if (!hasMotion(o) || !node) return 0;
    node.style.transformBox = "fill-box"; node.style.transformOrigin = "center"; node.style.transform = ""; node.style.opacity = "";
    node.style.animation = "none"; void node.getBoundingClientRect();
    node.style.animation = motionRunCSS(o);
    return playsForever(o.motion) ? 0 : (o.motion.dur + (o.motion.delay || 0)) * 1000;
  }
  // The normal position of an object within its own list (the screen's list, or the editor's list).
  function localIdx(o) {
    const list = state.objects.includes(o) ? state.objects : ((state.screens || []).map((s) => s.objects).find((a) => a && a.includes(o)) || []);
    return list.indexOf(o);
  }
  // Export: when any layer value exists, every top-level element gets a base z-index from its normal place.
  function zBaseCSS() {
    const scr = state.screens || [];
    const anyZ = scr.some((sc) => sc.objects.some((o) => o.motion && o.motion.frames && o.motion.frames.some((f) => f.z != null)));
    let out = anyZ ? scr.map((sc) => sc.objects.map((o, i) => (o.parentId ? "" : `#e${o.id}{z-index:${1000 + 2 * i}}`)).join("")).join("\n") : "";
    // Tilt that is not keyed: a plain transform on the element (keyed tilt comes from the keyframes).
    out += scr.map((sc) => sc.objects.map((o) => (o.parentId || !needs3D(o) || (o.motion && o.motion.frames && o.motion.frames.length) ? "" : `#e${o.id}{transform:${transform3DCSS(o, { rX: o.rotX, rY: o.rotY, dep: o.depth })}}`)).join("")).join("\n");
    return out;
  }
  function motionCSS(objs) {
    return objs.filter((o) => o.motion && o.motion.frames && o.motion.frames.length >= 1).map((o) => {
      const m = o.motion;
      const cssEase = (n) => (n === "hold" ? "step-end" : /^cubic-bezier\(/.test(n || "") ? n : "");
      const pose = (f) => {
        const p = poseFromAbs(o, frameAbs(o, f));
        const t3 = p.t3 && (p.t3[0] || p.t3[1] || p.t3[2]) ? " " + transform3DCSS(o, { rX: p.t3[0], rY: p.t3[1], dep: p.t3[2] }) : "";
        return `transform:translate(${p.dx}px,${p.dy}px) rotate(${p.rot}deg) scale(${p.sx},${p.sy})${t3};opacity:${p.op / 100}` +
          (p.fill ? `;background-color:${p.fill}` : "") + (p.rx != null ? `;border-radius:${p.rx}px` : "");
      };
      const frames = m.frames.slice().sort((a, b) => a.t - b.t);
      const first = frames[0], last = frames[frames.length - 1];
      // Layer values: a jump in z-index at the key (old value held up to the key, then the new one).
      const hasZ = !o.parentId && frames.some((f) => f.z != null);
      const zn = (v) => 1000 + Math.round(v * 2);
      const zs = (v) => (hasZ ? `;z-index:${zn(v)}` : "");
      let zc = hasZ ? localIdx(o) : 0;
      // Hold the first pose before the first key and the last pose after the last key. Without the 0% and 100%
      // stops, the browser animates back to the untransformed element after the last key.
      let steps = "";
      if (first.t > 0) steps += `0%{${pose(first)}${zs(zc)}}`;
      steps += frames.map((f, i) => {
        const pc = Math.round(clamp(f.t / m.dur, 0, 1) * 1000) / 10;
        const ez = i < frames.length - 1 ? cssEase(f.ease) : "";
        let out = "";
        if (hasZ && f.z != null && f.z !== zc) { out += `${pc}%{${pose(f)}${zs(zc)}}`; zc = f.z; }
        return out + `${pc}%{${pose(f)}${zs(zc)}${ez ? `;animation-timing-function:${ez}` : ""}}`;
      }).join("");
      if (last.t < m.dur) steps += `100%{${pose(last)}${zs(zc)}}`;
      return `@keyframes uf-k${o.id}{${steps}}`;
    }).join("\n    ");
  }

  const playsForever = (m) => (m.mode ? m.mode !== "once" : !!m.loop);
  const iterOf = (m) => (!playsForever(m) ? "1" : m.mode === "pingpong" ? "infinite alternate" : "infinite");
  const motionRunCSS = (o) => `uf-k${o.id} ${o.motion.dur}s ${o.motion.ease} ${o.motion.delay || 0}s ${iterOf(o.motion)} both`;
  const hasMotion = (o) => !!(o && o.motion && o.motion.frames && o.motion.frames.length >= 1);
  function animCSS(o) {
    const mo = o.motion;
    if (mo && mo.frames && mo.frames.length >= 1) {
      // "block" animations wait on their first pose until a Play-animation block runs them
      return `animation:${motionRunCSS(o)};${mo.start === "block" ? "animation-play-state:paused;" : ""}`;
    }
    const a = o.anim;
    if (!a || a.preset === "none") return "";
    return `animation:${a.preset === "custom" ? "uf-k" + o.id : "uf-" + a.preset} ${a.duration}s ${a.easing} ${a.delay}s ${a.loop ? "infinite" : "1"} both;`;
  }

  const history = { past: [], future: [] };
  const pointers = new Map(); // active touches/mouse for pinch detection
  let drag = null;
  let spaceDown = false;
  let nextId = 1;
  let propsEdit = null;
  let hintTimer = null;

  // ---------- helpers ----------
  const esc = (s) => String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const getSel = () => state.objects.find((o) => o.id === state.selectedId) || null;
  const groupChildren = (g) => state.objects.filter((o) => o.parentId === g.id);
  const isGroup = (o) => o && o.type === "group";
  const dist = (pts) => Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  const mid = (pts) => ({ x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 });

  function toWorld(e) {
    const r = svg.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - state.panX) / state.zoom,
      y: (e.clientY - r.top - state.panY) / state.zoom
    };
  }

  function bbox(o) {
    if (o.type === "group") return { x:o.x, y:o.y, w:o.viewW || o.w, h:o.viewH || o.h };
    if (o.type === "poly") {
      const xs = o.points.map((p) => p.x);
      const ys = o.points.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }

  function rotAbout(p, c, deg) {
    const a = deg * Math.PI / 180, dx = p.x - c.x, dy = p.y - c.y;
    return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
  }

  // Bounds of the shape AFTER rotation (used for fit-to-view, thumbnails, export).
  function rbox(o) {
    const b = bbox(o);
    if (!o.rot) return b;
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]
      .map(([x, y]) => rotAbout({ x, y }, c, o.rot));
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  // Resize in the shape's own (unrotated) frame, keeping the opposite edge fixed on screen.
  function resizeRot(orig, handle, rot, p) {
    if (!rot) return resizeBox(orig, handle, p);
    const c0 = { x: orig.x + orig.w / 2, y: orig.y + orig.h / 2 };
    const nb = resizeBox(orig, handle, rotAbout(p, c0, -rot));
    const ax = handle.includes("w") ? orig.x + orig.w : handle.includes("e") ? orig.x : c0.x;
    const ay = handle.includes("n") ? orig.y + orig.h : handle.includes("s") ? orig.y : c0.y;
    const a = { x: ax, y: ay };
    const w0 = rotAbout(a, c0, rot);
    const w1 = rotAbout(a, { x: nb.x + nb.w / 2, y: nb.y + nb.h / 2 }, rot);
    nb.x += w0.x - w1.x;
    nb.y += w0.y - w1.y;
    return nb;
  }

  // Crop: drag a handle to change which part of the photo shows. The photo itself stays put.
  function cropMove(o, d, p) {
    const nb = resizeRot(d.orig, d.handle, d.rot, p);
    const c0 = d.crop, sx = d.orig.w / c0.w, sy = d.orig.h / c0.h;
    const left = d.orig.x - c0.x * sx, top = d.orig.y - c0.y * sy;
    const cx = clamp((nb.x - left) / sx, 0, 0.98), cy = clamp((nb.y - top) / sy, 0, 0.98);
    const cw = clamp(nb.w / sx, 0.02, 1 - cx), ch = clamp(nb.h / sy, 0.02, 1 - cy);
    o.crop = { x: cx, y: cy, w: cw, h: ch };
    o.x = left + cx * sx; o.y = top + cy * sy; o.w = cw * sx; o.h = ch * sy;
  }

  function resizeBox(orig, handle, p) {
    let x1 = orig.x, y1 = orig.y;
    let x2 = orig.x + orig.w, y2 = orig.y + orig.h;
    if (handle.includes("w")) x1 = p.x;
    if (handle.includes("e")) x2 = p.x;
    if (handle.includes("n")) y1 = p.y;
    if (handle.includes("s")) y2 = p.y;
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.max(1, Math.abs(x2 - x1)),
      h: Math.max(1, Math.abs(y2 - y1))
    };
  }

  function handlePoints(b) {
    const cx = b.x + b.w / 2, rx = b.x + b.w;
    const cy = b.y + b.h / 2, by = b.y + b.h;
    return [
      ["nw", b.x, b.y], ["n", cx, b.y], ["ne", rx, b.y], ["e", rx, cy],
      ["se", rx, by], ["s", cx, by], ["sw", b.x, by], ["w", b.x, cy]
    ];
  }

  function makeObject(type, x, y) {
    const id = nextId++;
    if (type === "rect") return { id, type, x, y, w: 0, h: 0, rx: 0, fill: "#14b8a6", stroke: "#000000", strokeWidth: 0 };
    if (type === "ellipse") return { id, type, x, y, w: 0, h: 0, fill: "#22c55e", stroke: "#000000", strokeWidth: 0 };
    if (type === "arc") return { id, type, x, y, w: 0, h: 0, start: 0, sweep: 270, ratio: 0, fill: "#f59e0b", stroke: "#000000", strokeWidth: 0 };
    if (type === "hotspot") return { id, type: "rect", x, y, w: 0, h: 0, rx: 12, fill: "#14b8a6", stroke: "#000000", strokeWidth: 0, hot: true };
    if (type === "hotspotoval") return { id, type: "ellipse", x, y, w: 0, h: 0, fill: "#14b8a6", stroke: "#000000", strokeWidth: 0, hot: true };
    if (type === "text") return { id, type, x, y, w: 180, h: 36, text: "Text", size: 22, fill: "#111111" };
    return { id, type: "poly", points: [], fill: "#f59e0b", stroke: "#000000", strokeWidth: 0 };
  }

  function labelOf(o) {
    if (o.type === "frame") return `${o.name} frame`;
    if (o.type === "el") return `${o.kind} ${o.id}`;
    if (o.hot) return `hotspot ${o.id}`;
    if (o.type === "icon") return `icon ${o.name || o.id}`;
    if (o.type === "text") return `text: ${o.text.slice(0, 14)}`;
    return `${o.type} ${o.id}`;
  }

  // ---------- history (snapshot based) ----------
  // Snapshots are JSON strings so their memory cost is known; the oldest are dropped past a size cap.
  const HIST_MAX_CHARS = 24e6;
  function snapshot() {
    return JSON.stringify({ objects: state.objects, selectedId: state.selectedId });
  }
  function trimHistory() {
    while (history.past.length > 100) history.past.shift();
    let tot = history.past.reduce((a, x) => a + x.length, 0);
    while (tot > HIST_MAX_CHARS && history.past.length > 1) tot -= history.past.shift().length;
  }
  function pushHistory() {
    history.past.push(snapshot());
    trimHistory();
    history.future = [];
  }
  function restore(raw) {
    const snap = JSON.parse(raw);
    state.objects = snap.objects;
    syncActive();
    state.selectedId = snap.selectedId;
    render();
  }
  function undo() {
    if (!history.past.length) return;
    history.future.push(snapshot());
    restore(history.past.pop());
  }
  function redo() {
    if (!history.future.length) return;
    history.past.push(snapshot());
    restore(history.future.pop());
  }

  // ---------- rendering ----------
  // ---------- arc (pie / donut), edge blend, depth, mask and macro ----------
  const RAD = Math.PI / 180;
  const MASKABLE = ["rect", "ellipse", "poly", "arc"];
  let arcTip = null; // live label while an arc handle is dragged
  let fxScope = null; // object list being drawn for an export or thumbnail (null = the editor's active screen)
  const arcStart = (o) => (((o.start || 0) % 360) + 360) % 360;
  const arcSweep = (o) => clamp(o.sweep == null ? 270 : o.sweep, 1, 360);
  const edgeOf = (o) => clamp(o.edge || 0, 0, 100);
  const macroOf = (o) => clamp(o.macro || 0, 0, 100);
  // Arc path in world coordinates. Angles: 0 = 3 o'clock, clockwise. Ratio 0 = pie, bigger = thicker ring.
  function arcD(o, dx = 0, dy = 0) {
    const cx = o.x + o.w / 2 + dx, cy = o.y + o.h / 2 + dy, rx = o.w / 2, ry = o.h / 2;
    const a0 = arcStart(o) * RAD, sw = arcSweep(o) * RAD, a1 = a0 + sw;
    const k = clamp(o.ratio || 0, 0, 0.98);
    const P = (a, f) => [(cx + rx * f * Math.cos(a)).toFixed(2), (cy + ry * f * Math.sin(a)).toFixed(2)];
    const big = sw > Math.PI ? 1 : 0;
    const [x0, y0] = P(a0, 1), [x1, y1] = P(a1, 1);
    if (k < 0.005) return `M${cx},${cy} L${x0},${y0} A${rx},${ry} 0 ${big} 1 ${x1},${y1} Z`;
    const [ix1, iy1] = P(a1, k), [ix0, iy0] = P(a0, k);
    return `M${x0},${y0} A${rx},${ry} 0 ${big} 1 ${x1},${y1} L${ix1},${iy1} A${rx * k},${ry * k} 0 ${big} 0 ${ix0},${iy0} Z`;
  }
  // An ellipse becomes a pie or arc when its sweep is less than a full turn.
  const ellSweep = (o) => clamp(o.sweep == null ? 360 : o.sweep, 1, 360);
  const isEllPie = (o) => o.type === "ellipse" && ellSweep(o) < 359.5;
  const ellAsArc = (o) => ({ ...o, start: arcStart(o), sweep: ellSweep(o) });
  // Ellipse with a hole (donut): outer ellipse plus inner ellipse, drawn with even-odd fill.
  function ringD(o, dx = 0, dy = 0) {
    const cx = o.x + o.w / 2 + dx, cy = o.y + o.h / 2 + dy, rx = o.w / 2, ry = o.h / 2, k = clamp(o.ratio || 0, 0, 0.98);
    const ell = (f) => `M${cx - rx * f},${cy} A${rx * f},${ry * f} 0 1 0 ${cx + rx * f},${cy} A${rx * f},${ry * f} 0 1 0 ${cx - rx * f},${cy} Z`;
    return ell(1) + (k > 0.005 ? ell(k) : "");
  }
  // Outline of a mask-capable shape, shifted by dx, dy.
  function shapeD(m, dx = 0, dy = 0) {
    if (m.type === "arc") return arcD(m, dx, dy);
    if (m.type === "ellipse") {
      const cx = m.x + m.w / 2 + dx, cy = m.y + m.h / 2 + dy, rx = m.w / 2, ry = m.h / 2;
      return `M${cx - rx},${cy} A${rx},${ry} 0 1 0 ${cx + rx},${cy} A${rx},${ry} 0 1 0 ${cx - rx},${cy} Z`;
    }
    if (m.type === "poly") return roundPath(m.points.map((p) => ({ x: p.x + dx, y: p.y + dy })), m.rx || 0);
    const x = m.x + dx, y = m.y + dy, w = m.w, h = m.h, r = Math.max(0, Math.min(m.rx || 0, w / 2, h / 2));
    return `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${y + h - r} A${r},${r} 0 0 1 ${x + w - r},${y + h} H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r} V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`;
  }
  // Polygon approximation (world coordinates, rotation applied) for CSS clip-path in exports.
  function outlinePts(m) {
    const bb = bbox(m), cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2, rx = bb.w / 2, ry = bb.h / 2;
    let pts;
    if (m.type === "poly") pts = m.points.slice();
    else if (m.type === "ellipse") pts = Array.from({ length: 72 }, (_, i) => ({ x: cx + rx * Math.cos(i * Math.PI / 36), y: cy + ry * Math.sin(i * Math.PI / 36) }));
    else if (m.type === "arc") {
      const a0 = arcStart(m) * RAD, sw = arcSweep(m) * RAD, k = clamp(m.ratio || 0, 0, 0.98), N = 48;
      pts = [];
      for (let i = 0; i <= N; i++) { const a = a0 + sw * i / N; pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }); }
      if (k >= 0.005) for (let i = N; i >= 0; i--) { const a = a0 + sw * i / N; pts.push({ x: cx + rx * k * Math.cos(a), y: cy + ry * k * Math.sin(a) }); }
      else pts.push({ x: cx, y: cy });
    } else pts = [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y }, { x: m.x + m.w, y: m.y + m.h }, { x: m.x, y: m.y + m.h }];
    if (m.rot) pts = pts.map((p) => rotAbout(p, { x: cx, y: cy }, m.rot));
    return pts;
  }
  // The shape picked in "Mask" clips this element. Returns the masking object or null.
  const maskerOf = (o) => {
    if (o.maskBy == null) return null;
    return (fxScope || state.objects).find((q) => q.id === Number(o.maskBy) && q.id !== o.id && MASKABLE.includes(q.type)) || null;
  };
  // Editor defs for edge blend and mask. Ids are per object, so they never clash.
  function fxDefs(o) {
    let s = "";
    if (edgeOf(o) > 0 && !o.hot) {
      const b = bbox(o), st = Math.max(0.5, edgeOf(o) / 100 * Math.min(b.w, b.h) * 0.18), pad = st * 3;
      s += `<filter id="edf${o.id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${st.toFixed(2)}"/></filter>` +
        `<mask id="edm${o.id}" maskUnits="userSpaceOnUse" x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}"><g filter="url(#edf${o.id})"><path d="${shapeD(o)}" fill="#fff"/></g></mask>`;
    }
    const mk = maskerOf(o);
    if (mk) {
      const mb = bbox(mk), rot = mk.rot ? ` transform="rotate(${mk.rot} ${mb.x + mb.w / 2} ${mb.y + mb.h / 2})"` : "";
      s += `<clipPath id="mk${o.id}"><path d="${shapeD(mk)}"${rot}/></clipPath>`;
    }
    return s;
  }
  const edgeWrap = (o, s) => (edgeOf(o) > 0 && !o.hot ? `<g mask="url(#edm${o.id})">${s}</g>` : s);
  // Edge blend and mask for the HTML export: plain CSS, so the exported page needs no editor code.
  function fxExportCSS(o, b) {
    let s = "";
    if (edgeOf(o) > 0 && !o.hot) {
      const st = Math.max(0.5, edgeOf(o) / 100 * Math.min(b.w, b.h) * 0.18);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(1, b.w)} ${Math.max(1, b.h)}"><defs><filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${st.toFixed(2)}"/></filter></defs><g filter="url(#f)"><path d="${shapeD(o, -b.x, -b.y)}" fill="#fff"/></g></svg>`;
      const url = "data:image/svg+xml," + encodeURIComponent(svg).replace(/[()']/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
      s += `-webkit-mask-image:url('${url}');mask-image:url('${url}');-webkit-mask-size:100% 100%;mask-size:100% 100%;`;
    }
    const mk = maskerOf(o);
    if (mk) s += `clip-path:polygon(${outlinePts(mk).map((p) => `${(p.x - b.x).toFixed(1)}px ${(p.y - b.y).toFixed(1)}px`).join(",")});`;
    return s;
  }
  // Three handles on an arc: start, sweep (end) and ratio (ring thickness, on the middle angle).
  function arcHandlesSVG(o, k) {
    const b = bbox(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2, ry = b.h / 2;
    const P = (deg, f) => [cx + rx * f * Math.cos(deg * RAD), cy + ry * f * Math.sin(deg * RAD)];
    const a0 = arcStart(o), sw = arcSweep(o), kk = clamp(o.ratio || 0, 0, 0.98);
    const pts = { start: P(a0, 1), sweep: P(a0 + sw, 1), ratio: P(a0 + sw / 2, kk) };
    let s = "";
    for (const name of Object.keys(pts)) {
      const [x, y] = pts[name];
      s += `<circle data-arc="${name}" cx="${x}" cy="${y}" r="${18 * k}" fill="transparent"/>` +
        `<circle data-arc="${name}" cx="${x}" cy="${y}" r="${8 * k}" fill="${name === "ratio" ? ACCENT : "#fff"}" stroke="${ACCENT}" stroke-width="${2 * k}"/>`;
    }
    if (arcTip && drag && drag.mode === "arc" && pts[drag.part]) {
      const [x, y] = pts[drag.part];
      s += `<text x="${x}" y="${y - 18 * k}" text-anchor="middle" font-size="${13 * k}" font-weight="700" fill="#fff" stroke="${ACCENT}" stroke-width="${5 * k}" paint-order="stroke" pointer-events="none">${arcTip}</text>`;
    }
    return s;
  }

  // ---------- cut a shape in two with a drawn line ----------
  let cutLine = null; // points of the line being drawn with the Cut tool
  const CUTTABLE = ["rect", "ellipse", "poly", "arc"];
  function cutSVG(k) {
    return `<polyline points="${cutLine.map((p) => `${p.x},${p.y}`).join(" ")}" fill="none" stroke="${ACCENT}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${4 * k}" stroke-linecap="round" pointer-events="none"/>`;
  }
  // Splits the outline of o along line (which must cross the outline exactly twice). Returns two poly objects or null.
  function cutPieces(o, line) {
    const poly = outlinePts(o), n = poly.length;
    const cross = (a, b, c, d) => {
      const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
      const den = r.x * s.y - r.y * s.x;
      if (Math.abs(den) < 1e-9) return null;
      const qp = { x: c.x - a.x, y: c.y - a.y };
      const t = (qp.x * s.y - qp.y * s.x) / den, u = (qp.x * r.y - qp.y * r.x) / den;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
    };
    let hits = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      for (let j = 0; j < line.length - 1; j++) {
        const h = cross(a, b, line[j], line[j + 1]);
        if (h) hits.push({ edge: i, t: h.t, line: j, u: h.u, pt: { x: a.x + (b.x - a.x) * h.t, y: a.y + (b.y - a.y) * h.t } });
      }
    }
    const uniq = [];
    for (const h of hits) if (!uniq.some((q) => Math.hypot(q.pt.x - h.pt.x, q.pt.y - h.pt.y) < 0.5)) uniq.push(h);
    if (uniq.length !== 2) return null;
    uniq.sort((x, y) => x.line - y.line || x.u - y.u);
    const A = uniq[0], B = uniq[1];
    const ring = []; let posA = -1, posB = -1;
    for (let i = 0; i < n; i++) {
      ring.push(poly[i]);
      uniq.filter((h) => h.edge === i).sort((x, y) => x.t - y.t).forEach((h) => {
        if (h === A) posA = ring.length;
        if (h === B) posB = ring.length;
        ring.push(h.pt);
      });
    }
    const arcFwd = (from, to) => { const out = []; let k = from; for (;;) { out.push(ring[k]); if (k === to) break; k = (k + 1) % ring.length; } return out; };
    const lineSeq = [];
    for (let j = 0; j < line.length; j++) {
      lineSeq.push(line[j]);
      if (j < line.length - 1) uniq.filter((h) => h.line === j).sort((x, y) => x.u - y.u).forEach((h) => lineSeq.push(h.pt));
    }
    const inner = lineSeq.slice(lineSeq.indexOf(A.pt) + 1, lineSeq.indexOf(B.pt));
    const p1 = [...arcFwd(posA, posB), ...inner.slice().reverse()];
    const p2 = [...arcFwd(posB, posA), ...inner];
    if (p1.length < 3 || p2.length < 3) return null;
    const make = (pts) => {
      const c = clone(o);
      ["start", "sweep", "ratio", "triggers", "motion", "anim", "maskBy", "startHidden", "hot"].forEach((k) => delete c[k]);
      return { ...c, id: nextId++, type: "poly", points: pts.map((p) => ({ x: p.x, y: p.y })), rot: 0, rx: 0 };
    };
    return [make(p1), make(p2)];
  }
  function doCut(line) {
    if (!line || line.length < 2) return;
    const cands = [getSel()].concat(state.objects.slice().reverse());
    for (const o of cands) {
      if (!o || !CUTTABLE.includes(o.type) || o.parentId || o.hot) continue;
      const pieces = cutPieces(o, line);
      if (!pieces) continue;
      pushHistory();
      const i = state.objects.indexOf(o);
      state.objects.splice(i, 1, ...pieces);
      state.selectedId = null; state.selectedIds = [];
      flash("Shape cut in two. Tap a piece to change its color.");
      return;
    }
    flash("Draw a line that crosses the edge of a shape twice.");
  }
  // Smart animate: layers with the same name on both screens glide from their old place.
  function smartPairs(oldList, newList) {
    const out = [];
    for (const n of newList) {
      if (!n.name || n.type === "frame" || n.parentId) continue;
      const o = oldList.find((q) => q.name === n.name && q.type !== "frame" && !q.parentId);
      if (o) out.push([o, n]);
    }
    return out;
  }

  let inExport = false; // true while an image is made: no editor decoration (bezel, notch, labels, badges)
  // A 3D object: an outer group (the animation node) around a matrix group that holds the flat shape.
  function shapeSVG(o) {
    const base = shape2D(o);
    if (o.type === "frame" || !needs3D(o)) return base;
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const inner = base.replace(`data-id="${o.id}"`, "");
    const m = matrix3D(o, absOf(o)).map((v) => v.toFixed(3)).join(",");
    return `<g data-id="${o.id}"><g data-m3="1" transform="matrix(${m})"><g transform="translate(${-cx} ${-cy})">${inner}</g></g></g>`;
  }
  function shape2D(o) {
    if (o.type === "group") {
      const vw = Math.max(1, o.viewW || o.w), vh = Math.max(1, o.viewH || o.h);
      const kids = groupChildren(o).filter(q => !state.preview || !state.hidden.has(q.id)).map(shapeSVG).join("");
      const content = state.preview
        ? `<g data-group-content="${o.id}" transform="translate(${-Math.max(0,o.scrollX||0)} ${-Math.max(0,o.scrollY||0)})">${kids}</g>`
        : kids;
      return `<defs><clipPath id="grpclip${o.id}"><rect x="${o.x}" y="${o.y}" width="${vw}" height="${vh}"/></clipPath></defs>` +
        `<g data-id="${o.id}" data-group="${o.id}"><rect x="${o.x}" y="${o.y}" width="${vw}" height="${vh}" fill="${state.preview ? 'transparent' : '#ff6b5708'}" stroke="${state.preview ? 'none' : '#ff6b57'}" stroke-dasharray="${state.preview ? 'none' : '5 4'}"/>` +
        `<g clip-path="url(#grpclip${o.id})" data-scroll-group="${o.id}">${content}</g></g>`;
    }
    const inner = shapeInner(o);
    if (!inner) return inner;
    const defs = o.type === "frame" ? "" : gradDef(o) + filterDef(o) + fxDefs(o);
    if (o.type === "frame") return defs + inner;
    let body = edgeWrap(o, inner);
    if (o.rot) { const b = bbox(o); body = `<g transform="rotate(${o.rot} ${b.x + b.w / 2} ${b.y + b.h / 2})">${body}</g>`; }
    if (maskerOf(o)) body = `<g clip-path="url(#mk${o.id})">${body}</g>`;
    return defs + body;
  }

  // Paint style: filled (default), outline only, liquid glass, or an invisible hit area ("hotspot").
  function paintAttrs(o, stroke) {
    if (o.hot) return state.preview ? ` fill="transparent"` : ` fill="rgba(255,107,87,.14)" stroke="#ff6b57" stroke-width="2" stroke-dasharray="8 6"`;
    if (o.paint === "outline") return ` fill="none" pointer-events="all" stroke="${fillRef(o)}" stroke-width="${o.ow || 3}"`;
    return ` fill="${fillRef(o)}"${fillOp(o)}${stroke}`;
  }
  const GLASS_DEFAULT = { blur: 18, tintA: 16, sat: 160 };
  function glassCSS(o) {
    const g = { ...GLASS_DEFAULT, ...(o.glass || {}) }, f = `blur(${g.blur}px) saturate(${g.sat}%)`;
    return `background:linear-gradient(135deg,rgba(255,255,255,.30),rgba(255,255,255,.04) 60%),${hexA(o.fill || "#ffffff", g.tintA / 100)};` +
      `backdrop-filter:${f};-webkit-backdrop-filter:${f};border:1px solid rgba(255,255,255,.4);` +
      `box-shadow:inset 0 1px 1px rgba(255,255,255,.65),inset 0 -1px 1px rgba(255,255,255,.18),0 10px 30px rgba(0,0,0,.14);`;
  }
  const polyClip = (o, b) => `clip-path:polygon(${o.points.map((q) => `${q.x - b.x}px ${q.y - b.y}px`).join(",")});`;
  function glassSVG(o, id) {
    const b = o.type === "poly" ? bbox(o) : { x: o.x, y: o.y, w: o.w, h: o.h };
    const shape = o.type === "ellipse" ? "border-radius:50%;" : o.type === "poly" ? polyClip(o, b) : `border-radius:${o.rx || 0}px;`;
    return `<g ${id}><foreignObject x="${b.x}" y="${b.y}" width="${Math.max(1, b.w)}" height="${Math.max(1, b.h)}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;box-sizing:border-box;${shape}${glassCSS(o)}"></div></foreignObject></g>`;
  }
  function shapeInner(o) {
    const fl = filterCSS(o);
    const st = (state.preview && animCSS(o) ? animCSS(o) + "transform-box:fill-box;transform-origin:center;" : "") +
      (fl ? `filter:${fl};` : "") + blendCSS(o);
    const pv = st ? ` style="${st}"` : "";
    const op = o.opacity < 1 ? ` opacity="${o.opacity}"` : "";
    const id = `data-id="${o.id}"${op}${pv}`;
    const stroke = o.strokeWidth ? ` stroke="${esc(o.stroke)}" stroke-width="${o.strokeWidth}"${dashAttr(o)}` : "";
    if (o.type === "frame" && inExport) return `<g ${id}><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.radius || 0}" fill="${esc(o.fill)}"/></g>`;
    if (o.type === "frame") {
      const dev = o.device, r = o.radius || 0, vh = o.viewH || o.h;
      let deco = "";
      if (dev === "mobile" || dev === "tablet") {
        deco += `<rect x="${o.x - 12}" y="${o.y - 12}" width="${o.w + 24}" height="${vh + 24}" rx="${r + 12}" fill="#15131f" pointer-events="none"/>`;
      }
      if (dev === "pc") {
        deco += `<rect x="${o.x}" y="${o.y - 40}" width="${o.w}" height="44" rx="10" fill="#d9d8e2" pointer-events="none"/>`;
        ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
          deco += `<circle cx="${o.x + 22 + i * 22}" cy="${o.y - 20}" r="6" fill="${c}" pointer-events="none"/>`;
        });
      }
      let notch = "";
      if (dev === "mobile") notch = `<rect x="${o.x + o.w / 2 - 60}" y="${o.y + 10}" width="120" height="26" rx="13" fill="#15131f" pointer-events="none"/>`;
      const fold = o.h > vh + 1
        ? `<line x1="${o.x}" x2="${o.x + o.w}" y1="${o.y + vh}" y2="${o.y + vh}" stroke="#ff6b57" stroke-width="2" stroke-dasharray="8 6" pointer-events="none"/><text x="${o.x + 8}" y="${o.y + vh - 8}" font-size="12" fill="#ff6b57" pointer-events="none">screen bottom</text>` : "";
      const ly = o.y - (dev === "pc" ? 54 : 24);
      return `<g ${id}>${deco}<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${r}" fill="${esc(o.fill)}" pointer-events="none"/>${notch}${fold}` +
        `<text x="${o.x}" y="${ly}" font-size="14" fill="#9a94bd" pointer-events="none">${esc(o.name)} ${Math.round(o.w)} x ${Math.round(o.h)}</text></g>`;
    }
    if (o.type === "image") {
      const clip = o.rx ? `<clipPath id="cl${o.id}"><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.rx}"/></clipPath>` : "";
      const cp = o.rx ? ` clip-path="url(#cl${o.id})"` : "";
      if (o.crop && o.iw) {
        const c = o.crop;
        return `<g ${id}>${clip}<svg x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" viewBox="${c.x * o.iw} ${c.y * o.ih} ${c.w * o.iw} ${c.h * o.ih}" preserveAspectRatio="none"${cp}><image href="${esc(o.src)}" width="${o.iw}" height="${o.ih}" preserveAspectRatio="none"/></svg></g>`;
      }
      const mz = macroOf(o);
      if (mz) {
        const cx = o.x + o.w / 2, cy = o.y + o.h / 2, z = (1 + mz / 100 * 1.5).toFixed(3);
        return `<g ${id} clip-path="url(#mz${o.id})"><clipPath id="mz${o.id}"><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.rx || 0}"/></clipPath>` +
          `<image href="${esc(o.src)}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none" transform="translate(${cx} ${cy}) scale(${z}) translate(${-cx} ${-cy})"/></g>`;
      }
      return `<g ${id}>${clip}<image href="${esc(o.src)}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none"${cp}/></g>`;
    }
    if (o.type === "icon") {
      return `<g ${id}><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="transparent"/>` +
        `<svg x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" viewBox="0 0 256 256" fill="${esc(o.fill || "#17191d")}" preserveAspectRatio="xMidYMid meet" overflow="visible" pointer-events="none">${safeIcon(o.svg)}</svg></g>`;
    }
    if (o.type === "model") {
      const clip = o.rx ? `<clipPath id="cl${o.id}"><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.rx}"/></clipPath>` : "";
      const cp = o.rx ? ` clip-path="url(#cl${o.id})"` : "";
      const bg = o.bg3d ? `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="${esc(o.bg3d)}"${cp}/>` : "";
      const badge = (state.preview || inExport) ? "" : `<g pointer-events="none"><rect x="${o.x + 6}" y="${o.y + 6}" width="30" height="18" rx="9" fill="#ff6b57"/><text x="${o.x + 21}" y="${o.y + 19}" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">3D</text></g>`;
      return `<g ${id}>${clip}<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="transparent"/>${bg}<image href="${esc(o.poster || "")}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="xMidYMid meet"${cp}/>${badge}</g>`;
    }
    if (o.type === "chart") return `<g ${id}><rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="transparent"/>${chartBody(o, o.x, o.y)}</g>`;
    if (o.type === "el") return elSVG(o, id);
    if (o.paint === "glass" && !o.hot && (o.type === "rect" || o.type === "ellipse" || (o.type === "poly" && o.points.length))) return glassSVG(o, id);
    if (o.type === "rect") {
      return `<rect ${id} x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.rx || 0}"${paintAttrs(o, stroke)}/>`;
    }
    if (o.type === "ellipse") {
      if (isEllPie(o)) return `<path ${id} d="${arcD(ellAsArc(o))}"${paintAttrs(o, stroke)}/>`;
      if ((o.ratio || 0) > 0.005) return `<path ${id} fill-rule="evenodd" d="${ringD(o)}"${paintAttrs(o, stroke)}/>`;
      return `<ellipse ${id} cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" rx="${o.w / 2}" ry="${o.h / 2}"${paintAttrs(o, stroke)}/>`;
    }
    if (o.type === "arc") return `<path ${id} d="${arcD(o)}"${paintAttrs(o, stroke)}/>`;
    if (o.type === "text") {
      return `<g ${id}>` +
        `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="transparent"/>` +
        `<text x="${o.x}" y="${o.y + o.size}" font-size="${o.size}" font-family="${esc(o.font || FONTS[0][1])}" fill="${textPaint(o).fill}"${textPaint(o).stroke}>${String(o.text).split("\n").map((ln, i) => `<tspan x="${o.x}" dy="${i ? o.size * 1.25 : 0}">${esc(ln) || "&#160;"}</tspan>`).join("")}</text>` +
        `</g>`;
    }
    if (o.type === "poly" && o.points.length) {
      const pts = o.points.map((p) => `${p.x},${p.y}`).join(" ");
      return `<path ${id} d="${roundPath(o.points, o.rx || 0)}"${paintAttrs(o, stroke)}/>`;
    }
    return "";
  }

  const RayHooks = {};
  function selectionSVG(o, k) {
    let s = selectionInner(o, k);
    const b = bbox(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (o.type !== "frame") {
      s += `<line x1="${cx}" y1="${b.y}" x2="${cx}" y2="${b.y - 26 * k}" stroke="${ACCENT}" stroke-width="${1.5 * k}" pointer-events="none"/>` +
        `<circle data-rotate="1" cx="${cx}" cy="${b.y - 32 * k}" r="${10 * k}" fill="#fff" stroke="${ACCENT}" stroke-width="${2 * k}"/>`;
    }
    const links = (o.triggers || []).filter((t) => t.act === "goto");
    if (links.length) {
      const sc = state.screens.find((x) => x.id === String(links[0].target));
      s += `<text x="${b.x}" y="${b.y + b.h + 22 * k}" font-size="${12 * k}" font-weight="700" fill="${ACCENT}" pointer-events="none">→ ${esc(sc ? sc.name : "no screen")}${links.length > 1 ? ` +${links.length - 1}` : ""}</text>`;
    }
    if (o.rot) s = `<g transform="rotate(${o.rot} ${cx} ${cy})">${s}</g>`;
    // The Animate panel moves this wrapper so the handles follow the element's animated pose at the playhead.
    const off = RayHooks.selOffset ? RayHooks.selOffset(o) : "";
    return `<g data-selpose="${o.id}"${off ? ` transform="${off}"` : ""}>${s}</g>`;
  }

  function selectionInner(o, k) {
    if (o.type === "ellipse") {
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2, rx = o.w / 2, ry = o.h / 2, hx = cx + (o.ratio || 0) * rx;
      const ea = (arcStart(o) + ellSweep(o)) * RAD, ax = cx + Math.cos(ea) * rx / 2, ay = cy + Math.sin(ea) * ry / 2;
      return `<line x1="${cx}" y1="${cy}" x2="${ax}" y2="${ay}" stroke="${ACCENT}" stroke-width="${1.2 * k}" stroke-dasharray="${4 * k} ${3 * k}" pointer-events="none"/>` +
        `<circle data-eangle="1" cx="${ax}" cy="${ay}" r="${18 * k}" fill="transparent"/>` +
        `<circle data-eangle="1" cx="${ax}" cy="${ay}" r="${9 * k}" fill="#fff" stroke="${ACCENT}" stroke-width="${2 * k}"/>` +
        (isEllPie(o) ? `<text x="${cx}" y="${cy + ry + 22 * k}" font-size="${12 * k}" font-weight="700" fill="${ACCENT}" text-anchor="middle" pointer-events="none">Sweep ${Math.round(ellSweep(o))}°</text>` : "") +
        `<circle data-hole="1" cx="${hx}" cy="${cy}" r="${18 * k}" fill="transparent"/>` +
        `<circle data-hole="1" cx="${hx}" cy="${cy}" r="${9 * k}" fill="#fff" stroke="${ACCENT}" stroke-width="${2 * k}"/>` +
        (o.ratio > 0.005 ? `<text x="${cx}" y="${cy - ry - 10 * k}" font-size="${12 * k}" font-weight="700" fill="${ACCENT}" text-anchor="middle" pointer-events="none">Hole ${Math.round(o.ratio * 100)}%</text>` : "");
    }
    if (o.type === "poly") {
      const pts = o.points.map((p) => `${p.x},${p.y}`).join(" ");
      let s = `<polygon points="${pts}" fill="none" stroke="${ACCENT}" stroke-width="${1.5 * k}" stroke-dasharray="${6 * k} ${4 * k}" pointer-events="none"/>`;
      o.points.forEach((p, i) => {
        s += `<circle data-vertex="${i}" cx="${p.x}" cy="${p.y}" r="${18 * k}" fill="transparent"/>`;
        s += `<circle data-vertex="${i}" cx="${p.x}" cy="${p.y}" r="${8 * k}" fill="#fff" stroke="${ACCENT}" stroke-width="${2 * k}"/>`;
      });
      return s;
    }
    const b = bbox(o);
    let s = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${ACCENT}" stroke-width="${1.5 * k}" pointer-events="none"/>`;
    for (const [name, hx, hy] of handlePoints(b)) {
      s += `<rect data-handle="${name}" x="${hx - 18 * k}" y="${hy - 18 * k}" width="${36 * k}" height="${36 * k}" fill="transparent"/>`; // finger-sized hit area
      s += `<rect data-handle="${name}" x="${hx - 7 * k}" y="${hy - 7 * k}" width="${14 * k}" height="${14 * k}" fill="${state.cropMode && o.type === "image" ? ACCENT : "#fff"}" stroke="${ACCENT}" stroke-width="${1.5 * k}"/>`;
    }
    if (o.type === "arc") s += arcHandlesSVG(o, k);
    if (hasRadius(o) && o.type !== "poly") {
      const rx = b.x + b.w - Math.max(o.rx || 0, 22 * k);
      s += `<circle data-radius="1" cx="${rx}" cy="${b.y}" r="${18 * k}" fill="transparent"/>`;
      s += `<circle data-radius="1" cx="${rx}" cy="${b.y}" r="${9 * k}" fill="${ACCENT}" stroke="#fff" stroke-width="${2 * k}"/>`;
    }
    return s;
  }

  function dotsSVG(pts, k) {
    let s = "";
    if (pts.length > 1) s += `<line x1="${pts[0].x}" y1="${pts[0].y}" x2="${pts[1].x}" y2="${pts[1].y}" stroke="${ACCENT}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${4 * k}" pointer-events="none"/>`;
    return s + pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${6 * k}" fill="${ACCENT}" stroke="#fff" stroke-width="${2 * k}" pointer-events="none"/>`).join("");
  }

  function draftSVG(k) {
    const pts = state.draft;
    let s = "";
    if (pts.length > 1) {
      const line = pts.map((p) => `${p.x},${p.y}`).join(" ");
      s += `<polyline points="${line}" fill="none" stroke="${ACCENT}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${4 * k}" pointer-events="none"/>`;
    }
    s += pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${4 * k}" fill="${ACCENT}" pointer-events="none"/>`).join("");
    return s;
  }

  function scrollMax() {
    const fr = state.objects.find((q) => q.type === "frame");
    return fr ? Math.max(0, fr.h - (fr.viewH || fr.h)) : 0;
  }

  function applyScroll() {
    const g = document.getElementById("scrollG");
    if (g) g.setAttribute("transform", `translate(0 ${-state.scroll})`);
    if (live.size) layoutModels();
    if (state.preview) scrubStart();
  }


  // ---------- Prototype view: every screen side by side; drag a dot to connect ----------
  // A dot on an element links that element; the dot on a screen's frame links the whole screen.
  const PROTO_GAP = 220;
  let protoPos = {}; // "screenId|objectId" -> world point of its connection dot
  function protoFrame(sc) { return sc.objects.find((q) => q.type === "frame") || { id: 0, x: 0, y: 0, w: 390, h: 844 }; }
  function protoLayout() {
    const W = Math.max(390, ...state.screens.map((sc) => protoFrame(sc).w));
    return state.screens.map((sc, i) => {
      const fr = protoFrame(sc), bx = i * (W + PROTO_GAP);
      return { sc, fr, bx, W: fr.w, H: fr.h, ox: bx - fr.x, oy: -fr.y };
    });
  }
  function screenObjs(sid) {
    if (sid === state.activeScreen) return state.objects;
    const sc = state.screens.find((x) => x.id === String(sid));
    return sc ? sc.objects : null;
  }
  function protoScreenAt(p) {
    return protoLayout().find((L) => p.x >= L.bx - 30 && p.x <= L.bx + L.W + 30 && p.y >= -30 && p.y <= L.H + 30) || null;
  }
  // Only responsive elements (buttons, inputs, hotspots) and the screen itself can be connected.
  const protoLinkable = (o) => o.type === "frame" || o.type === "el" || !!o.hot;
  function protoSVG(k) {
    const lay = protoLayout();
    protoPos = {};
    let s = "", dotS = "";
    const R = 12 * k;
    // Every element's anchor point is the middle of its right edge (on the edge, not floating).
    lay.forEach((L) => {
      const { sc, ox, oy, fr } = L;
      fxScope = sc.objects;
      s += `<g transform="translate(${ox} ${oy})">` + sc.objects.filter((q) => !q.parentId).map(shapeSVG).join("") + `</g>`;
      s += `<text data-pscreen="${esc(sc.id)}" x="${L.bx}" y="${-14 * k}" font-size="${14 * k}" font-weight="700" fill="#555" style="cursor:pointer">${esc(sc.name)}</text>`;
      sc.objects.forEach((o) => {
        // children of scroll groups are positioned on the page too, so their dots are shown
        const pt = o.type === "frame" ? { x: L.bx + fr.w, y: fr.h / 2 } : (() => { const b = bbox(o); return { x: b.x + b.w + ox, y: b.y + b.h / 2 + oy }; })();
        protoPos[sc.id + "|" + o.id] = pt;
        if (!protoLinkable(o)) return;
        const key = sc.id + "|" + o.id, fill = o.type === "frame" ? "#111" : ACCENT;
        dotS += `<circle data-pdot="${esc(key)}" cx="${pt.x}" cy="${pt.y}" r="${R * 1.6}" fill="transparent" style="cursor:crosshair"/>` +
          `<circle cx="${pt.x}" cy="${pt.y}" r="${R}" fill="${fill}" stroke="#fff" stroke-width="${2 * k}" pointer-events="none"/>` +
          `<path d="M${pt.x - 5 * k},${pt.y}H${pt.x + 5 * k}M${pt.x},${pt.y - 5 * k}V${pt.y + 5 * k}" stroke="#fff" stroke-width="${2.2 * k}" stroke-linecap="round" pointer-events="none"/>`;
      });
    });
    // Arrows from each connected element (or screen) to its target screen, labelled with both names.
    lay.forEach((L) => {
      L.sc.objects.forEach((o) => {
        const trg = (o.triggers || []).find((t) => t.act === "goto" && (t.on || "click") === "click");
        if (!trg) return;
        const from = protoPos[L.sc.id + "|" + o.id];
        const TL = lay.find((x) => x.sc.id === String(trg.target));
        if (!from || !TL) return;
        const to = { x: TL.bx - 8 * k, y: TL.fr.h / 2 };
        const dx = Math.max(120 * k, Math.abs(to.x - from.x) * 0.4);
        const c1 = { x: from.x + dx, y: from.y }, c2 = { x: to.x - dx, y: to.y };
        const d = `M${from.x},${from.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${to.x},${to.y}`;
        const vx = to.x - c2.x, vy = to.y - c2.y, vl = Math.hypot(vx, vy) || 1, ux = vx / vl, uy = vy / vl;
        const bx0 = to.x - ux * 14 * k, by0 = to.y - uy * 14 * k, hw = 6 * k;
        const link = `${L.sc.id}|${o.id}|${(o.triggers || []).indexOf(trg)}`;
        const srcName = o.type === "frame" ? L.sc.name : labelOf(o);
        const tgtName = TL.sc.name;
        s += `<path data-plink="${esc(link)}" d="${d}" fill="none" stroke="transparent" stroke-width="${16 * k}" style="cursor:pointer"/>` +
          `<path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="${2.2 * k}" pointer-events="none"/>` +
          `<path d="M${to.x},${to.y} L${bx0 - uy * hw},${by0 + ux * hw} L${bx0 + uy * hw},${by0 - ux * hw} Z" fill="${ACCENT}" pointer-events="none"/>`;
        const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
        s += `<text x="${mx}" y="${my - 16 * k}" font-size="${12 * k}" font-weight="700" fill="${ACCENT}" text-anchor="middle" pointer-events="none">${esc(srcName)} → ${esc(tgtName)}</text>` +
          `<text x="${mx}" y="${my - 3 * k}" font-size="${11 * k}" fill="${ACCENT}" text-anchor="middle" pointer-events="none">${esc(flowLabel(trg))}</text>`;
      });
    });
    if (state.linkFrom && protoPos[state.linkFrom]) {
      const from = protoPos[state.linkFrom], cur = state.linkCur || from;
      const hit = protoScreenAt(cur);
      s += `<line x1="${from.x}" y1="${from.y}" x2="${cur.x}" y2="${cur.y}" stroke="${ACCENT}" stroke-width="${2.2 * k}" stroke-dasharray="${6 * k} ${4 * k}" pointer-events="none"/>`;
      s += `<circle cx="${cur.x}" cy="${cur.y}" r="${4 * k}" fill="${ACCENT}" pointer-events="none"/>`;
      if (hit) s += `<rect x="${hit.bx - 6 * k}" y="${-6 * k}" width="${hit.W + 12 * k}" height="${hit.H + 12 * k}" rx="${12 * k}" fill="none" stroke="${ACCENT}" stroke-width="${3 * k}" pointer-events="none"/>`;
    }
    fxScope = null;
    return s + dotS; // dots last, so they are always on top and easy to grab
  }
  // Connect the dragged dot's element (or screen) to a target screen, then open its transition settings.
  function linkProto(key, tid) {
    const [sid, oid] = key.split("|");
    syncActive();
    const list = screenObjs(sid);
    const o = list && list.find((q) => q.id === Number(oid));
    if (!o) return;
    pushHistory();
    o.triggers = o.triggers || [];
    let i = o.triggers.findIndex((x) => x.act === "goto" && (x.on || "click") === "click");
    if (i < 0) { o.triggers.push({ on: "click", act: "goto", target: tid, ...FLOW_DEFAULT }); i = o.triggers.length - 1; }
    else o.triggers[i].target = tid;
    scheduleSave();
    openConnect(o.id, i, sid);
  }
  function enterProto() {
    syncActive(); state.linkFrom = null;
    state.selectedId = null; state.selectedIds = []; state.draft = null; state.tool = "select";
    const lay = protoLayout(), last = lay[lay.length - 1];
    const totalW = last.bx + last.W, H = Math.max(...lay.map((L) => L.H));
    const r = svg.getBoundingClientRect();
    // leave room on both sides for the connection dots that sit just outside each screen
    state.zoom = clamp(Math.min((r.width - 110) / totalW, (r.height - 140) / H, 1), 0.1, 2);
    state.panX = 56;
    state.panY = Math.max(56, (r.height - H * state.zoom) / 2 + 24);
    render();
  }

  // ---------- one canvas for all screens ----------
  function shiftObj(o, dx, dy) {
    if (o.points) o.points = o.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    if (o.x != null) { o.x += dx; o.y += dy; }
    if (o.motion && o.motion.frames) o.motion.frames.forEach((f) => { if (f.x != null) f.x += dx; if (f.y != null) f.y += dy; });
    return o;
  }
  function screenBounds(sc) {
    const fr = sc.objects.find((q) => q.type === "frame" && !q.parentId);
    if (fr) return { x: fr.x, y: fr.y, w: fr.w, h: fr.h };
    return imgBounds(sc.objects.filter((q) => !q.parentId));
  }
  // Corner handles on every screen: drag one to move that whole screen anywhere on the canvas.
  function screenCornersSVG(k) {
    const s = 12 * k;
    return state.screens.map((sc) => {
      const b = screenBounds(sc);
      if (!b) return "";
      return [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) =>
        `<rect data-scrcorner="${esc(sc.id)}" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="${2 * k}" fill="#fff" stroke="#6366f1" stroke-width="${1.5 * k}" style="cursor:move"/>`).join("");
    }).join("");
  }
  function activateScreen(sid) {
    if (sid === state.activeScreen) return;
    syncActive();
    const sc = state.screens.find((x) => x.id === sid);
    if (!sc) return;
    state.activeScreen = sid; state.objects = sc.objects;
    state.selectedId = null; state.selectedIds = []; state.draft = null;
    history.past = []; history.future = [];
  }
  function selectInRect(a, b) {
    const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
    if (x2 - x1 < 2 && y2 - y1 < 2) return;
    const hit = (list) => list.filter((o) => {
      if (o.parentId) return false;
      const q = bbox(o);
      // A screen frame is picked only when the box fully encloses it, so a small box never selects a whole screen.
      if (o.type === "frame") return q.x >= x1 && q.x + q.w <= x2 && q.y >= y1 && q.y + q.h <= y2;
      return q.x < x2 && q.x + q.w > x1 && q.y < y2 && q.y + q.h > y1;
    });
    let list = hit(state.objects);
    if (!list.length) {
      const other = state.screens.find((s) => s.id !== state.activeScreen && hit(s.objects).length);
      if (other) { activateScreen(other.id); list = hit(state.objects); }
    }
    state.selectedIds = list.map((o) => o.id);
    state.selectedId = state.selectedIds[state.selectedIds.length - 1] ?? null;
  }

  function drawWorld() {
    kfDynamic.textContent = customKF() + "\n" + motionCSS(state.objects);
    world.setAttribute("transform", `translate(${state.panX} ${state.panY}) scale(${state.zoom})`);
    if (state.preview && world.dataset.pv === "1") {
      zoomLabel.textContent = Math.round(state.zoom * 100) + "%";
      layoutModels();
      return;
    }
    world.dataset.pv = state.preview ? "1" : "0";
    if (state.preview) kfStyle.textContent = KEYFRAMES + "\n" + UF_EL_CSS + "\n" + motionCSS(state.objects);
    const k = 1 / state.zoom;
    if (state.proto && !state.preview) { world.innerHTML = protoSVG(k); return; }
    let html;
    const pfr = state.objects.find((q) => q.type === "frame");
    if (state.preview && pfr) {
      // Always clip Play mode to the frame viewport, even when the frame has no vertical overflow.
      const vh = pfr.viewH || pfr.h;
      html = shapeSVG({ ...pfr, h: vh }) +
        `<defs><clipPath id="vp"><rect x="${pfr.x}" y="${pfr.y}" width="${pfr.w}" height="${vh}"/></clipPath></defs>` +
        `<g clip-path="url(#vp)"><g id="scrollG" transform="translate(0 ${-state.scroll})">` +
        visibleObjs().filter((q) => q.type !== "frame" && !q.parentId).map(shapeSVG).join("") + `</g></g>`;
    } else {
      html = state.screens.map((sc) => {
        const list = sc.id === state.activeScreen ? visibleObjs() : sc.objects;
        return list.filter((q) => !q.parentId).map(shapeSVG).join("");
      }).join("");
      html += screenCornersSVG(k);
    }
    if (state.preview) html += overlaysSVG();
    if (state.draft) html += draftSVG(k);
    if (cutLine) html += cutSVG(k);
    if (drag && drag.mode === "marquee" && drag.active && drag.end) {
      const x = Math.min(drag.start.x, drag.end.x), y = Math.min(drag.start.y, drag.end.y);
      html += `<rect x="${x}" y="${y}" width="${Math.abs(drag.end.x - drag.start.x)}" height="${Math.abs(drag.end.y - drag.start.y)}" fill="rgba(99,102,241,.12)" stroke="#6366f1" stroke-width="${1 / state.zoom}" stroke-dasharray="${4 / state.zoom} ${3 / state.zoom}" pointer-events="none"/>`;
    }
    if (state.ngon && state.ngon.length) html += dotsSVG(state.ngon, k);
    const sel = getSel();
    if (!state.preview) {
      const ids = (state.selectedIds || []).length > 1 ? state.selectedIds : (sel ? [sel.id] : []);
      ids.forEach(id => { const so = state.objects.find(q => q.id === id); if (so) html += selectionSVG(so, k); });
    }
    world.innerHTML = html;
    if (RayHooks.afterDraw) RayHooks.afterDraw();
    zoomLabel.textContent = Math.round(state.zoom * 100) + "%";
    layoutModels();
  }

  function renderLayers() {
    const row = (o, child=false) => `<li data-layer="${o.id}" class="${(state.selectedIds || []).includes(o.id) || o.id === state.selectedId ? "on" : ""}${child ? " layerChild" : ""}"><span>${child ? "↳ " : ""}${esc(o.type === "group" ? (o.name || `Group ${o.id}`) : labelOf(o))}</span><span class="grip" data-grip>&#8801;</span></li>`;
    const rows = [];
    (RayHooks.layerOrder ? RayHooks.layerOrder() : state.objects).slice().reverse().filter(o => !o.parentId).forEach(o => {
      rows.push(row(o));
      if (o.type === "group") groupChildren(o).slice().reverse().forEach(c => rows.push(row(c,true)));
    });
    layersEl.innerHTML = rows.length ? rows.join("") : `<li class="empty">No layers yet</li>`;
    // Rows can be dragged by long press only when the list does not scroll: otherwise the browser would take the touch for scrolling.
    layersEl.classList.toggle("fits", layersEl.scrollHeight <= layersEl.clientHeight + 2);
  }

  function setBox(o, nb) {
    if (o.type === "poly") {
      const b = bbox(o);
      const sx = b.w ? nb.w / b.w : 1, sy = b.h ? nb.h / b.h : 1;
      o.points = o.points.map((p) => ({ x: nb.x + (p.x - b.x) * sx, y: nb.y + (p.y - b.y) * sy }));
    } else Object.assign(o, nb);
  }

  function duplicateSelected() {
    const ids = (state.selectedIds || []).length ? state.selectedIds.slice() : (state.selectedId != null ? [state.selectedId] : []);
    // A selected screen frame means "duplicate this screen": copy the whole screen, not a frame inside it.
    if (state.objects.some((o) => o.type === "frame" && !o.parentId && ids.includes(o.id))) { dupScreen(); return; }
    const picked = ids.map((id) => state.objects.find((q) => q.id === id)).filter(Boolean);
    const roots = picked.filter((o) => !(o.parentId && ids.includes(o.parentId)));
    if (!roots.length) return;
    pushHistory();
    const news = [];
    roots.forEach((o) => {
      const c = shiftObj(clone(o), 16, 16);
      c.id = nextId++;
      state.objects.push(c); news.push(c.id);
      if (isGroup(o)) {
        state.objects.filter((q) => q.parentId === o.id).forEach((kid) => {
          const k = shiftObj(clone(kid), 16, 16); k.id = nextId++; k.parentId = c.id;
          state.objects.push(k);
        });
      }
    });
    state.selectedIds = news; state.selectedId = news[news.length - 1];
    render();
  }

  function renderProps() {
    const o = getSel();
    if (!o) { propsEl.innerHTML = `<p class="muted">Select an object to edit it.</p>`; return; }
    const b = bbox(o);
    const pct = Math.round((o.opacity ?? 1) * 100);
    const num = (label, box, val) =>
      `<label><span>${label}</span><input data-box="${box}" type="number" step="1" value="${Math.round(val)}"></label>`;
    let html = `<div class="typeRow"><span class="swatch" style="background:${esc(o.fill)}"></span>${esc(labelOf(o))}</div>`;
    if (isGroup(o)) {
      html += `<h4>Scrollable group viewport</h4><p class="muted">Children are clipped to this viewport in Play mode. Drag inside it to scroll.</p>` +
        `<label><span>Viewport width</span><input data-groupbox="viewW" type="number" min="20" value="${Math.round(o.viewW || o.w)}"></label>` +
        `<label><span>Viewport height</span><input data-groupbox="viewH" type="number" min="20" value="${Math.round(o.viewH || o.h)}"></label>` +
        `<label><span>Scroll direction</span><select data-groupbox="direction"><option value="both"${(o.direction||"both")==="both"?" selected":""}>Horizontal + vertical</option><option value="horizontal"${o.direction==="horizontal"?" selected":""}>Horizontal only</option><option value="vertical"${o.direction==="vertical"?" selected":""}>Vertical only</option></select></label>` +
        `<p class="muted">${groupChildren(o).length} child elements. Resize the viewport here; move the group by dragging its boundary.</p>`;
      propsEl.innerHTML = html; return;
    }
    if (o.type !== "image" && o.type !== "model") html += `<h4>Fill</h4><div class="fillRow"><input data-key="fill" type="color" value="${esc(o.fill)}"><span>${esc(o.fill.toUpperCase())}</span></div>`;
    if (GRAD_TYPES.includes(o.type)) {
      const g = o.grad, ty = g ? g.type : "solid";
      html += `<h4>${o.type === "text" ? "Text fill" : "Fill type"}</h4><select data-gr="type">${[["solid", "Solid"], ["linear", "Linear gradient"], ["radial", "Radial gradient"]].map(([v, l]) => `<option value="${v}"${ty === v ? " selected" : ""}>${l}</option>`).join("")}</select>`;
      if (g) {
        const stopControl = (label, key, value, optional = false) => `
          <div class="gradientStop">
            <div class="rowBetween"><strong>${label}</strong>${optional ? `<label class="gradientToggle"><input data-gr="midOn" type="checkbox"${value ? " checked" : ""}> Enabled</label>` : ""}</div>
            ${(!optional || value) ? `<div class="gradientColorRow"><input class="gradientNativeColor" data-gr="${key}" type="color" value="${esc(optional ? (g.mid || "#9b7bff") : value)}"><input class="gradientHex" data-gradhex="${key}" aria-label="${label} HEX" maxlength="7" spellcheck="false" value="${esc(optional ? (g.mid || "#9b7bff") : value)}" placeholder="#RRGGBB"></div>` : `<p class="muted">Optional middle stop is disabled.</p>`}
          </div>`;
        html += `<div class="gradientEditor">
          <div class="gradientPreview" style="background:${bgOf(o)}"></div>
          <div class="gradientStopsHeading"><strong>Color stops</strong><span class="muted">Choose each stop</span></div>
          ${stopControl("Start", "start", o.fill)}
          ${stopControl("Middle", "mid", g.mid, true)}
          ${stopControl("End", "c2", g.c2)}
          <div class="gradientPicker">
            <div class="gradientPickerTitle">Color palette <span class="muted">Pick a color, then fine-tune it</span></div>
            <div class="gradientPaletteRow">
              <div class="hueWheel" role="img" aria-label="Hue color wheel"></div>
              <div class="shadePalette" aria-label="Color shade palette" style="--picker-hue:${(pickerTmp[o.id] && pickerTmp[o.id].hue) ?? 260}deg"></div>
            </div>
            <div class="gradientQuickColors">${PALETTE.map(c => `<button type="button" class="sw" style="background:${c}" data-gradquick="${c}" aria-label="Choose ${c}"></button>`).join("")}</div>
            <p class="muted">Use the color field or HEX code above for precise values.</p>
          </div>
        </div>`;
        if (g.type === "linear") html += `<h4>Direction: ${Math.round(g.angle)}°</h4><input data-gr="angle" type="range" min="0" max="360" value="${g.angle}">`;
      }
      if (o.type === "text") {
        const tm = tmode(o);
        html += `<h4>Text style</h4><select data-ch="tmode">${[["fill", "Fill"], ["outline", "Outline only"], ["both", "Fill + outline"]].map(([v, l]) => `<option value="${v}"${tm === v ? " selected" : ""}>${l}</option>`).join("")}</select>`;
        if (tm !== "outline") html += palRow("fill");
        if (tm !== "fill") html += `<h4>Outline color</h4><input data-key="ocolor" type="color" value="${esc(o.ocolor || "#ff6b57")}">` + palRow("ocolor") +
          `<h4>Outline width</h4><input data-key="ow" type="number" min="0.5" step="0.5" value="${o.ow || 1.5}">`;
      } else if (!g) html += palRow("fill");
    }
    if (o.type === "rect" || o.type === "ellipse" || o.type === "poly" || o.type === "arc") {
      const slp = (label, key, min, max, step, val, unit = "") => `<div class="rowBetween"><h4>${label}</h4><span>${val}${unit}</span></div><input data-pt="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${val}">`;
      const gl = { ...GLASS_DEFAULT, ...(o.glass || {}) };
      html += `<h4>Paint style</h4><select data-pt="paint">${[["fill", "Filled"], ["outline", "Outline only (transparent inside)"], ["glass", "Liquid glass"]].filter(([v]) => o.type !== "arc" || v !== "glass").map(([v, l]) => `<option value="${v}"${(o.paint || "fill") === v ? " selected" : ""}>${l}</option>`).join("")}</select>` +
        (o.paint === "outline" ? slp("Outline width", "ow", 0.5, 40, 0.5, o.ow || 3, "px") : "") +
        (o.paint === "glass" ? slp("Blur", "blur", 0, 60, 1, gl.blur, "px") + slp("Tint", "tintA", 0, 60, 1, gl.tintA, "%") + slp("Color boost", "sat", 100, 250, 5, gl.sat, "%") +
          `<p class="muted">Glass blurs whatever is behind it, so place it over a picture or colorful shapes. The fill color tints the glass.</p>` : "") +
        `<label class="gradientToggle"><input data-pt="hot" type="checkbox"${o.hot ? " checked" : ""}> Invisible button (tap area only)</label>` +
        (o.hot ? `<p class="muted">This area is invisible in Play and in exports. Open Blocks below to choose what tapping it does. Use the corner handles to resize, the top circle to rotate and the corner dot to round the edges.</p>` : "");
    }
    if (o.type !== "text" && o.type !== "frame" && o.type !== "image" && o.type !== "icon" && !o.hot && o.paint !== "outline" && o.paint !== "glass") {
      html += `<div class="rowBetween"><h4>Stroke</h4><input data-stroke="1" type="checkbox"${o.strokeWidth ? " checked" : ""}></div>`;
      if (o.strokeWidth) html += `<div class="fillRow"><input data-key="stroke" type="color" value="${esc(o.stroke)}"><input data-key="strokeWidth" type="number" min="0" step="1" value="${o.strokeWidth}"></div>`;
      if (o.strokeWidth) html += `<h4>Stroke style</h4><select data-key="dash">${["solid", "dashed", "dotted"].map((v) => `<option value="${v}"${(o.dash || "solid") === v ? " selected" : ""}>${v}</option>`).join("")}</select>`;
    }
    if (o.type === "arc") {
      const st = Math.round(arcStart(o)), sw = Math.round(arcSweep(o)), kk = Math.round((o.ratio || 0) * 100);
      html += `<h4>Arc</h4><p class="muted">Drag the green-ringed dots on the canvas, or set them here. 0° is 3 o'clock. Ratio makes a donut ring.</p>` +
        `<div class="rowBetween"><h4>Start</h4><span>${st}°</span></div><input data-arcp="start" type="range" min="0" max="359" step="1" value="${st}">` +
        `<div class="rowBetween"><h4>Sweep</h4><span>${(sw / 360 * 100).toFixed(1)}%</span></div><input data-arcp="sweep" type="range" min="1" max="360" step="1" value="${sw}">` +
        `<div class="rowBetween"><h4>Ratio (hole)</h4><span>${kk}%</span></div><input data-arcp="ratio" type="range" min="0" max="98" step="1" value="${kk}">`;
    }
    if (hasRadius(o)) html += `<div class="rowBetween"><h4>Corner radius</h4><span>${Math.round(o.rx || 0)}px</span></div><input data-key="rx" type="range" min="0" max="100" value="${o.rx || 0}">`;
    if (o.type === "el" && o.kind !== "slider") {
      html += `<h4>Label</h4><input data-key="text" type="text" value="${esc(o.text || "")}">`;
      if (o.kind === "link") html += `<h4>Link address</h4><input data-key="href" type="text" placeholder="https://..." value="${esc(o.href || "")}">`;
      if (o.kind === "select") html += `<h4>Options (one per line)</h4><textarea data-key="optionsText" rows="4">${esc((o.options || ["Option 1", "Option 2", "Option 3"]).join("\n"))}</textarea>`;
      html += `<h4>Font size</h4><input data-key="size" type="number" min="6" step="1" value="${o.size || 16}">`;
      html += `<h4>Text color</h4><input data-key="color" type="color" value="${esc(o.color || "#111111")}">`;
      html += `<h4>Font</h4>${fontSelect(o)}`;
    }
    if (o.type === "text") {
      html += `<h4>Text</h4><textarea data-key="text" rows="2">${esc(o.text)}</textarea>`;
      html += `<h4>Font size</h4><input data-key="size" type="number" min="6" step="1" value="${o.size}">`;
      html += `<h4>Font</h4>${fontSelect(o)}`;
    }
    if (o.type === "image") html += `<h4>Edit mode</h4><div class="btnRow"><button data-action="resizemode"${state.cropMode ? "" : ' class="active"'}>Resize</button><button data-action="cropmode"${state.cropMode ? ' class="active"' : ""}>Crop</button><button data-action="resetcrop">Reset crop</button></div>`;
    if (o.type === "model") {
      const sl = (label, key, min, max, step, val, unit = "") => `<div class="rowBetween"><h4>${label}</h4><span>${Math.round(val * 100) / 100}${unit}</span></div><input data-m3="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${val}">`;
      html += `<h4>3D model</h4><p class="muted">${modelStore.has(o.mid) ? "GLB stored on this device." : "Model data is missing, showing the saved preview only."} Drag in Play mode to rotate.</p>` +
        sl("Rotate (yaw)", "yaw", -180, 180, 1, o.yaw || 0, "°") + sl("Tilt (pitch)", "pitch", -80, 80, 1, o.pitch == null ? 15 : o.pitch, "°") +
        sl("Zoom", "zoom3d", 0.4, 3, 0.05, o.zoom3d || 1, "x") + sl("Light", "light", 0.2, 2, 0.05, o.light == null ? 1 : o.light) +
        sl("Auto-spin in Play", "spin", 0, 180, 5, o.spin || 0, "°/s") +
        `<label class="gradientToggle"><input data-m3="interact" type="checkbox"${o.interact === false ? "" : " checked"}> Drag to rotate in Play</label>` +
        `<label class="gradientToggle"><input data-m3="bgOn" type="checkbox"${o.bg3d ? " checked" : ""}> Background color</label>` +
        (o.bg3d ? `<input data-m3="bg3d" type="color" value="${esc(o.bg3d)}">` : "");
    }
    if (o.type === "icon") {
      html += `<h4>Icon</h4><p class="muted">${esc((o.name || "").replace(/-/g, " "))} (Phosphor)</p>` +
        `<h4>Weight</h4><select data-ic="weight">${ICON_WEIGHTS.map((w) => `<option value="${w}"${(o.weight || "regular") === w ? " selected" : ""}>${w}</option>`).join("")}</select>` +
        `<div class="btnRow"><button data-action="replaceicon">Replace icon</button></div>`;
    }
    html += `<label class="fld">Layer name (Animate matching layers uses it)<input data-key="name" type="text" maxlength="40" value="${esc(o.name || "")}" placeholder="e.g. header"></label>`;
    html += `<h4>Size</h4><div class="pair">${num("W", "w", b.w)}${num("H", "h", b.h)}</div>`;
    html += `<h4>Position</h4><div class="pair">${num("X", "x", b.x)}${num("Y", "y", b.y)}</div>`;
    if (o.type !== "frame") html += `<h4>Rotation (deg)</h4><input data-key="rot" type="number" step="1" min="0" max="360" value="${Math.round(o.rot || 0)}">`;
    if (["rect", "ellipse", "poly", "el", "arc"].includes(o.type)) {
      const fo = o.fillOp == null ? 100 : Math.round(o.fillOp);
      html += `<div class="rowBetween"><h4>Fill opacity (background only)</h4><span>${fo}%</span></div><input data-key="fillOp" type="range" min="0" max="100" value="${fo}">`;
    }
    html += `<div class="rowBetween"><h4>Opacity (whole element)</h4><span>${pct}%</span></div><input data-key="opacity" type="range" min="0" max="100" value="${pct}">`;
    if (o.type === "frame") {
      html += `<p class="muted">Make H taller than the viewport to allow vertical scrolling. Play mode clips all content to the frame boundaries.</p>`;
      propsEl.innerHTML = html; return;
    }
    const sl = (label, attr, key, min, max, val) =>
      `<label>${label}: ${val}<input ${attr}="${key}" type="range" min="${min}" max="${max}" value="${val}"></label>`;
    const det = (id, title, inner) => `<details data-sec="${id}"${openSec[id] ? " open" : ""}><summary>${title}</summary>${inner}</details>`;
    const f = { ...FX_DEFAULT, ...(o.fx || {}) }, sh = { ...SH_DEFAULT, ...(o.shadow || {}) };
    html += det("fx", "Effects",
      sl("Brightness %", "data-fx", "brightness", 0, 200, f.brightness) + sl("Contrast %", "data-fx", "contrast", 0, 200, f.contrast) +
      sl("Saturation %", "data-fx", "saturate", 0, 300, f.saturate) + sl("Hue shift", "data-fx", "hue", 0, 360, f.hue) +
      sl("Blur px", "data-fx", "blur", 0, 20, f.blur) + sl("Grayscale %", "data-fx", "gray", 0, 100, f.gray) +
      sl("Sepia %", "data-fx", "sepia", 0, 100, f.sepia) + sl("Invert %", "data-fx", "invert", 0, 100, f.invert));
    html += det("sh", "Shadow",
      `<label><span><input data-sh="on" type="checkbox"${sh.on ? " checked" : ""}> Enable shadow</span></label>` +
      sl("Direction (deg)", "data-sh", "angle", 0, 360, sh.angle) + sl("Distance", "data-sh", "distance", 0, 80, sh.distance) +
      sl("Softness", "data-sh", "blur", 0, 80, sh.blur) + sl("Opacity %", "data-sh", "opacity", 0, 100, Math.round(sh.opacity * 100)) +
      `<label>Color<input data-sh="color" type="color" value="${esc(sh.color)}"></label>`);
    {
      const mks = state.objects.filter((q) => MASKABLE.includes(q.type) && q.id !== o.id);
      let ex = sl("Edge blend (soft edges)", "data-ex", "edge", 0, 100, edgeOf(o)) +
        sl("Depth (layered shadow)", "data-ex", "depth", 0, 100, clamp(o.depth || 0, 0, 100));
      if (o.type === "image") ex += sl("Macro zoom (close-up)", "data-ex", "macro", 0, 100, macroOf(o));
      ex += `<label>Mask: clip this element to a shape<select data-ex="maskBy"><option value="">No mask</option>${mks.map((q) => `<option value="${q.id}"${String(o.maskBy) === String(q.id) ? " selected" : ""}>${esc(labelOf(q))}</option>`).join("")}</select></label>` +
        `<p class="muted">Edge blend fades the outline softly. Depth adds a layered shadow. Macro zooms into a photo. Mask hides everything outside the chosen rectangle, oval, polygon or arc shape.</p>`;
      html += det("ex", "Edges, depth & mask", ex);
    }
    if (o.type === "chart") {
      html += `<h4>Chart type</h4><select data-ch="ckind">${[["line", "Thin line"], ["bar", "Bars"]].map(([v, l]) => `<option value="${v}"${(o.ckind || "line") === v ? " selected" : ""}>${l}</option>`).join("")}</select>`;
      html += `<h4>Values (comma separated)</h4><input data-ch="values" type="text" value="${esc((o.values || []).join(", "))}">`;
      html += `<label><span><input data-ch="dots" type="checkbox"${o.dots ? " checked" : ""}> Show dots</span></label>`;
      html += `<h4>Line width</h4><input data-key="ow" type="number" min="0.5" step="0.5" value="${o.ow || 2.5}">`;
      html += palRow("fill");
    }
    const gl = { on: false, color: "#ff6b57", size: 14, opacity: 0.8, ...(o.glow || {}) };
    const f2 = { wave: 0, grain: 0, rgb: 0, ...(o.fx2 || {}) };
    html += det("bl", "Blend mode & glow",
      `<label>Blend mode<select data-key="blend">${BLENDS.map((v) => `<option value="${v}"${(o.blend || "normal") === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>` +
      `<label><span><input data-gl="on" type="checkbox"${gl.on ? " checked" : ""}> Outer glow</span></label>` +
      sl("Glow size", "data-gl", "size", 0, 60, gl.size) + sl("Glow opacity %", "data-gl", "opacity", 0, 100, Math.round(gl.opacity * 100)) +
      `<label>Glow color<input data-gl="color" type="color" value="${esc(gl.color)}"></label>`);
    html += det("ds", "Distort & texture",
      sl("Wave distortion", "data-f2", "wave", 0, 60, f2.wave) + sl("RGB split", "data-f2", "rgb", 0, 20, f2.rgb) + sl("Film grain %", "data-f2", "grain", 0, 100, f2.grain));
    const a = o.anim || { preset: "none", duration: 0.6, delay: 0, easing: "ease-out", loop: false };
    const opts = (list, cur) => list.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${v}</option>`).join("");
    html += `<h3>Animation</h3><label>Preset<select data-anim="preset">${opts(PRESETS, a.preset)}</select></label>`;
    if (a.preset !== "none") {
      html += `<label>Duration (s)<input data-anim="duration" type="number" min="0.1" step="0.1" value="${a.duration}"></label>`;
      html += `<label>Delay (s)<input data-anim="delay" type="number" min="0" step="0.1" value="${a.delay}"></label>`;
      html += `<label>Easing<select data-anim="easing">${opts(EASINGS, a.easing)}</select></label>`;
      html += `<label><span><input data-anim="loop" type="checkbox"${a.loop ? " checked" : ""}> Loop forever</span></label>`;
      if (a.preset === "custom") {
        const rows = [["p", "Time %"], ["dx", "Move X"], ["dy", "Move Y"], ["s", "Scale"], ["r", "Rotate"], ["o", "Opacity"]];
        html += `<h4>Keyframes</h4>` + (a.kf || []).map((k, i) => `<div class="kf">${rows.map(([f, n]) =>
          `<label>${n}<input data-kf="${i}" data-f="${f}" type="number" step="${f === "s" || f === "o" ? 0.1 : 1}" value="${k[f]}"></label>`).join("")}<button class="danger" data-action="kfdel" data-i="${i}">Remove</button></div>`).join("") +
          `<button data-action="kfadd">Add keyframe</button>`;
      }
    }
    {
      const mo = o.motion;
      if (!hasMotion(o)) {
        html += det("mo", "Animation timeline", `<p class="muted">Make this element move, scale, rotate or fade. You set poses (keyframes) at times and the app fills in between.</p>` +
          `<div class="btnRow"><button data-action="tlcreate">+ Create animation</button></div>`);
      } else {
        if (tl.id !== o.id) { tl.id = o.id; tl.t = 0; tl.sel = 0; }
        tlNormalize(mo);
        tl.sel = clamp(tl.sel, 0, mo.frames.length - 1); tl.t = clamp(tl.t, 0, mo.dur);
        const fps = mo.fps || 12, pct = (t) => (t / mo.dur) * 100, f = mo.frames[tl.sel];
        const step = mo.dur > 30 ? 10 : mo.dur > 12 ? 5 : mo.dur > 6 ? 2 : 1;
        const ticks = Array.from({ length: Math.floor(mo.dur / step) + 1 }, (_, i) => `<i style="left:${pct(i * step)}%"><b>${i * step}s</b></i>`).join("");
        const dia = mo.frames.map((k, i) => `<button class="tlKf${i === tl.sel ? " on" : ""}" data-tlk="${i}" style="left:${pct(k.t)}%" aria-label="Keyframe at ${k.t} seconds"></button>`).join("");
        const pinned = tl.sel === 0 || tl.sel === mo.frames.length - 1;
        const fld = (k, label, min, max, st) => `<label class="tlField"><span>${label}</span><input data-tl="${k}" type="range" min="${min}" max="${max}" step="${st}" value="${f[k]}"><input data-tl="${k}" type="number" step="${st}" value="${f[k]}"></label>`;
        html += det("mo", "Animation timeline",
          `<div class="tlWrap"><div class="tlTrack"><div class="tlTicks">${ticks}</div>${dia}<div class="tlHead" style="left:${pct(tl.t)}%"></div></div></div>` +
          `<p class="muted tlRead">${tl.t.toFixed(2)} s &middot; frame ${Math.round(tl.t * fps)} of ${Math.round(mo.dur * fps)} (${fps} fps steps)</p>` +
          `<div class="btnRow"><button data-action="tlprev">&#9664; Frame</button><button data-action="tlnext">Frame &#9654;</button><button data-action="tlplay">&#9654; Preview</button></div>` +
          `<div class="btnRow"><button data-action="tladd">+ Keyframe at playhead</button><button data-action="tldel"${pinned ? " disabled" : ""}>Delete keyframe</button></div>` +
          `<h4>Pose at keyframe ${tl.sel + 1} of ${mo.frames.length}${pinned ? (tl.sel === 0 ? " (start)" : " (end)") : ""}</h4>` +
          `<label class="tlField"><span>Time (s)</span><input data-tl="t" type="number" min="0" max="${mo.dur}" step="${(1 / fps).toFixed(3)}" value="${f.t}"${pinned ? " disabled" : ""}></label>` +
          fld("dx", "Move X", -400, 400, 1) + fld("dy", "Move Y", -400, 400, 1) + fld("rot", "Rotate", -360, 360, 1) + fld("scale", "Scale %", 0, 300, 1) + fld("op", "Opacity %", 0, 100, 1) +
          `<h4>Playback</h4><label>Length (s)<input data-mo="dur" type="number" min="0.2" step="0.1" value="${mo.dur}"></label>` +
          `<label>Easing<select data-mo="ease">${opts(EASINGS, mo.ease)}</select></label>` +
          `<label>Frame steps<select data-mo="fps">${[8, 12, 24, 30].map((v) => `<option value="${v}"${fps === v ? " selected" : ""}>${v} per second</option>`).join("")}</select></label>` +
          `<label>Starts<select data-mo="start"><option value="load"${mo.start !== "block" ? " selected" : ""}>when the screen opens</option><option value="block"${mo.start === "block" ? " selected" : ""}>when a block plays it</option></select></label>` +
          `<label>Delay before starting (s)<input data-mo="delay" type="number" min="0" step="0.1" value="${mo.delay || 0}"></label>` +
          `<label><span><input data-mo="loop" type="checkbox"${mo.loop ? " checked" : ""}> Loop forever</span></label>` +
          `<div class="btnRow"><button data-action="clearmotion">Delete animation</button></div>` +
          `<p class="muted">Tap the bar to move the playhead, tap a diamond to edit that pose, drag a middle diamond to retime it. Frame steps only set how finely you scrub; playback is smooth.</p>`);
      }
    }
    {
      const trs = o.triggers || [];
      const others = state.objects.filter((q) => q.type !== "frame" && q.id !== o.id);
      let bl = `<label><span><input data-blk="hidden" type="checkbox"${o.startHidden ? " checked" : ""}> Hidden until a block shows it</span></label>`;
      bl += trs.map((t, i) => {
        const isGo = t.act === "goto";
        const animTargets = state.objects.filter(hasMotion);
        const isScreenAct = t.act === "goto" || t.act === "overlay";
        const targetSel = t.act === "back" || t.act === "close" ? `<span class="muted">No target needed.</span>` : t.act === "wait"
          ? `<label>Seconds <input data-bi="${i}" data-bk="secs" type="number" min="0" step="0.1" value="${t.secs == null ? 1 : t.secs}"></label>`
          : t.act === "play"
          ? `<select data-bi="${i}" data-bk="target">${animTargets.map((q) => `<option value="${q.id}"${String(t.target) === String(q.id) ? " selected" : ""}>${esc(labelOf(q))}</option>`).join("") || `<option value="">(create an animation first)</option>`}</select>` +
            `<label><span><input data-bi="${i}" data-bk="await" type="checkbox"${t.await ? " checked" : ""}> Wait until it finishes</span></label>`
          : isScreenAct
          ? `<select data-bi="${i}" data-bk="target">${state.screens.map((sc) => `<option value="${esc(sc.id)}"${String(t.target) === sc.id ? " selected" : ""}>${esc(sc.name)}</option>`).join("")}</select>`
          : `<select data-bi="${i}" data-bk="target">${others.map((q) => `<option value="${q.id}"${String(t.target) === String(q.id) ? " selected" : ""}>${esc(labelOf(q))}</option>`).join("") || `<option value="">(no other elements)</option>`}</select>`;
        const trSel = isGo ? `<button type="button" data-flowopen="${i}">Transition: ${esc(flowLabel(t))}</button>` : "";
        return `<div class="blk">` +
          `<div class="blkRow">When <select data-bi="${i}" data-bk="on"><option value="click"${(t.on || "click") === "click" ? " selected" : ""}>tapped</option><option value="hover"${t.on === "hover" ? " selected" : ""}>hovered</option><option value="load"${t.on === "load" ? " selected" : ""}>the screen opens</option>${SWIPES.map(([v, l]) => `<option value="${v}"${t.on === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>` +
          `<div class="blkRow">Do <select data-bi="${i}" data-bk="act">${ACTS.map(([v, l]) => `<option value="${v}"${t.act === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>` +
          `<div class="blkRow">${targetSel}${trSel}</div>` +
          `<button data-delblk="${i}">Remove block</button></div>`;
      }).join("");
      bl += `<div class="btnRow"><button data-action="addblk">+ Add block</button></div>`;
      bl += `<p class="muted">Blocks run in Play mode and in the exported page. "Tapped" also fires on a phone tap.</p>`;
      html += det("bk", "Blocks (when this, do that)", bl);
    }
    propsEl.innerHTML = html;
    applyLivePose(o);
  }

  function renderChrome() {
    renderScreens();
    const pb = document.getElementById("protoBtn");
    if (pb) { const inProto = !!state.proto && !state.preview; pb.textContent = inProto ? "Done" : "Prototype"; pb.classList.toggle("active", inProto); }
    document.getElementById("home").classList.toggle("hidden", state.view !== "home");
    document.getElementById("editor").classList.toggle("hidden", state.view !== "editor");
    document.getElementById("docName").textContent = currentName;
    document.getElementById("sheet").className = "sheet " + state.sheet;
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === state.sheet));
    propsEl.classList.toggle("hidden", state.sheet !== "design");
    layersEl.classList.toggle("hidden", state.sheet !== "layers");
    document.getElementById("shapeMenu").classList.toggle("hidden", !state.menuOpen);
    document.getElementById("elMenu").classList.toggle("hidden", !state.elMenu);
    document.getElementById("elBtn").classList.toggle("active", state.elMenu);
    [["shapeMenu", "shapeBtn", state.menuOpen], ["elMenu", "elBtn", state.elMenu]].forEach(([mid, bid, open]) => {
      if (!open) return;
      const m = document.getElementById(mid), b = document.getElementById(bid);
      const left = Math.max(8, Math.min(b.getBoundingClientRect().left, window.innerWidth - m.offsetWidth - 8));
      m.style.left = left + "px";
    });
    document.getElementById("shapeBtn").classList.toggle("active", ["rect", "ellipse", "arc", "poly", "ngon"].includes(state.tool));
    const fb = document.querySelector('[data-action="finish"]');
    fb.disabled = !state.draft;
    fb.classList.toggle("hidden", !state.draft);
    const ms = document.querySelector('[data-action="multiselect"]');
    if (ms) ms.classList.toggle("active", !!state.multiSelect);
  }

  let lastSel = null;
  function render() {
    if (state.selectedId !== lastSel) {
      lastSel = state.selectedId;
      if (lastSel != null && state.sheet === "closed") state.sheet = "design";
      else if (lastSel == null && state.sheet === "design") state.sheet = "closed";
    }
    drawWorld();
    renderLayers();
    renderProps();
    hint.textContent = hintTimer ? hint.textContent
      : (state.preview ? ("Preview: try the elements" + (scrollMax() > 0 ? ", drag to scroll" : "") + ". Tap Stop to edit.") : state.proto ? "Prototype: drag a dot onto a screen to connect it. Dots on an element link that element; the dot on a screen links the whole screen. Tap an arrow to change its transition." : TOOL_HINTS[state.tool]);
    const playBtn = document.getElementById("playBtn");
    playBtn.innerHTML = state.preview
      ? '<svg viewBox="0 0 24 24"><path d="M7 6h10v12H7z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>';
    playBtn.setAttribute("aria-label", state.preview ? "Stop preview" : "Preview");
    playBtn.classList.toggle("active", state.preview);
    document.querySelectorAll("[data-tool]").forEach((b) =>
      b.classList.toggle("active", b.dataset.tool === state.tool));
    document.querySelector('[data-action="undo"]').disabled = !history.past.length;
    document.querySelector('[data-action="redo"]').disabled = !history.future.length;
    renderChrome();
    checkPosters();
    scheduleSave();
  }

  function flash(msg) {
    hint.textContent = msg;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { hintTimer = null; hint.textContent = state.proto ? "Prototype: drag a dot onto a screen to connect it." : TOOL_HINTS[state.tool]; }, 2000);
  }

  // ---------- tools and actions ----------
  function setTool(t) {
    state.proto = false; state.linkFrom = null;
    if (state.draft && t !== "poly") state.draft = null;
    if (t !== "ngon") state.ngon = null;
    state.tool = t;
    state.menuOpen = false;
    state.elMenu = false;
    render();
  }

  function groupSelected() {
    const ids = [...new Set((state.selectedIds || []).filter(id => state.objects.some(o => o.id === id && !o.parentId && o.type !== "frame" && o.type !== "group")))];
    if (ids.length < 2) { flash("Select at least two objects (Shift-click) to group."); return; }
    const items = ids.map(id => state.objects.find(o => o.id === id));
    const boxes = items.map(bbox);
    const x = Math.min(...boxes.map(b=>b.x)), y = Math.min(...boxes.map(b=>b.y));
    const right = Math.max(...boxes.map(b=>b.x+b.w)), bottom = Math.max(...boxes.map(b=>b.y+b.h));
    pushHistory();
    const g = { id: nextId++, type:"group", name:"Scroll group", x, y, w:right-x, h:bottom-y, viewW:right-x, viewH:bottom-y, scrollX:0, scrollY:0, direction:"both" };
    const at = Math.min(...items.map(o=>state.objects.indexOf(o)));
    items.forEach(o=>o.parentId=g.id);
    state.objects.splice(at,0,g);
    state.selectedId = g.id; state.selectedIds = [g.id]; state.multiSelect = false;
    render(); flash("Group created. Set its viewport in Properties.");
  }
  function ungroupSelected() {
    const g = getSel();
    if (!isGroup(g)) { flash("Select a group first."); return; }
    pushHistory();
    groupChildren(g).forEach(o=>{ o.parentId = null; });
    state.objects = state.objects.filter(o=>o.id !== g.id);
    state.selectedId = null; state.selectedIds = [];
    render(); flash("Group removed; its elements remain.");
  }

  function deleteSelected() {
    const ids = (state.selectedIds || []).length > 1 ? state.selectedIds.slice() : (state.selectedId != null ? [state.selectedId] : []);
    if (!ids.length) return;
    pushHistory();
    const del = new Set();
    ids.forEach((id) => {
      const t = state.objects.find((o) => o.id === id);
      if (!t) return;
      del.add(id);
      if (isGroup(t)) state.objects.forEach((o) => { if (o.parentId === id) del.add(o.id); });
    });
    state.objects = state.objects.filter((o) => !del.has(o.id));
    state.objects.forEach((o) => { if (o.maskBy != null && del.has(Number(o.maskBy))) delete o.maskBy; });
    state.selectedId = null; state.selectedIds = [];
    render();
  }

  function moveLayer(delta) {
    const o = getSel();
    if (!o) return;
    if (RayHooks.layerMove && RayHooks.layerMove(o, delta)) return;
    const sib = state.objects.map((q, idx) => idx).filter((idx) => (state.objects[idx].parentId || null) === (o.parentId || null));
    const i = state.objects.indexOf(o);
    const pos = sib.indexOf(i), tpos = clamp(pos + delta, 0, sib.length - 1);
    if (pos === tpos) return;
    pushHistory();
    const target = state.objects[sib[tpos]];
    state.objects.splice(i, 1);
    state.objects.splice(state.objects.indexOf(target) + (delta > 0 ? 1 : 0), 0, o);
    render();
  }

  function finishPoly() {
    if (!state.draft) return;
    const pts = [];
    for (const p of state.draft) {
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.5) pts.push(p);
    }
    state.draft = null;
    if (pts.length < 3) {
      flash("A polygon needs at least 3 corners.");
      render();
      return;
    }
    pushHistory();
    const o = makeObject("poly", 0, 0);
    o.points = pts;
    state.objects.push(o);
    state.selectedId = o.id;
    state.tool = "select";
    render();
  }

  function makeNgon() {
    const pts = state.ngon;
    if (!pts || pts.length < 2) return;
    const n = clamp(Math.round(Number(document.getElementById("ngonSides").value) || 3), 3, 24);
    const c = pts[0], q = pts[1];
    const r = Math.max(4, Math.hypot(q.x - c.x, q.y - c.y));
    const a0 = Math.atan2(q.y - c.y, q.x - c.x);
    pushHistory();
    const o = makeObject("poly", 0, 0);
    o.points = Array.from({ length: n }, (_, i) => ({
      x: c.x + r * Math.cos(a0 + 2 * Math.PI * i / n),
      y: c.y + r * Math.sin(a0 + 2 * Math.PI * i / n)
    }));
    state.objects.push(o);
    state.selectedId = o.id; state.ngon = null; state.tool = "select";
    document.getElementById("ngonModal").classList.add("hidden");
    render();
  }

  function cancelNgon() {
    state.ngon = null;
    document.getElementById("ngonModal").classList.add("hidden");
    render();
  }

  function fitView() {
    const everything = state.screens.flatMap((s) => s.objects);
    if (!everything.length) {
      state.zoom = 1; state.panX = 60; state.panY = 40;
      render();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const o of everything) {
      const b = rbox(o);
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
    }
    const r = svg.getBoundingClientRect();
    const pad = 40;
    const cw = maxX - minX || 1, ch = maxY - minY || 1;
    const z = clamp(Math.min((r.width - 2 * pad) / cw, (r.height - 2 * pad) / ch), 0.1, 4);
    state.zoom = z;
    state.panX = (r.width - cw * z) / 2 - minX * z;
    state.panY = (r.height - ch * z) / 2 - minY * z;
    render();
  }

  // ---------- projects (IndexedDB), autosave, home screen ----------
  let currentId = null, currentName = "Untitled", lastSaved = "[]", saveTimer = null, pendingName = "", pendingMode = "project";
  const homeList = document.getElementById("homeList");
  const saveStatus = document.getElementById("saveStatus");
  const setSave = (t) => { saveStatus.innerHTML = '<span class="statusDot"></span> ' + esc(t); };

  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + (m === 1 ? " min ago" : " mins ago");
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
    const d = Math.round(h / 24);
    return d + (d === 1 ? " day ago" : " days ago");
  }

  // Real thumbnail: the project's own shapes drawn into a tiny SVG.
  // Thumbnails are stored with each project so the home list never loads full projects.
  const liteObjs = (objs) => objs.map((o) => {
    let c = null;
    for (const k in o) { const v = o[k]; if (typeof v === "string" && v.length > 30000 && v.startsWith("data:")) { c = c || { ...o }; c[k] = ""; } }
    return c || o;
  });
  function thumbOf(data) { try { return thumbSVG(liteObjs(projObjs(data))); } catch (_) { return ""; } }
  const putProject = (p, opt) => UIStore.put({ ...p, thumb: thumbOf(p.data) }, opt);
  async function rebuildMeta() {
    const keys = await UIStore.keys(), mk = new Set(await UIStore.metaKeys());
    const thin = (await UIStore.list()).filter((m) => m.thumb == null).map((m) => m.id);
    for (const id of new Set(keys.filter((k) => !mk.has(k)).concat(thin))) {
      const rec = await UIStore.get(id);
      if (rec) await putProject(rec, { keepUpdated: true });
    }
  }
  function thumbSVG(objs) {
    if (!objs.length) return "";
    const fr = objs.find((o) => o.type === "frame");
    let x, y, w, h;
    if (fr) {
      const top = fr.device === "pc" ? 44 : 12;
      x = fr.x - 12; y = fr.y - top; w = fr.w + 24; h = fr.h + top + 12;
    } else {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (const o of objs) {
        const b = rbox(o);
        x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y);
        x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h);
      }
      x = x1 - 10; y = y1 - 10; w = (x2 - x1) + 20; h = (y2 - y1) + 20;
    }
    fxScope = objs;
    const markup = objs.map(shapeSVG).join("");
    fxScope = null;
    return `<svg viewBox="${x} ${y} ${Math.max(1, w)} ${Math.max(1, h)}" preserveAspectRatio="xMidYMid meet">${markup}</svg>`;
  }

  // ---------- profile (name + picture, stored on this device) ----------
  const PROFILE_KEY = "uiforge-profile";
  let profile = { name: "", pic: "" };
  try { profile = { ...profile, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") }; } catch (e) { /* ignore */ }
  let pendingPic = null;

  function renderProfile() {
    const av = document.getElementById("avatar");
    const okPic = typeof profile.pic === "string" && profile.pic.startsWith("data:image/");
    av.innerHTML = okPic ? `<img src="${profile.pic}" alt="">` : esc((profile.name || "?").trim().charAt(0).toUpperCase() || "?");
    const wh = document.querySelector(".welcomeBlock h1");
    if (wh) wh.textContent = profile.name ? `Welcome, ${profile.name}` : "Your workspace";
  }

  document.getElementById("profilePic").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = 128;
        const sz = Math.min(img.width, img.height);
        c.getContext("2d").drawImage(img, (img.width - sz) / 2, (img.height - sz) / 2, sz, sz, 0, 0, 128, 128);
        pendingPic = c.toDataURL("image/jpeg", 0.8);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(f);
  });

  function openProfile() {
    pendingPic = null;
    document.getElementById("profileName").value = profile.name || "";
    document.getElementById("profilePic").value = "";
    document.getElementById("profileModal").classList.remove("hidden");
  }

  function saveProfile() {
    profile.name = document.getElementById("profileName").value.trim().slice(0, 30);
    if (pendingPic) profile.pic = pendingPic;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (e) { /* storage full */ }
    document.getElementById("profileModal").classList.add("hidden");
    renderProfile();
  }

  async function renderHome() {
    renderProfile();
    const list = await UIStore.list();
    const startHint = document.getElementById("startHint");
    const newBtn = document.querySelector(".newProjectButton");
    if (startHint) startHint.classList.toggle("hidden", list.length > 0);
    if (newBtn) newBtn.classList.toggle("pulse", list.length === 0);
    homeList.innerHTML = list.length
      ? list.map((p) => {
          return `<li data-open="${esc(p.id)}"><div class="thumb">${prefixIds(p.thumb || "", "t" + list.indexOf(p) + "_")}</div>` +
            `<div class="rowText"><b>${esc(p.name)}</b><small>${ago(p.updated)}</small></div>` +
            `<button class="ghost" data-del="${esc(p.id)}" aria-label="Delete">Delete</button></li>`;
        }).join("")
      : `<li class="empty">No projects yet. Tap New Project +</li>`;
  }

  function setView(v) {
    if (v === "home" && state.view === "editor") { flushSave(); purgeOrphanModels(); }
    state.view = v;
    state.menuOpen = false;
    render();
    if (v === "home") renderHome();
  }

  function scheduleSave() {
    if (!currentId) return;
    setSave("Unsaved changes");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => doSave(false), 800);
  }

  function projObjs(d) {
    if (!d) return [];
    if (Array.isArray(d.screens)) {
      const sc = d.screens.find((x) => x.id === d.active) || d.screens[0];
      return sc && Array.isArray(sc.objects) ? sc.objects : [];
    }
    return Array.isArray(d.objects) ? d.objects : [];
  }

  function syncActive() {
    const sc = state.screens.find((x) => x.id === state.activeScreen);
    if (sc) sc.objects = state.objects;
  }

  async function doSave(manual) {
    if (!currentId || drag) return; // never save mid-gesture
    syncActive();
    const snap = JSON.stringify(state.screens);
    if (!manual && snap === lastSaved) { setSave("Saved"); return; }
    try {
      await putProject({ id: currentId, name: currentName, data: {
        schemaVersion: 2, screens: state.screens, active: state.activeScreen, zoom: state.zoom, panX: state.panX, panY: state.panY } });
      lastSaved = snap;
      setSave("Saved");
    } catch (err) { setSave("Save failed"); }
  }

  async function openProject(id) {
    const p = await UIStore.get(id);
    if (!p || !p.data) { flash("Project could not be opened."); return false; }
    const d = p.data;
    if ((d.schemaVersion || 1) > 2) flash("This project was made by a newer Ray UI; some parts may not work.");
    const screens = Array.isArray(d.screens) && d.screens.length
      ? d.screens
      : [{ id: "s1", name: "Screen 1", objects: Array.isArray(d.objects) ? d.objects : null }];
    if (screens.some((sc) => !sc || !Array.isArray(sc.objects))) { flash("Project could not be opened."); return false; }
    await loadProjectModels(id, screens);
    currentId = id; currentName = p.name;
    state.screens = screens;
    state.activeScreen = screens.some((sc) => sc.id === d.active) ? d.active : screens[0].id;
    state.objects = screens.find((sc) => sc.id === state.activeScreen).objects;
    state.zoom = d.zoom || 1; state.panX = d.panX || 0; state.panY = d.panY || 0;
    state.selectedId = null; state.draft = null; state.sheet = "closed"; state.preview = false;
    history.past = []; history.future = [];
    nextId = screens.reduce((m, sc) => sc.objects.reduce((mm, o) => Math.max(mm, o.id || 0), m), 0) + 1;
    lastSaved = JSON.stringify(state.screens);
    setSave("Saved");
    render();
    return true;
  }

  const newProjectId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  async function createProject(name, data) {
    if (!window.UIStore || typeof UIStore.put !== "function") {
      throw new Error("Project storage did not load. Check that storage.js is beside index.html.");
    }
    const id = newProjectId();
    await putProject({ id, name, data: data || { objects: [], zoom: 1, panX: 60, panY: 40 } });
    const opened = await openProject(id);
    if (!opened) {
      try { await UIStore.remove(id); } catch (_) {}
      throw new Error("The project was saved but could not be opened.");
    }
    return true;
  }

  let nameDialogMode = "project";

  function openNameDialog(mode = "project") {
    nameDialogMode = mode;
    const modal = document.getElementById("nameModal");
    const title = document.getElementById("nameModalTitle");
    const input = document.getElementById("designNameInput");
    const error = document.getElementById("nameModalError");
    const submit = document.getElementById("nameModalSubmit");
    title.textContent = mode === "rename" ? "Rename design" : "Create new design";
    input.value = mode === "rename" ? currentName : "Untitled design";
    submit.textContent = mode === "rename" ? "Save name" : "Continue";
    error.textContent = "";
    modal.classList.remove("hidden");
    requestAnimationFrame(() => { input.focus(); input.select(); });
  }

  function closeNameDialog() {
    document.getElementById("nameModal").classList.add("hidden");
  }

  async function submitNameDialog() {
    const input = document.getElementById("designNameInput");
    const error = document.getElementById("nameModalError");
    const name = input.value.trim();
    if (!name) {
      error.textContent = "Please enter a design name.";
      input.focus();
      return;
    }
    if (nameDialogMode === "rename") {
      currentName = name;
      closeNameDialog();
      await doSave(true);
      render();
      return;
    }
    pendingName = name;
    pendingMode = "project";
    closeNameDialog();
    await doSave(true);
    document.getElementById("templateModal").classList.remove("hidden");
  }

  async function newProject() {
    openNameDialog("project");
  }

  const TEMPLATES = {
    mobile: { name: "Mobile", w: 390, h: 844, radius: 40, y: 60 },
    tablet: { name: "Tablet", w: 820, h: 1180, radius: 28, y: 60 },
    pc: { name: "PC", w: 1440, h: 900, radius: 0, y: 90 }
  };

  function templateData(kind) {
    const t = TEMPLATES[kind];
    const objects = t ? [{ id: 1, type: "frame", device: kind, name: t.name, x: 0, y: t.y, w: t.w, h: t.h,
      radius: t.radius, viewH: t.h, fill: "#ffffff" }] : [];
    return { screens: [{ id: "s" + Date.now().toString(36), name: "Screen 1", objects }], active: null, zoom: 1, panX: 60, panY: 40 };
  }

  async function goHome() { await doSave(true); state.preview = false; setView("home"); }

  async function renameProject() {
    openNameDialog("rename");
  }

  async function deleteProjectById(id) {
    const p = await UIStore.get(id);
    if (!p || !(await uiDialog({ title: "Delete project", message: 'Delete "' + p.name + '"? This cannot be undone.', confirmText: "Delete", danger: true }))) return;
    await UIStore.remove(id);
    if (id === currentId) { currentId = null; state.objects = []; state.selectedId = null; }
    renderHome();
  }

  document.addEventListener("click", async (e) => {
    const scb = e.target.closest("[data-screen]");
    if (scb) { switchScreen(scb.dataset.screen); return; }
    const elb = e.target.closest("[data-el]");
    if (elb) { addElement(elb.dataset.el); return; }
    const tpl = e.target.closest("[data-template]");
    if (tpl && tpl.dataset.template === "import") {
      document.getElementById("templateModal").classList.add("hidden");
      openImportDialog();
      return;
    }
    if (tpl) {
      const modal = document.getElementById("templateModal");
      const errorEl = document.getElementById("templateError");
      const templateButtons = [...modal.querySelectorAll("[data-template]")];
      if (errorEl) errorEl.textContent = "";
      templateButtons.forEach((b) => { b.disabled = true; });
      if (pendingMode === "screen") {
        modal.classList.add("hidden");
        try { addScreen(tpl.dataset.template); }
        catch (err) { console.error("Could not add screen:", err); if (errorEl) errorEl.textContent = "Could not add this screen. Please try again."; modal.classList.remove("hidden"); }
        finally { templateButtons.forEach((b) => { b.disabled = false; }); }
        return;
      }
      try {
        const created = await createProject(pendingName, templateData(tpl.dataset.template));
        if (!created) throw new Error("Project creation did not complete.");
        modal.classList.add("hidden");
        setView("editor");
        requestAnimationFrame(() => {
          try { fitView(); }
          catch (err) { console.error("Canvas fit failed:", err); flash("Project opened. Tap Fit to position the canvas."); }
        });
      } catch (err) {
        console.error("Could not create project:", err);
        if (errorEl) errorEl.textContent = "Couldn't open the editor: " + (err && err.message ? err.message : "Unknown error") + ". Check storage.js and try again.";
        modal.classList.remove("hidden");
      } finally {
        templateButtons.forEach((b) => { b.disabled = false; });
      }
      return;
    }
    const del = e.target.closest("[data-del]");
    if (del) { await deleteProjectById(del.dataset.del); return; }
    const open = e.target.closest("[data-open]");
    if (open) {
      if (await openProject(open.dataset.open)) { setView("editor"); fitView(); }
      return;
    }
    const tab = e.target.closest("[data-tab]");
    if (tab) { state.sheet = tab.dataset.tab; render(); }
  });

  // ---------- screens ----------
  function switchScreen(sid) {
    state.linkFrom = null;
    if (sid === state.activeScreen) return;
    if (state.preview) togglePreview();
    syncActive();
    const sc = state.screens.find((x) => x.id === sid);
    if (!sc) return;
    state.activeScreen = sid;
    state.objects = sc.objects;
    state.selectedId = null; state.draft = null;
    history.past = []; history.future = [];
    render();
    fitView();
  }


  // ---------- import existing HTML / CSS as editable screens ----------
  // The code is loaded in a sandboxed frame with scripts off, then each element is measured
  // and turned into a box, text or image. Positions match the browser's own layout.
  function sanitizeImportDoc(src) {
    const doc = new DOMParser().parseFromString(src, "text/html");
    doc.querySelectorAll("script,iframe,object,embed,link,meta,base,form,noscript,template").forEach((n) => n.remove());
    doc.querySelectorAll("*").forEach((el) => {
      [...el.attributes].forEach((a) => {
        const n = a.name.toLowerCase();
        if (n.startsWith("on") || ((n === "href" || n === "src" || n === "xlink:href") && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
      });
    });
    return doc;
  }
  const cssClean = (t) => String(t || "").replace(/@import[^;]+;/gi, "").replace(/url\(\s*["']?\s*javascript:[^)]*\)/gi, "none");
  const IMPORT_TIMEOUT_MS = 8000;
  function loadImportFrame(doc, css, W, H) {
    return new Promise((resolve, reject) => {
      const styles = [...doc.querySelectorAll("style")].map((x) => x.textContent).join("\n") + "\n" + cssClean(css);
      const f = document.createElement("iframe");
      f.setAttribute("sandbox", "allow-same-origin");
      f.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;border:0;`;
      f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${W}px}body{position:relative;overflow:hidden}${styles}</style></head><body>${doc.body ? doc.body.innerHTML : ""}</body></html>`;
      const timer = setTimeout(() => { f.remove(); reject(new Error("The HTML took too long to load.")); }, IMPORT_TIMEOUT_MS);
      f.onload = async () => {
        try {
          const idoc = f.contentDocument;
          await Promise.all([...idoc.images].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
          if (idoc.fonts && idoc.fonts.ready) await idoc.fonts.ready;
          clearTimeout(timer);
          resolve(f);
        } catch (err) { clearTimeout(timer); f.remove(); reject(err); }
      };
      document.body.appendChild(f);
    });
  }
  const toHexOrRgb = (c) => String(c || "").trim();
  function importedObjects(idoc, frame) {
    const out = [];
    const base = idoc.body.getBoundingClientRect();
    const win = idoc.defaultView;
    const px = (v) => parseFloat(v) || 0;
    const pos = (r) => ({ x: r.left - base.left + frame.x, y: r.top - base.top + frame.y, w: r.width, h: r.height });
    const SKIP = ["script", "style", "link", "meta", "title", "noscript", "template", "head"];
    const walk = (el) => {
      for (const node of el.childNodes) {
        if (node.nodeType !== 1) continue;
        const tag = node.tagName.toLowerCase();
        if (SKIP.includes(tag)) continue;
        const cs = win.getComputedStyle(node);
        if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) { walk(node); continue; }
        const p = pos(r);
        if (tag === "img") {
          if (node.naturalWidth && node.getAttribute("src")) out.push({ type: "image", ...p, src: node.currentSrc || node.src, iw: node.naturalWidth, ih: node.naturalHeight, rx: px(cs.borderTopLeftRadius) });
          continue;
        }
        if (tag === "svg") {
          const markup = new XMLSerializer().serializeToString(node).replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
          out.push({ type: "image", ...p, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup), iw: Math.round(p.w), ih: Math.round(p.h), rx: 0 });
          continue;
        }
        const bg = toHexOrRgb(cs.backgroundColor);
        const transparent = !bg || bg === "transparent" || /rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(bg);
        const gradColor = /gradient/.test(cs.backgroundImage) ? ((cs.backgroundImage.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/i) || [])[0] || null) : null;
        const bw = px(cs.borderTopWidth), hasBorder = bw > 0 && cs.borderTopStyle !== "none";
        if (!transparent || gradColor || hasBorder) {
          const rad = px(cs.borderTopLeftRadius);
          const round = rad >= Math.min(p.w, p.h) / 2 - 0.5;
          const isCircle = round && Math.abs(p.w - p.h) < 1;
          const fill = gradColor || (transparent ? "rgba(0,0,0,0)" : bg);
          const stroke = hasBorder ? toHexOrRgb(cs.borderTopColor) : "#000000";
          out.push(isCircle || (round && p.w !== p.h && false)
            ? { type: "ellipse", ...p, fill, stroke, strokeWidth: hasBorder ? bw : 0 }
            : { type: "rect", ...p, rx: Math.min(rad, p.w / 2, p.h / 2), fill, stroke, strokeWidth: hasBorder ? bw : 0 });
        }
        // text that belongs to this element (its own text nodes, not its children's)
        const parts = [...node.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
        if (parts.length) {
          const rg = idoc.createRange();
          let l = Infinity, t = Infinity, rr = -Infinity, bb = -Infinity;
          parts.forEach((n) => { rg.selectNodeContents(n); const q = rg.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); bb = Math.max(bb, q.bottom); });
          const tp = pos({ left: l, top: t, width: rr - l, height: bb - t });
          const color = toHexOrRgb(cs.color);
          out.push({ type: "text", ...tp, text: parts.map((n) => n.textContent).join("").replace(/\s+/g, " ").trim(), size: Math.round(px(cs.fontSize)) || 16, font: cs.fontFamily || undefined, color, fill: color });
        }
        walk(node);
      }
    };
    walk(idoc.body);
    return out;
  }
  // Turns one HTML document (and optional CSS) into a screen's objects.
  async function importScreen(src, css, kind) {
    const t = TEMPLATES[kind] || TEMPLATES.mobile;
    const doc = sanitizeImportDoc(src);
    const title = (doc.querySelector("title") || {}).textContent || "";
    const frame = { id: nextId++, type: "frame", device: kind, name: t.name, x: 0, y: t.y, w: t.w, h: t.h, radius: t.radius, viewH: t.h, fill: "#ffffff" };
    const f = await loadImportFrame(doc, css, t.w, t.h);
    try {
      const bodyBg = f.contentWindow.getComputedStyle(f.contentDocument.body).backgroundColor;
      if (bodyBg && bodyBg !== "rgba(0, 0, 0, 0)") frame.fill = bodyBg;
      const objs = importedObjects(f.contentDocument, frame).map((o) => ({ ...o, id: nextId++ }));
      return { name: (title.trim().slice(0, 24) || null), objects: [frame, ...objs] };
    } finally { f.remove(); }
  }

  // ---------- import dialog ----------
  function openImportDialog() {
    document.getElementById("importError").textContent = "";
    document.getElementById("importModal").classList.remove("hidden");
  }
  function closeImportDialog() { document.getElementById("importModal").classList.add("hidden"); }
  async function readImportFiles() {
    const files = [...(document.getElementById("importFile").files || [])];
    const htmls = [], csss = [];
    for (const f of files) {
      const text = await f.text();
      if (/\.css$/i.test(f.name)) csss.push(text);
      else htmls.push({ name: f.name.replace(/\.[^.]+$/, ""), text });
    }
    const typed = document.getElementById("importHtml").value.trim();
    if (typed) htmls.unshift({ name: null, text: typed });
    const css = csss.concat([document.getElementById("importCss").value]).join("\n");
    return { htmls, css };
  }
  async function importGo() {
    const err = document.getElementById("importError"), go = document.getElementById("importGo");
    err.textContent = "";
    let picked;
    try { picked = await readImportFiles(); } catch (e) { err.textContent = "Could not read the files."; return; }
    if (!picked.htmls.length) { err.textContent = "Paste some HTML or choose an .html file first."; return; }
    const kind = document.getElementById("importSize").value;
    go.disabled = true; go.textContent = "Importing…";
    try {
      const screens = [];
      for (let i = 0; i < picked.htmls.length; i++) {
        const h = picked.htmls[i];
        const r = await importScreen(h.text, picked.css, kind);
        screens.push({ id: "s" + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5), name: h.name || r.name || ("Screen " + (i + 1)), objects: r.objects });
      }
      if (pendingMode === "screen") {
        syncActive();
        screens.forEach((sc) => { state.screens.push(sc); });
        closeImportDialog();
        switchScreen(screens[0].id);
        flash("Imported " + screens.length + " screen" + (screens.length > 1 ? "s" : "") + ".");
        return;
      }
      const created = await createProject(pendingName, { screens, active: null, zoom: 1, panX: 60, panY: 40 });
      if (!created) throw new Error("Project creation did not complete.");
      closeImportDialog();
      setView("editor");
      requestAnimationFrame(() => { try { fitView(); } catch (e) { flash("Imported. Tap Fit to position the canvas."); } });
    } catch (e) {
      console.error("Import failed:", e);
      err.textContent = "Could not import: " + (e && e.message ? e.message : "unknown error") + ". Check the HTML and try again.";
    } finally { go.disabled = false; go.textContent = "Import"; }
  }
  function addScreen(kind) {
    syncActive();
    const t = templateData(kind);
    const objects = t.screens[0].objects;
    objects.forEach((o) => { o.id = nextId++; });
    const others = state.screens.flatMap((s) => s.objects.filter((o) => !o.parentId));
    const span = imgBounds(others), nb = imgBounds(objects.filter((o) => !o.parentId));
    if (span && nb) objects.forEach((o) => shiftObj(o, span.x + span.w + 120 - nb.x, span.y - nb.y));
    const sc = { id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: "Screen " + (state.screens.length + 1), objects };
    state.screens.push(sc);
    switchScreen(sc.id);
  }

  function renderScreens() {
    const bar = document.getElementById("screenBar");
    if (!bar) return;
    bar.classList.toggle("hidden", state.sheet !== "layers");
    bar.innerHTML = `<span class="screenNow">Active: ${esc(curScreen() ? curScreen().name : "")}</span>` +
      `<button class="chip add" data-action="addscreen">+ Screen</button>` +
      `<div class="screenTools"><button data-action="renamescreen">Rename</button><button data-action="dupscreen">Duplicate</button>` +
      `<button data-action="screenleft">Move left</button><button data-action="screenright">Move right</button><button data-action="delscreen">Delete</button></div>`;
  }
  const curScreen = () => state.screens.find((x) => x.id === state.activeScreen);
  async function renameScreen() {
    const sc = curScreen(); if (!sc) return;
    const v = await uiDialog({ title: "Rename screen", input: { value: sc.name, placeholder: "Screen name" }, confirmText: "Rename" });
    if (v === null) return;
    sc.name = v.trim().slice(0, 24) || sc.name;
    render(); scheduleSave();
  }
  // A copy of a whole screen, placed to the right of every screen so it can be grabbed and moved.
  function copyScreen(sc) {
    const map = new Map(), objects = clone(sc.objects);
    objects.forEach((o) => { const n = nextId++; map.set(o.id, n); o.id = n; });
    objects.forEach((o) => {
      if (o.parentId != null && map.has(o.parentId)) o.parentId = map.get(o.parentId);
      (o.triggers || []).forEach((t) => { if (t.act !== "goto" && map.has(Number(t.target))) t.target = typeof t.target === "number" ? map.get(t.target) : String(map.get(Number(t.target))); });
    });
    const others = state.screens.flatMap((s) => s.objects.filter((o) => !o.parentId));
    const span = imgBounds(others), nb = imgBounds(objects.filter((o) => !o.parentId));
    if (span && nb) objects.forEach((o) => shiftObj(o, span.x + span.w + 120 - nb.x, span.y - nb.y));
    return { id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: (sc.name + " copy").slice(0, 24), objects };
  }
  function dupScreen() {
    syncActive();
    const sc = curScreen(); if (!sc) return;
    const copy = copyScreen(sc);
    state.screens.splice(state.screens.indexOf(sc) + 1, 0, copy);
    switchScreen(copy.id); scheduleSave();
  }
  function moveScreen(d) {
    const i = state.screens.findIndex((x) => x.id === state.activeScreen), j = i + d;
    if (i < 0 || j < 0 || j >= state.screens.length) return;
    const [sc] = state.screens.splice(i, 1); state.screens.splice(j, 0, sc);
    render(); scheduleSave();
  }
  async function delScreen() {
    if (state.screens.length < 2) { flash("A project needs at least one screen."); return; }
    const sc = curScreen(); if (!sc) return;
    if (!(await uiDialog({ title: "Delete screen", message: 'Delete "' + sc.name + '"? This cannot be undone.', confirmText: "Delete", danger: true }))) return;
    syncActive();
    const i = state.screens.indexOf(sc);
    state.screens.splice(i, 1);
    let broken = 0;
    state.screens.forEach((x) => x.objects.forEach((o) => (o.triggers || []).forEach((t) => { if (t.act === "goto" && t.target === sc.id) { t.target = ""; broken++; } })));
    const next = state.screens[Math.min(i, state.screens.length - 1)];
    state.activeScreen = next.id; state.objects = next.objects; state.selectedId = null; state.selectedIds = [];
    history.past = []; history.future = [];
    render(); fitView(); scheduleSave();
    if (broken) flash(broken + " tap action" + (broken === 1 ? "" : "s") + " pointed to the deleted screen and now do nothing.");
  }

  // ---------- blocks: when (tapped / hovered) do (action) ----------
  function previewReset() {
    state.hidden = new Set(state.objects.filter((o) => o.startHidden).map((o) => o.id));
    state.scroll = 0;
  }
  function visibleObjs() {
    return state.preview ? state.objects.filter((o) => !state.hidden.has(o.id)) : state.objects;
  }
  function rebuildPreview() { world.dataset.pv = "0"; drawWorld(); }
  function goBackPreview() {
    const prev = state.navStack.pop();
    if (prev == null || !state.screens.some((x) => x.id === prev)) return;
    gotoScreen(prev, { tr: "none", ms: 0, reset: true }, true);
  }
  function openOverlayPreview(sid) {
    sid = String(sid);
    if (!state.screens.some((x) => x.id === sid) || state.overlays.includes(sid)) return;
    state.overlays.push(sid); rebuildPreview();
  }
  function closeOverlayPreview() { state.overlays.pop(); rebuildPreview(); }
  // Overlay screens are drawn centred over the base screen, with a dimmed backdrop.
  function overlaysSVG() {
    if (!state.overlays.length || !state.preview) return "";
    const pfr = state.objects.find((q) => q.type === "frame") || { x: 0, y: 0, w: 390, h: 844 };
    let s = "";
    state.overlays.forEach((sid, i) => {
      const sc = state.screens.find((x) => x.id === sid); if (!sc) return;
      const ofr = sc.objects.find((q) => q.type === "frame") || { x: 0, y: 0, w: 390, h: 844 };
      const dx = pfr.x + (pfr.w - ofr.w) / 2 - ofr.x, dy = pfr.y + (pfr.h - ofr.h) / 2 - ofr.y;
      s += `<rect x="${pfr.x}" y="${pfr.y}" width="${pfr.w}" height="${pfr.h}" fill="rgba(0,0,0,0.35)" data-ovbg="${i}"/>`;
      fxScope = sc.objects;
      s += `<g transform="translate(${dx} ${dy})">` + sc.objects.filter((q) => !q.parentId).map(shapeSVG).join("") + `</g>`;
      fxScope = null;
    });
    return s;
  }
  // Find an object on the current screen or on an open overlay.
  function previewObj(id) {
    const o = state.objects.find((q) => q.id === id);
    if (o) return o;
    for (const sid of state.overlays) {
      const sc = state.screens.find((x) => x.id === sid);
      const f = sc && sc.objects.find((q) => q.id === id);
      if (f) return f;
    }
    return undefined;
  }
  // The frame (screen) that owns an object: its overlay if it is on one, otherwise the current screen.
  function frameOwnerOf(o) {
    for (const sid of state.overlays) {
      const sc = state.screens.find((x) => x.id === sid);
      if (sc && o && sc.objects.includes(o)) return sc.objects.find((q) => q.type === "frame");
    }
    return state.objects.find((q) => q.type === "frame");
  }
  // ---------- prototype connecting: tap + on an element, pick a screen, set the transition ----------
  const FLOW_TR = [["none", "Instant"], ["dissolve", "Dissolve"], ["push", "Push"], ["slide", "Slide"]];
  const FLOW_DIR = [["left", "←", "Left"], ["up", "↑", "Up"], ["right", "→", "Right"], ["down", "↓", "Down"]];
  const FLOW_EASE = [["ease-out", "Ease out"], ["ease-in-out", "Ease in out"], ["ease-in", "Ease in"], ["linear", "Linear"]];
  const FLOW_DEFAULT = { tr: "push", dir: "left", ms: 300, ease: "ease-out", reset: true };
  // Older links (fade, slide-left, slide-up, or no transition) keep working.
  function flowOf(t) {
    let tr = t.tr === undefined ? "none" : t.tr, dir = t.dir || "left";
    if (tr === "fade") tr = "dissolve";
    else if (tr === "slide-left") { tr = "push"; dir = "left"; }
    else if (tr === "slide-up") { tr = "push"; dir = "up"; }
    if (!FLOW_TR.some(([v]) => v === tr)) tr = "none";
    return { tr, dir, ms: t.ms == null ? 300 : clamp(Math.round(Number(t.ms) || 0), 0, 3000), ease: t.ease || "ease-out", reset: t.reset !== false, smart: !!t.smart };
  }
  const flowLabel = (t) => { const f = flowOf(t); return FLOW_TR.find(([v]) => v === f.tr)[1] + (f.tr === "none" ? "" : `, ${f.ms} ms`); };

  // Play mode navigation with transitions. Remembers each screen's scroll for "Reset scroll position" off.
  const screenScroll = {};
  let txTok = 0, txBusy = false;
  function gotoScreen(sid, fl, back) {
    const sc = state.screens.find((x) => x.id === sid);
    if (!sc) return;
    if (!back && state.activeScreen !== sid) state.navStack.push(state.activeScreen);
    state.overlays = [];
    const flow = fl || { tr: "none", ms: 0, reset: true };
    const fromId = state.activeScreen;
    screenScroll[fromId] = state.scroll;
    txTok++; txBusy = false; // cancels any transition still running
    syncActive();
    const prevObjs = state.objects;
    state.activeScreen = sid;
    state.objects = sc.objects;
    state.selectedId = null;
    history.past = []; history.future = [];
    seqToken++;
    const oldHTML = flow.tr !== "none" && flow.ms > 0 && fromId !== sid ? world.innerHTML : null;
    previewReset();
    if (!flow.reset) state.scroll = clamp(screenScroll[sid] || 0, 0, scrollMax());
    rebuildPreview();
    const pairs = flow.smart ? smartPairs(prevObjs, sc.objects) : [];
    if (oldHTML) playTransition(oldHTML, flow, pairs);
    runLoadBlocks();
  }
  function playTransition(oldHTML, fl, pairs = []) {
    if (fl.smart) fl = { ...fl, tr: "dissolve" };
    const tok = ++txTok;
    const fr = state.objects.find((q) => q.type === "frame");
    const W = fr ? fr.w : 390, H = fr ? (fr.viewH || fr.h) : 844;
    const newHTML = world.innerHTML;
    world.innerHTML = `<g id="txOld" pointer-events="none">${oldHTML}</g><g id="txNew" pointer-events="none">${newHTML}</g>`;
    const oldG = world.querySelector("#txOld"), newG = world.querySelector("#txNew");
    if (!newG.animate) { rebuildPreview(); return; }
    const dx = fl.dir === "left" ? W : fl.dir === "right" ? -W : 0, dy = fl.dir === "up" ? H : fl.dir === "down" ? -H : 0;
    const opts = { duration: fl.ms, easing: fl.ease, fill: "none" };
    const anims = [];
    txBusy = true;
    if (fl.tr === "dissolve") {
      anims.push(newG.animate([{ opacity: 0 }, { opacity: 1 }], opts), oldG.animate([{ opacity: 1 }, { opacity: 0 }], opts));
    } else {
      anims.push(newG.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0px, 0px)" }], opts));
      if (fl.tr === "slide") anims.push(oldG.animate([{ transform: "translate(0px, 0px)" }, { transform: `translate(${-dx}px, ${-dy}px)` }], opts));
    }
    for (const [o, n] of pairs) {
      const ob = bbox(o), nb = bbox(n);
      if (!ob.w || !nb.w || !ob.h || !nb.h) continue;
      const ne = newG.querySelector(`[data-id="${n.id}"]`), oe = oldG.querySelector(`[data-id="${o.id}"]`);
      if (oe) oe.style.display = "none";
      if (ne && ne.animate) anims.push(ne.animate([{ transform: `translate(${ob.x}px, ${ob.y}px) scale(${ob.w / nb.w}, ${ob.h / nb.h}) translate(${-nb.x}px, ${-nb.y}px)` }, { transform: "none" }], opts));
    }
    Promise.all(anims.map((a) => a.finished)).catch(() => {}).then(() => {
      if (tok !== txTok) return;
      txBusy = false;
      rebuildPreview();
    });
  }

  // Prototype sheet: the "+" on an element opens a screen picker, then the transition settings.
  let flowState = null; // { id, idx }: idx = the link being edited, null = picking a screen
  function openConnect(objId, idx, sid) {
    const list = screenObjs(sid || state.activeScreen);
    if (!list || !list.some((q) => q.id === Number(objId))) return;
    flowState = { id: Number(objId), idx: idx == null ? null : idx, screen: sid || state.activeScreen };
    document.getElementById("flowModal").classList.remove("hidden");
    renderFlow();
  }
  function closeFlow() {
    flowState = null;
    document.getElementById("flowModal").classList.add("hidden");
    render();
  }
  function flowObj() { if (!flowState) return null; const list = screenObjs(flowState.screen); return list ? list.find((q) => q.id === flowState.id) : null; }
  function renderFlow() {
    if (!flowState) return;
    const o = flowObj();
    if (!o) { closeFlow(); return; }
    const title = document.getElementById("flowTitle"), body = document.getElementById("flowBody");
    const scName = (id) => { const s = state.screens.find((x) => x.id === String(id)); return s ? s.name : "(deleted screen)"; };
    const t = flowState.idx != null ? (o.triggers || [])[flowState.idx] : null;
    if (t) {
      const f = flowOf(t);
      title.textContent = "Transition";
      body.innerHTML = `<p class="muted">When <b>${esc(o.type === "frame" ? "this screen" : labelOf(o))}</b> is tapped, go to <b>${esc(scName(t.target))}</b>.</p>` +
        `<label class="fld"><span>Navigate to</span><select data-fl="target">${state.screens.map((s) => `<option value="${esc(s.id)}"${String(t.target) === s.id ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>` +
        `<label class="fld"><span>Animation</span><select data-fl="tr">${FLOW_TR.map(([v, l]) => `<option value="${v}"${f.tr === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>` +
        (f.tr === "push" || f.tr === "slide" ? `<div class="fld"><span>Direction</span><div class="dirRow">${FLOW_DIR.map(([v, ic, l]) => `<button type="button" data-fldir="${v}" aria-pressed="${f.dir === v}" aria-label="${l}">${ic} ${l}</button>`).join("")}</div></div>` : "") +
        `<label class="gradientToggle"><input data-fl="smart" type="checkbox"${f.smart ? " checked" : ""}> Animate matching layers</label>` +
        (f.smart ? `<p class="muted">Screens dissolve, and layers with the same name on both screens glide to their new place. Give those layers the same name in Design > Layer name.</p>` : "") +
        `<label class="fld"><span>Easing</span><select data-fl="ease">${FLOW_EASE.map(([v, l]) => `<option value="${v}"${f.ease === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>` +
        `<label class="fld"><span>Duration (ms)</span><input data-fl="ms" type="number" min="0" max="3000" step="50" value="${f.ms}"></label>` +
        `<label class="gradientToggle"><input data-fl="reset" type="checkbox"${f.reset ? " checked" : ""}> Reset scroll position</label>` +
        `<div class="btnRow"><button class="primary" type="button" data-fldone="1">Done</button><button class="danger" type="button" data-fldel="1">Remove connection</button></div>` +
        `<button class="secondaryButton" type="button" data-flback="1">Back to screens</button>`;
      return;
    }
    syncActive();
    const links = (o.triggers || []).map((x, i) => ({ x, i })).filter((r) => r.x.act === "goto");
    title.textContent = "Connect to a screen";
    const ownLabel = o.type === "frame" ? "this screen" : labelOf(o);
    body.innerHTML = `<p class="muted">Tap a screen to connect ${esc(ownLabel)} to it. Its transition settings open next: animation, direction, easing, duration and scroll reset.</p>` +
      `<div class="flowGrid">${state.screens.map((s) => `<button type="button" class="flowCard" data-flpick="${esc(s.id)}"><span class="flowThumb">${thumbSVG(s.objects)}</span><b>${esc(s.name)}</b></button>`).join("")}</div>` +
      (links.length ? `<h4>Connections from this element</h4>` + links.map(({ x, i }) => `<div class="flowLink"><span>→ ${esc(scName(x.target))}</span><button type="button" data-fledit="${i}">Edit</button></div>`).join("") : "");
  }
  const flowBody = document.getElementById("flowBody");
  flowBody.addEventListener("click", (e) => {
    const o = flowObj();
    if (!o) return;
    const hit = (sel) => e.target.closest(sel);
    const pick = hit("[data-flpick]"), edit = hit("[data-fledit]"), dir = hit("[data-fldir]");
    if (pick) {
      pushHistory();
      o.triggers = o.triggers || [];
      let i = o.triggers.findIndex((x) => x.act === "goto" && (x.on || "click") === "click");
      if (i < 0) { o.triggers.push({ on: "click", act: "goto", target: pick.dataset.flpick, ...FLOW_DEFAULT }); i = o.triggers.length - 1; }
      else o.triggers[i].target = pick.dataset.flpick;
      flowState.idx = i;
    } else if (edit) flowState.idx = Number(edit.dataset.fledit);
    else if (dir && flowState.idx != null && o.triggers[flowState.idx]) { pushHistory(); o.triggers[flowState.idx].dir = dir.dataset.fldir; }
    else if (hit("[data-fldel]") && flowState.idx != null) { pushHistory(); o.triggers.splice(flowState.idx, 1); flowState.idx = null; }
    else if (hit("[data-flback]")) flowState.idx = null;
    else if (hit("[data-fldone]")) { closeFlow(); return; }
    else return;
    renderFlow(); drawWorld(); scheduleSave();
  });
  flowBody.addEventListener("change", (e) => {
    const o = flowObj(), k = e.target.dataset.fl;
    if (!o || !k || flowState.idx == null || !o.triggers[flowState.idx]) return;
    pushHistory();
    const t = o.triggers[flowState.idx];
    if (k === "reset" || k === "smart") t[k] = e.target.checked;
    else if (k === "ms") t.ms = clamp(Math.round(parseFloat(e.target.value) || 0), 0, 3000);
    else t[k] = e.target.value;
    if (k === "tr" || k === "target" || k === "smart") renderFlow();
    drawWorld(); scheduleSave();
  });

  function runAction(tr) {
    if (tr.act === "goto") { gotoScreen(tr.target, flowOf(tr)); return; }
    if (tr.act === "back") { goBackPreview(); return; }
    if (tr.act === "overlay") { openOverlayPreview(tr.target); return; }
    if (tr.act === "close") { closeOverlayPreview(); return; }
    const id = Number(tr.target);
    if (!state.objects.some((o) => o.id === id)) return;
    if (tr.act === "show") state.hidden.delete(id);
    else if (tr.act === "hide") state.hidden.add(id);
    else if (tr.act === "toggle") { if (state.hidden.has(id)) state.hidden.delete(id); else state.hidden.add(id); }
    else return;
    rebuildPreview();
  }
  // Blocks run top to bottom. "Wait" (and "Play animation ... wait until it finishes") pause the rest of the list.
  let seqToken = 0;
  function runSeq(list, i, token) {
    if (i == null) { i = 0; token = seqToken; }
    for (; i < list.length; i++) {
      if (token !== seqToken || !state.preview) return;
      const b = list[i];
      if (b.act === "wait") { const next = i + 1; setTimeout(() => runSeq(list, next, token), Math.max(0, Number(b.secs) || 0) * 1000); return; }
      if (b.act === "play") {
        const ms = playAnim(Number(b.target));
        if (b.await && ms > 0) { const next = i + 1; setTimeout(() => runSeq(list, next, token), ms); return; }
        continue;
      }
      runAction(b);
      if (b.act === "goto") return;
    }
  }
  function runLoadBlocks() { // blocks set to "When the screen opens"
    state.objects.forEach((o) => { const l = (o.triggers || []).filter((t) => t.on === "load"); if (l.length) runSeq(l); });
  }
  // The object that handles a tap: the element tapped, or else the screen's own (frame) connection.
  function tapTriggerOwner(o) {
    const has = (x) => !!x && (x.triggers || []).some((t) => (t.on || "click") === "click");
    if (has(o)) return o;
    const fr = frameOwnerOf(o);
    return has(fr) ? fr : null;
  }
  // A swipe in a direction: the element swiped, or else its screen.
  function swipeOwner(o, on) {
    const has = (x) => !!x && (x.triggers || []).some((t) => t.on === on);
    if (has(o)) return o;
    const fr = frameOwnerOf(o);
    return has(fr) ? fr : null;
  }
  function fireTriggers(o, ev) {
    const list = (o.triggers || []).filter((t) => t.on === ev);
    if (list.length) runSeq(list);
  }

  function addChart() {
    pushHistory();
    const fr = state.objects.find((q) => q.type === "frame");
    const r = svg.getBoundingClientRect();
    const w = 260, h = 140;
    let x = (r.width / 2 - state.panX) / state.zoom - w / 2, y = (r.height / 2 - state.panY) / state.zoom - h / 2;
    if (fr) { x = fr.x + (fr.w - w) / 2; y = clamp(y, fr.y + 48, fr.y + (fr.viewH || fr.h) - h - 16); }
    const o = { id: nextId++, type: "chart", ckind: "line", values: [4, 7, 5, 9, 6, 11, 8, 12], dots: false, x, y, w, h, fill: "#14b8a6", ow: 2.5 };
    state.objects.push(o);
    state.selectedId = o.id; state.tool = "select"; state.elMenu = false;
    render();
  }

  function addBlock() {
    const o = getSel();
    if (!o) return;
    pushHistory();
    (o.triggers = o.triggers || []).push({ on: "click", act: "goto", target: state.screens[0] ? state.screens[0].id : "", ...FLOW_DEFAULT });
    render();
  }

  // ---------- export ----------
  // v1 export: one self-contained index.html. Every object is absolutely
  // positioned, so the output matches the canvas exactly but does NOT resize
  // responsively. Auto-layout (planned) is what makes export responsive.
  function download(name, text, type) {
    saveBlob(name, new Blob([text], { type }));
  }

  // Acode's built-in browser crashes on blob: downloads, so the main export path
  // is Copy / Preview. Download is kept, behind a warning, for use in Chrome.
  let exportHtml = "";
  const exportModal = document.getElementById("exportModal");
  const exportCode = document.getElementById("exportCode");
  const exportPreview = document.getElementById("exportPreview");
  const exportMsg = document.getElementById("exportMsg");

  function showExport(html) {
    exportName = "index.html"; exportMime = "text/html";
    exportHtml = html;
    const big = html.length > 1500000;
    exportCode.value = big ? "This export is large because it embeds 3D model data (" + (html.length / 1048576).toFixed(1) + " MB). Use Download instead of copying." : html;
    exportPreview.classList.add("hidden");
    exportPreview.removeAttribute("srcdoc");
    exportCode.classList.remove("hidden");
    exportMsg.textContent = big ? "Large export: tap Download to save index.html." : "Copy this code, then paste it into a new file named index.html.";
    if (/<model-viewer /.test(html)) exportMsg.textContent += " 3D models use Google's model-viewer from the internet (needs a connection to show 3D).";
    exportModal.classList.remove("hidden");
  }

  async function copyExport() {
    try {
      await navigator.clipboard.writeText(exportHtml);
      exportMsg.textContent = "Copied. Paste it into a new index.html file.";
    } catch (err) {
      exportCode.classList.remove("hidden");
      exportCode.focus();
      exportCode.select();
      try { document.execCommand("copy"); exportMsg.textContent = "Copied."; }
      catch (e2) { exportMsg.textContent = "Select the text below and copy it manually."; }
    }
  }

  function previewExport() {
    const showing = !exportPreview.classList.contains("hidden");
    if (showing) {
      exportPreview.classList.add("hidden");
      exportCode.classList.remove("hidden");
      return;
    }
    exportPreview.setAttribute("srcdoc", exportHtml);
    exportPreview.classList.remove("hidden");
    exportCode.classList.add("hidden");
  }

  let exportName = "index.html", exportMime = "text/html";
  async function downloadExport() {
    if (!(await uiDialog({ title: "Download file", message: "Downloads crash Acode's built-in browser. Only continue if you opened this page in Chrome.", confirmText: "Continue" }))) return;
    download(exportName, exportHtml, exportMime);
  }
  // Shows a text export (CSS, JSON) in the export dialog, with its own file name.
  function showText(title, text, name, mime) {
    showExport(text);
    exportName = name; exportMime = mime;
    exportHtml = text;
    exportMsg.textContent = title + " Copy it, or tap Download to save " + name + ".";
  }

  // ---------- image export: PNG, JPG or SVG at 1x, 2x or 3x; bulk list per element ----------
  const imgModal = document.getElementById("imageModal");
  const IMG_MAX_PX = 16000000; // larger canvases are refused by most browsers
  const imgMsg = () => document.getElementById("imgMsg");
  function imgBounds(list) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    list.forEach((o) => { const b = bbox(o); x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h); });
    if (!isFinite(x1)) return null;
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
  }
  function elementTarget(o) {
    const b = bbox(o);
    return { name: labelOf(o), list: [o], b: { x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h) } };
  }
  // The active screen (its frame, or everything on it), or the selected element.
  function imageTarget(scope) {
    if (scope === "sel") { const o = getSel(); return o ? elementTarget(o) : null; }
    const roots = visibleObjs().filter((o) => !o.parentId);
    if (!roots.length) return null;
    const fr = roots.find((o) => o.type === "frame");
    return { name: currentName || "screen", list: roots, b: fr ? { x: fr.x, y: fr.y, w: fr.w, h: fr.viewH || fr.h } : imgBounds(roots) };
  }
  function imageSVG(t) {
    const { x, y, w, h } = t.b;
    inExport = true;
    try {
      return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.round(w)}" height="${Math.round(h)}" viewBox="${x} ${y} ${w} ${h}">` +
        t.list.map((o) => shapeSVG(o)).join("") + `</svg>`;
    } finally { inExport = false; }
  }
  function rasterize(svg, w, h, scale, jpg) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        const g = c.getContext("2d");
        if (jpg) { g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png"))), jpg ? "image/jpeg" : "image/png", 0.92);
      };
      img.onerror = () => reject(new Error("svg"));
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  // One file from a target and a settings object {format, scale, suffix}. Returns { name, blob }.
  async function makeImage(t, cfg) {
    const base = (t.name || "image").replace(/[\\/:*?"<>|\r\n\t]+/g, "-").trim() || "image";
    const sc = Number(cfg.scale) || 1;
    const autoSfx = cfg.format !== "svg" && sc > 1 ? `@${sc}x` : "";
    const name = base + (cfg.suffix || autoSfx) + "." + cfg.format;
    if (cfg.format === "svg") return { name, blob: new Blob([imageSVG(t)], { type: "image/svg+xml" }) };
    let s = sc;
    while (t.b.w * t.b.h * s * s > IMG_MAX_PX && s > 1) s -= 0.5;
    return { name, blob: await rasterize(imageSVG(t), t.b.w, t.b.h, s, cfg.format === "jpg") };
  }
  // Inside the Android app the WebView ignores blob links, so the file is sent to the app's bridge instead.
  const inAndroidApp = () => !!(window.RayAndroid && typeof window.RayAndroid.saveFile === "function");
  function saveBlob(name, blob) {
    if (inAndroidApp()) {
      const reader = new FileReader();
      reader.onload = () => {
        const b64 = String(reader.result).split(",")[1] || "";
        window.RayAndroid.saveFile(name, blob.type || "application/octet-stream", b64);
      };
      reader.readAsDataURL(blob);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function confirmDownload() {
    if (inAndroidApp()) return true;
    return uiDialog({ title: "Download file", message: "Downloads crash Acode's built-in browser. Only continue if you opened this page in Chrome.", confirmText: "Continue" });
  }
  function imgConfig() {
    return {
      scope: document.getElementById("imgScope").value,
      format: document.getElementById("imgFormat").value,
      scale: Number(document.getElementById("imgScale").value),
      suffix: document.getElementById("imgSuffix").value.trim()
    };
  }
  function openImageModal() {
    document.getElementById("exportModal").classList.add("hidden");
    imgModal.classList.remove("hidden");
    imgMsg().textContent = "Choose what to export. Select an element first to use it, or pick Whole screen.";
    renderImgList();
  }
  async function imageDownload() {
    const cfg = imgConfig(), t = imageTarget(cfg.scope);
    if (!t) return (imgMsg().textContent = "Select an element first, or choose Whole screen.");
    if (!(await confirmDownload())) return;
    try { const out = await makeImage(t, cfg); saveBlob(out.name, out.blob); imgMsg().textContent = "Saved " + out.name + "."; }
    catch (e) { imgMsg().textContent = "Could not make this image. Try a smaller size or another format."; }
  }
  function imgAddSetting() {
    const cfg = imgConfig(), o = getSel();
    if (!o) return (imgMsg().textContent = "Select an element first. Bulk settings belong to elements.");
    pushHistory();
    o.exports = (o.exports || []).concat([{ format: cfg.format, scale: cfg.scale, suffix: cfg.suffix }]);
    scheduleSave(); renderImgList();
    imgMsg().textContent = "Added to the bulk list.";
  }
  function renderImgList() {
    const list = document.getElementById("imgList");
    const rows = [];
    state.objects.forEach((o) => (o.exports || []).forEach((c, i) => rows.push(
      `<li><span>${esc(labelOf(o))} · ${c.format.toUpperCase()} ${c.scale}x${c.suffix ? " " + esc(c.suffix) : ""}</span><button data-imgdel="${o.id}:${i}">Remove</button></li>`)));
    list.innerHTML = rows.join("") || `<li class="muted">Empty. Select an element, set the options, then tap Add to bulk list.</li>`;
  }
  document.getElementById("imgList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-imgdel]"); if (!b) return;
    const [id, i] = b.dataset.imgdel.split(":").map(Number);
    const o = state.objects.find((q) => q.id === id);
    if (!o || !o.exports) return;
    pushHistory(); o.exports.splice(i, 1); if (!o.exports.length) delete o.exports;
    scheduleSave(); renderImgList();
  });
  async function imgBulk() {
    const items = [];
    state.objects.forEach((o) => (o.exports || []).forEach((c) => items.push({ o, c })));
    if (!items.length) return (imgMsg().textContent = "The bulk list is empty.");
    if (!(await confirmDownload())) return;
    let n = 0;
    for (const { o, c } of items) {
      try { const out = await makeImage(elementTarget(o), c); saveBlob(out.name, out.blob); n++; await new Promise((r) => setTimeout(r, 400)); }
      catch (e) { /* skip this one */ }
    }
    imgMsg().textContent = `Saved ${n} of ${items.length} files.`;
  }

  // ---------- project export: HTML, CSS, JS, SVG assets, design tokens ----------
  function splitPage(html) {
    const cssM = html.match(/<style>([\s\S]*?)<\/style>/), jsM = html.match(/<script>([\s\S]*?)<\/script>/);
    const css = cssM ? cssM[1].replace(/^\n/, "") : "", js = jsM ? jsM[1].replace(/^\n/, "") : "";
    let index = html;
    if (cssM) index = index.replace(cssM[0], `<link rel="stylesheet" href="styles.css">`);
    if (jsM) index = index.replace(jsM[0], `<script src="script.js"></script>`);
    return { index, css, js };
  }
  // SVG files for the vector objects (icons, polygons, ellipses, arcs), one per object.
  function assetFiles() {
    const out = []; const used = new Set();
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      if (!["icon", "poly", "ellipse", "arc"].includes(o.type)) return;
      let name = fileBase(labelOf(o)) + "-" + o.id; while (used.has(name)) name += "_"; used.add(name);
      out.push({ name: "assets/" + name + ".svg", data: new TextEncoder().encode(imageSVG(elementTarget(o))) });
    }));
    return out;
  }
  function fileBase(s) { return (s || "project").replace(/[\\/:*?"<>|\r\n\t]+/g, "-").trim() || "project"; }
  // Colours, radii, text sizes and fonts used in the project, named and sorted by how often they appear.
  function collectTokens() {
    const bag = { colors: new Map(), radii: new Map(), sizes: new Map(), fonts: new Map() };
    const add = (m, v) => { if (v !== undefined && v !== null && v !== "") m.set(v, (m.get(v) || 0) + 1); };
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      [o.fill, o.stroke, o.color].forEach((c) => { if (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) add(bag.colors, c.toLowerCase()); });
      if (o.type === "rect" && o.rx) add(bag.radii, Math.round(o.rx));
      if (o.fontSize) add(bag.sizes, Math.round(o.fontSize));
      if (o.font) add(bag.fonts, o.font);
    }));
    const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    return {
      colors: top(bag.colors).map((v, i) => ({ name: `color-${i + 1}`, value: v })),
      radii: top(bag.radii).map((v) => ({ name: `radius-${v}`, value: v + "px" })),
      sizes: top(bag.sizes).map((v) => ({ name: `text-${v}`, value: v + "px" })),
      fonts: top(bag.fonts).map((v, i) => ({ name: `font-${i + 1}`, value: v })),
    };
  }
  function tokenFiles(T) {
    const vars = [...T.colors.map((c) => `  --${c.name}: ${c.value};`), ...T.radii.map((r) => `  --${r.name}: ${r.value};`),
      ...T.sizes.map((s) => `  --${s.name}: ${s.value};`), ...T.fonts.map((f) => `  --${f.name}: ${f.value};`)];
    const css = `:root {\n${vars.join("\n")}\n}\n`;
    const twObj = (arr) => arr.map((x) => `      '${x.name}': '${x.value}'`).join(",\n");
    const tw = `/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  content: ['./index.html'],\n  theme: {\n    extend: {\n` +
      `      colors: {\n${twObj(T.colors)}\n      },\n      borderRadius: {\n${twObj(T.radii)}\n      },\n` +
      `      fontSize: {\n${twObj(T.sizes)}\n      },\n      fontFamily: {\n${T.fonts.map((f) => `      '${f.name}': ['${f.value}']`).join(",\n")}\n      }\n    }\n  }\n};\n`;
    const group = (arr, type) => Object.fromEntries(arr.map((x) => [x.name, { $value: x.value, $type: type }]));
    const json = JSON.stringify({ color: group(T.colors, "color"), dimension: group(T.radii, "dimension"), fontSize: group(T.sizes, "dimension"), fontFamily: group(T.fonts, "fontFamily") }, null, 2) + "\n";
    return [{ name: "variables.css", data: new TextEncoder().encode(css) }, { name: "tailwind.config.js", data: new TextEncoder().encode(tw) },
      { name: "tokens.json", data: new TextEncoder().encode(json) }];
  }
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  // A ZIP file with stored (uncompressed) entries. files: [{ name, data: Uint8Array }]
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name), data = f.data, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((n, a) => n + a.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  }
  // ---------- PDF: one page per screen, each screen as a JPEG at 2x (page size = screen size in points) ----------
  function makePDF(pages) { // pages: [{ w, h, pw, ph, jpeg: Uint8Array }]
    const enc = new TextEncoder(), chunks = [], offsets = [];
    let len = 0;
    const push = (x) => { const u = typeof x === "string" ? enc.encode(x) : x; chunks.push(u); len += u.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
    const n = pages.length, total = 2 + 3 * n;
    push("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] >>`);
    pages.forEach((pg, i) => {
      const pn = 3 + 3 * i, cn = 4 + 3 * i, imn = 5 + 3 * i;
      obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.w} ${pg.h}] /Resources << /XObject << /Im${i} ${imn} 0 R >> >> /Contents ${cn} 0 R >>`);
      const content = `q ${pg.w} 0 0 ${pg.h} 0 0 cm /Im${i} Do Q\n`;
      obj(cn, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
      offsets[imn] = len;
      push(`${imn} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.pw} /Height ${pg.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`);
      push(pg.jpeg);
      push("\nendstream\nendobj\n");
    });
    const xref = len;
    let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let k = 1; k <= total; k++) x += `${String(offsets[k]).padStart(10, "0")} 00000 n \n`;
    push(x + `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: "application/pdf" });
  }
  // Every screen of the project as a page.
  async function pdfPages() {
    const pages = [];
    for (const sc of state.screens) {
      const roots = sc.objects.filter((o) => !o.parentId);
      if (!roots.length) continue;
      const fr = roots.find((o) => o.type === "frame");
      const b = fr ? { x: fr.x, y: fr.y, w: fr.w, h: fr.viewH || fr.h } : imgBounds(roots);
      const t = { name: sc.name || "screen", list: roots, b };
      const jpeg = new Uint8Array(await (await rasterize(imageSVG(t), b.w, b.h, 2, true)).arrayBuffer());
      pages.push({ w: Math.round(b.w), h: Math.round(b.h), pw: Math.round(b.w * 2), ph: Math.round(b.h * 2), jpeg });
    }
    return pages;
  }
  // ---------- code export: layout tree (rows, columns, absolute fallback) -> Tailwind and Jetpack Compose ----------
  // Freeform positions are grouped like this: stacked bands become columns, side-by-side bands become rows, and
  // shapes that overlap stay absolutely placed inside a relative box (the honest fallback).
  function screenItems(sc) {
    const fr = sc.objects.find((o) => o.type === "frame" && !o.parentId);
    const items = [];
    sc.objects.forEach((o) => {
      if (o.type === "frame" || o.type === "group") return;
      const b = bbox(o);
      if (b.w <= 0 || b.h <= 0) return;
      items.push({ o, x: b.x, y: b.y, w: b.w, h: b.h });
    });
    return { fr, items, box: fr ? { x: fr.x, y: fr.y, w: fr.w, h: fr.viewH || fr.h } : imgBounds(items) || { x: 0, y: 0, w: 390, h: 844 } };
  }
  function bandsOf(items, axis) {
    const s = axis === "y" ? ((it) => [it.y, it.y + it.h]) : ((it) => [it.x, it.x + it.w]);
    const sorted = items.slice().sort((a, b) => s(a)[0] - s(b)[0]);
    const groups = []; let cur = [], end = -Infinity;
    sorted.forEach((it) => {
      const [st, en] = s(it);
      if (cur.length && st >= end - 0.5) { groups.push(cur); cur = []; end = -Infinity; }
      cur.push(it); end = Math.max(end, en);
    });
    if (cur.length) groups.push(cur);
    return groups;
  }
  function boxOf(items) {
    const x1 = Math.min(...items.map((i) => i.x)), y1 = Math.min(...items.map((i) => i.y));
    const x2 = Math.max(...items.map((i) => i.x + i.w)), y2 = Math.max(...items.map((i) => i.y + i.h));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function buildLayout(items) {
    if (items.length === 1) return { k: "leaf", it: items[0], x: items[0].x, y: items[0].y, w: items[0].w, h: items[0].h };
    const rows = bandsOf(items, "y");
    if (rows.length > 1) return groupNode("col", items, rows.map(buildLayout));
    const cols = bandsOf(items, "x");
    if (cols.length > 1) return groupNode("row", items, cols.map(buildLayout));
    return groupNode("abs", items, items.map((it) => ({ k: "leaf", it, x: it.x, y: it.y, w: it.w, h: it.h })));
  }
  function groupNode(k, items, kids) { const b = boxOf(items); return { k, kids, x: b.x, y: b.y, w: b.w, h: b.h }; }
  // Colour and radius tokens: the same names the design tokens export uses.
  function tokenNames() {
    const T = collectTokens();
    return { color: new Map(T.colors.map((c) => [c.value, c.name])), radius: new Map(T.radii.map((r) => [r.value, r.name])), size: new Map(T.sizes.map((s) => [s.value, s.name])) };
  }
  function kindOf(o) {
    if (o.type === "text") return "text";
    if (o.type === "image") return "image";
    if (["icon", "poly", "ellipse", "arc"].includes(o.type)) return "vector";
    return "box";
  }
  const r0 = (v) => Math.round(v * 10) / 10;
  // ---- Tailwind (JSX or HTML) ----
  function twLeaf(n, ctx, ox, oy, ml) {
    const o = n.it.o, kind = kindOf(o), w = r0(n.w), h = r0(n.h);
    const cls = ["shrink-0", `w-[${w}px]`, `h-[${h}px]`];
    if (ml > 0) cls.push(`ml-[${r0(ml)}px]`);
    if (kind === "text") {
      const fs = o.fontSize ? Math.round(o.fontSize) : 16;
      const sz = ctx.tokens.size.get(fs) ? ctx.tokens.size.get(fs) : null;
      cls.push(sz ? `text-${sz}` : `text-[${fs}px]`);
      const col = typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : null;
      if (col) cls.push(ctx.tokens.color.get(col) ? `text-${ctx.tokens.color.get(col)}` : `text-[${col}]`);
      return `<p ${ctx.attr}="${cls.join(" ")}">${ctx.text(o.text || "")}</p>`;
    }
    if (kind === "vector") return `<img ${ctx.attr}="${cls.join(" ")}" src="assets/${ctx.assetName(o)}.svg" alt="">`;
    if (kind === "image") return `<div ${ctx.attr}="${cls.join(" ")} bg-slate-200" data-note="image"></div>`;
    const fill = typeof o.fill === "string" && /^#[0-9a-f]{6}$/i.test(o.fill) ? o.fill.toLowerCase() : null;
    if (fill) cls.push(ctx.tokens.color.get(fill) ? `bg-${ctx.tokens.color.get(fill)}` : `bg-[${fill}]`);
    if (o.type === "rect" && o.rx) cls.push(ctx.tokens.radius.get(Math.round(o.rx)) ? `rounded-${ctx.tokens.radius.get(Math.round(o.rx))}` : `rounded-[${Math.round(o.rx)}px]`);
    if (o.type === "ellipse") cls.push("rounded-full");
    return `<div ${ctx.attr}="${cls.join(" ")}"></div>`;
  }
  function twNode(n, ctx, depth, ml) {
    const pad = "  ".repeat(depth);
    if (n.k === "leaf") return pad + twLeaf(n, ctx, 0, 0, ml) + "\n";
    const w = r0(n.w), h = r0(n.h);
    if (n.k === "abs") {
      let s = `${pad}<div ${ctx.attr}="relative shrink-0 w-[${w}px] h-[${h}px]"${ml > 0 ? ` style="margin-left:${r0(ml)}px"` : ""}>\n`;
      n.kids.forEach((kid) => { s += `${pad}  <div ${ctx.attr}="absolute left-[${r0(kid.x - n.x)}px] top-[${r0(kid.y - n.y)}px]">\n` + twNode(kid, ctx, depth + 2, 0) + `${pad}  </div>\n`; });
      return s + `${pad}</div>\n`;
    }
    const dir = n.k === "col" ? "flex-col" : "flex-row";
    let s = `${pad}<div ${ctx.attr}="relative flex ${dir} shrink-0 w-[${w}px] h-[${h}px]${ml > 0 ? ` ml-[${r0(ml)}px]` : ""}">\n`;
    let cursor = n.k === "col" ? n.y : n.x;
    n.kids.forEach((kid) => {
      const start = n.k === "col" ? kid.y : kid.x, end = n.k === "col" ? kid.y + kid.h : kid.x + kid.w;
      const gap = start - cursor;
      if (gap > 0.5) s += `${pad}  <div ${ctx.attr}="shrink-0 ${n.k === "col" ? `h-[${r0(gap)}px]` : `w-[${r0(gap)}px]`}"></div>\n`;
      s += twNode(kid, ctx, depth + 1, n.k === "col" ? kid.x - n.x : 0) ;
      cursor = end;
    });
    return s + `${pad}</div>\n`;
  }
  function twScreen(sc, ctx) {
    const L = screenItems(sc);
    const bg = L.fr && typeof L.fr.fill === "string" && /^#[0-9a-f]{6}$/i.test(L.fr.fill) ? L.fr.fill.toLowerCase() : null;
    const root = L.items.length ? buildLayout(L.items) : null;
    const W = r0(L.box.w), H = r0(L.box.h);
    let body = `  <div ${ctx.attr}="relative overflow-hidden shrink-0 w-[${W}px] h-[${H}px]${bg ? (ctx.tokens.color.get(bg) ? ` bg-${ctx.tokens.color.get(bg)}` : ` bg-[${bg}]`) : " bg-white"}">\n`;
    if (root) body += `    <div ${ctx.attr}="absolute left-[${r0(root.x - L.box.x)}px] top-[${r0(root.y - L.box.y)}px]">\n` + twNode(root, ctx, 3, 0) + `    </div>\n`;
    return body + `  </div>\n`;
  }
  // ---- Jetpack Compose ----
  const kHex = (c) => "0xFF" + c.slice(1).toUpperCase();
  function ktStr(s) { return JSON.stringify(String(s)).replace(/\$/g, "\\$"); }
  function cLeaf(n, ml) {
    const o = n.it.o, kind = kindOf(o), w = r0(n.w), h = r0(n.h);
    let mod = `Modifier${ml > 0 ? `.padding(start = ${r0(ml)}.dp)` : ""}.size(${w}.dp, ${h}.dp)`;
    if (kind === "text") {
      const fs = o.fontSize ? Math.round(o.fontSize) : 16;
      const col = typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? kHex(o.color.toLowerCase()) : "0xFF000000";
      return `Text(text = ${ktStr(o.text || "")}, fontSize = ${fs}.sp, color = Color(${col}), modifier = ${mod})`;
    }
    if (kind === "vector") return `Box(${mod}) { /* drawable: assets/${fileBase(labelOf(o)) + "-" + o.id}.svg (import as a vector drawable) */ }`;
    if (kind === "image") return `Box(${mod}.background(Color(0xFFE2E8F0))) { /* image: add the picture as a drawable */ }`;
    const fill = typeof o.fill === "string" && /^#[0-9a-f]{6}$/i.test(o.fill) ? kHex(o.fill.toLowerCase()) : "0x00000000";
    const shape = o.type === "ellipse" ? "CircleShape" : (o.type === "rect" && o.rx ? `RoundedCornerShape(${Math.round(o.rx)}.dp)` : "RectangleShape");
    return `Box(${mod}.background(Color(${fill}), ${shape}))`;
  }
  function cNode(n, depth, ml) {
    const pad = "    ".repeat(depth);
    if (n.k === "leaf") return pad + cLeaf(n, ml) + "\n";
    const w = r0(n.w), h = r0(n.h);
    const mlMod = ml > 0 ? `.padding(start = ${r0(ml)}.dp)` : "";
    if (n.k === "abs") {
      let s = `${pad}Box(Modifier${mlMod}.size(${w}.dp, ${h}.dp)) {\n`;
      n.kids.forEach((kid) => { s += `${pad}    Box(Modifier.offset(${r0(kid.x - n.x)}.dp, ${r0(kid.y - n.y)}.dp)) {\n` + cNode(kid, depth + 2, 0) + `${pad}    }\n`; });
      return s + `${pad}}\n`;
    }
    const kind = n.k === "col" ? "Column" : "Row";
    let s = `${pad}${kind}(Modifier${mlMod}.size(${w}.dp, ${h}.dp)) {\n`;
    let cursor = n.k === "col" ? n.y : n.x;
    n.kids.forEach((kid) => {
      const start = n.k === "col" ? kid.y : kid.x, end = n.k === "col" ? kid.y + kid.h : kid.x + kid.w;
      const gap = start - cursor;
      if (gap > 0.5) s += `${pad}    Spacer(Modifier.${n.k === "col" ? `height(${r0(gap)}.dp)` : `width(${r0(gap)}.dp)`})\n`;
      s += cNode(kid, depth + 1, n.k === "col" ? kid.x - n.x : kid.y - n.y);
      cursor = end;
    });
    return s + `${pad}}\n`;
  }
  function composeScreen(sc, name) {
    const L = screenItems(sc);
    const bg = L.fr && typeof L.fr.fill === "string" && /^#[0-9a-f]{6}$/i.test(L.fr.fill) ? kHex(L.fr.fill.toLowerCase()) : "0xFFFFFFFF";
    const root = L.items.length ? buildLayout(L.items) : null;
    let s = `@Composable\nfun ${name}() {\n    Box(Modifier.size(${r0(L.box.w)}.dp, ${r0(L.box.h)}.dp).background(Color(${bg}))) {\n`;
    if (root) s += `        Box(Modifier.offset(${r0(root.x - L.box.x)}.dp, ${r0(root.y - L.box.y)}.dp)) {\n` + cNode(root, 3, 0) + `        }\n`;
    return s + `    }\n}\n`;
  }
  function identOf(s, i) { const id = (s || "").replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(""); return (/^[A-Za-z]/.test(id) ? id : "Screen" + id) || "Screen" + (i + 1); }
  function codeTokens() { return tokenNames(); }
  function tailwindFiles() {
    const ctx0 = { tokens: codeTokens(), assets: new Map() };
    const assetName = (o) => { if (!ctx0.assets.has(o.id)) ctx0.assets.set(o.id, fileBase(labelOf(o)) + "-" + o.id); return ctx0.assets.get(o.id); };
    const T = collectTokens();
    const mk = (attr, jsx) => ({ attr, text: (t) => (jsx ? `{${ktStr(t)}}` : String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;")), assetName, tokens: ctx0.tokens });
    const screens = state.screens.filter((sc) => sc.objects.length);
    const htmlBody = screens.map((sc, i) => `<section id="${identOf(sc.name, i)}" class="screen${i ? " hidden" : ""}">\n${twScreen(sc, mk("class", false))}</section>`).join("\n");
    const jsxBody = screens.map((sc, i) => `export function ${identOf(sc.name, i)}() {\n  return (\n${twScreen(sc, mk("className", true))}  );\n}\n`).join("\n");
    const cfg = tailwindConfigJS(T);
    const index = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(currentName)}</title>\n  <script src="https://cdn.tailwindcss.com"></script>\n  <script>tailwind.config = ${JSON.stringify(tailwindThemeObj(T))};</script>\n</head>\n<body class="min-h-screen bg-slate-100 flex items-center justify-center">\n${htmlBody}\n</body>\n</html>\n`;
    const files = [
      { name: "index.html", data: new TextEncoder().encode(index) },
      { name: "Screens.jsx", data: new TextEncoder().encode(`// Generated by Ray UI. Tailwind classes; layout inferred from the design.\n\n${jsxBody}`) },
      { name: "tailwind.config.js", data: new TextEncoder().encode(cfg) },
    ];
    const assetDone = new Set();
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      if (!["icon", "poly", "ellipse", "arc"].includes(o.type) || assetDone.has(o.id)) return;
      assetDone.add(o.id);
      files.push({ name: "assets/" + assetName(o) + ".svg", data: new TextEncoder().encode(imageSVG(elementTarget(o))) });
    }));
    return files;
  }
  function tailwindThemeObj(T) {
    const m = (arr) => Object.fromEntries(arr.map((x) => [x.name, x.value]));
    return { content: ["./Screens.jsx"], theme: { extend: { colors: m(T.colors), borderRadius: m(T.radii), fontSize: m(T.sizes) } } };
  }
  function tailwindConfigJS(T) {
    const tw = `/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  content: ['./index.html', './Screens.jsx'],\n  theme: {\n    extend: {\n` +
      `      colors: {\n${T.colors.map((x) => `      '${x.name}': '${x.value}'`).join(",\n")}\n      },\n` +
      `      borderRadius: {\n${T.radii.map((x) => `      '${x.name}': '${x.value}'`).join(",\n")}\n      },\n` +
      `      fontSize: {\n${T.sizes.map((x) => `      '${x.name}': '${x.value}'`).join(",\n")}\n      }\n    }\n  }\n};\n`;
    return tw;
  }
  function composeFiles() {
    const T = collectTokens();
    const colors = T.colors.map((c) => `    val ${c.name.replace(/-(\w)/g, (m, c2) => c2.toUpperCase())} = Color(${kHex(c.value)})`).join("\n");
    const screens = state.screens.filter((sc) => sc.objects.length);
    const head = `package com.example.rayui.screens\n\nimport androidx.compose.foundation.background\nimport androidx.compose.foundation.layout.Box\nimport androidx.compose.foundation.layout.Column\nimport androidx.compose.foundation.layout.Row\nimport androidx.compose.foundation.layout.Spacer\nimport androidx.compose.foundation.layout.offset\nimport androidx.compose.foundation.layout.padding\nimport androidx.compose.foundation.layout.size\nimport androidx.compose.foundation.layout.width\nimport androidx.compose.foundation.layout.height\nimport androidx.compose.foundation.shape.CircleShape\nimport androidx.compose.foundation.shape.RectangleShape\nimport androidx.compose.foundation.shape.RoundedCornerShape\nimport androidx.compose.material3.Text\nimport androidx.compose.runtime.Composable\nimport androidx.compose.ui.Modifier\nimport androidx.compose.ui.graphics.Color\nimport androidx.compose.ui.unit.dp\nimport androidx.compose.ui.unit.sp\n\n// Generated by Ray UI. Each screen is one composable; sizes are in dp (1 px = 1 dp).\n`;
    const src = head + screens.map((sc, i) => composeScreen(sc, identOf(sc.name, i))).join("\n");
    const colorsKt = `package com.example.rayui.screens\n\nimport androidx.compose.ui.graphics.Color\n\n// Colours used in the design (named by how often they appear).\nobject RayColors {\n${colors}\n}\n`;
    const files = [{ name: "Screens.kt", data: new TextEncoder().encode(src) }, { name: "Colors.kt", data: new TextEncoder().encode(colorsKt) }];
    const done = new Set();
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      if (!["icon", "poly", "ellipse", "arc"].includes(o.type) || done.has(o.id)) return;
      done.add(o.id);
      const nm = fileBase(labelOf(o)) + "-" + o.id;
      files.push({ name: "assets/" + nm + ".svg", data: new TextEncoder().encode(imageSVG(elementTarget(o))) });
    }));
    return files;
  }
  // ---------- Flutter (Dart) ----------
  const dStr = (s) => "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\$/g, "\\$").replace(/\n/g, "\\n") + "'";
  const dHex = (c) => "0xFF" + c.slice(1).toUpperCase();
  function fLeaf(n, sid) {
    const o = n.it.o, kind = kindOf(o), w = r0(n.w), h = r0(n.h);
    if (kind === "text") {
      const fs = o.fontSize ? Math.round(o.fontSize) : 16;
      const col = typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? dHex(o.color.toLowerCase()) : "0xFF000000";
      return `SizedBox(width: ${w}, height: ${h}, child: Text(${dStr(o.text || "")}, style: TextStyle(fontSize: ${fs}, color: Color(${col}))))`;
    }
    if (kind === "vector") return `SizedBox(width: ${w}, height: ${h}, child: SvgPicture.asset('assets/${fileBase(labelOf(o)) + "-" + o.id}.svg', width: ${w}, height: ${h}))`;
    if (kind === "image") return `SizedBox(width: ${w}, height: ${h}, child: ColoredBox(color: Color(0xFFE2E8F0))) /* add the picture here */`;
    const fill = typeof o.fill === "string" && /^#[0-9a-f]{6}$/i.test(o.fill) ? dHex(o.fill.toLowerCase()) : "0x00000000";
    const deco = o.type === "ellipse" ? `BoxDecoration(color: Color(${fill}), shape: BoxShape.circle)`
      : (o.type === "rect" && o.rx ? `BoxDecoration(color: Color(${fill}), borderRadius: BorderRadius.circular(${Math.round(o.rx)}))` : `BoxDecoration(color: Color(${fill}))`);
    return `Container(width: ${w}, height: ${h}, decoration: ${deco})`;
  }
  function fNode(n, depth) {
    const pad = "  ".repeat(depth);
    if (n.k === "leaf") return pad + fLeaf(n) + ",\n";
    const w = r0(n.w), h = r0(n.h);
    if (n.k === "abs") {
      let s = `${pad}SizedBox(width: ${w}, height: ${h}, child: Stack(clipBehavior: Clip.none, children: [\n`;
      n.kids.forEach((kid) => { s += `${pad}  Positioned(left: ${r0(kid.x - n.x)}, top: ${r0(kid.y - n.y)}, child: \n` + fNode(kid, depth + 2) + `${pad}  ),\n`; });
      return s + `${pad}]))` + ",\n";
    }
    const isCol = n.k === "col";
    let s = `${pad}SizedBox(width: ${w}, height: ${h}, child: ${isCol ? "Column" : "Row"}(crossAxisAlignment: CrossAxisAlignment.start, children: [\n`;
    let cursor = isCol ? n.y : n.x;
    n.kids.forEach((kid) => {
      const start = isCol ? kid.y : kid.x, end = isCol ? kid.y + kid.h : kid.x + kid.w;
      const gap = start - cursor;
      if (gap > 0.5) s += `${pad}  SizedBox(${isCol ? `height: ${r0(gap)}` : `width: ${r0(gap)}`}),\n`;
      s += fNode(kid, depth + 1);
      cursor = end;
    });
    return s + `${pad}]))` + ",\n";
  }
  function flutterFiles() {
    const T = collectTokens();
    const screens = state.screens.filter((sc) => sc.objects.length);
    const names = screens.map((sc, i) => identOf(sc.name, i));
    const widgets = screens.map((sc, i) => {
      const L = screenItems(sc);
      const bg = L.fr && typeof L.fr.fill === "string" && /^#[0-9a-f]{6}$/i.test(L.fr.fill) ? dHex(L.fr.fill.toLowerCase()) : "0xFFFFFFFF";
      const root = L.items.length ? buildLayout(L.items) : null;
      let body = `    return SizedBox(width: ${r0(L.box.w)}, height: ${r0(L.box.h)}, child: ColoredBox(color: Color(${bg}), child: Stack(clipBehavior: Clip.hardEdge, children: [\n`;
      if (root) body += `      Positioned(left: ${r0(root.x - L.box.x)}, top: ${r0(root.y - L.box.y)}, child: \n` + fNode(root, 4) + `      ),\n`;
      body += `    ])));`;
      return `class ${names[i]} extends StatelessWidget {\n  const ${names[i]}({super.key});\n\n  @override\n  Widget build(BuildContext context) {\n${body}\n  }\n}\n`;
    }).join("\n");
    const screensDart = `// Generated by Ray UI. One widget per screen; sizes are logical pixels.\nimport 'package:flutter/material.dart';\nimport 'package:flutter_svg/flutter_svg.dart';\n\n${widgets}`;
    const colors = T.colors.map((c) => `  static const ${c.name.replace(/-(\w)/g, (m, c2) => c2.toUpperCase())} = Color(${dHex(c.value)});`).join("\n");
    const themeDart = `import 'package:flutter/material.dart';\n\n// Colours used in the design (named by how often they appear).\nclass RayColors {\n${colors}\n}\n`;
    const mainDart = `import 'package:flutter/material.dart';\nimport 'screens.dart';\n\nvoid main() => runApp(const RayApp());\n\nclass RayApp extends StatelessWidget {\n  const RayApp({super.key});\n\n  @override\n  Widget build(BuildContext context) {\n    return MaterialApp(\n      debugShowCheckedModeBanner: false,\n      home: Scaffold(\n        body: SingleChildScrollView(\n          scrollDirection: Axis.horizontal,\n          child: Row(children: [${names.map((n) => `${n}()`).join(", ")}]),\n        ),\n      ),\n    );\n  }\n}\n`;
    const pubspec = `name: ${(fileBase(currentName) || "rayui_app").replace(/[^a-z0-9_]/g, "_").toLowerCase() || "rayui_app"}\ndescription: Generated by Ray UI.\npublish_to: none\nversion: 1.0.0\n\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n\ndependencies:\n  flutter:\n    sdk: flutter\n  flutter_svg: ^2.0.10\n\nflutter:\n  assets:\n    - assets/\n`;
    const readme = `Flutter project from Ray UI\n\nUse it:\n1. Copy lib/ into a Flutter project (flutter create my_app), replacing lib/main.dart.\n2. Add the SVG assets: copy assets/ into the project and keep the flutter: assets: entry from pubspec.yaml.\n3. flutter pub get, then flutter run.\n\nThe layout is inferred from the design positions (rows, columns and a stacked fallback).\nNot compiled here: check and fix small issues on first build.\n`;
    const files = [
      { name: "lib/screens.dart", data: new TextEncoder().encode(screensDart) },
      { name: "lib/theme.dart", data: new TextEncoder().encode(themeDart) },
      { name: "lib/main.dart", data: new TextEncoder().encode(mainDart) },
      { name: "pubspec.yaml", data: new TextEncoder().encode(pubspec) },
      { name: "README.txt", data: new TextEncoder().encode(readme) },
    ];
    const done = new Set();
    state.screens.forEach((sc) => sc.objects.forEach((o) => {
      if (!["icon", "poly", "ellipse", "arc"].includes(o.type) || done.has(o.id)) return;
      done.add(o.id);
      files.push({ name: "assets/" + fileBase(labelOf(o)) + "-" + o.id + ".svg", data: new TextEncoder().encode(imageSVG(elementTarget(o))) });
    }));
    return files;
  }
  const PROJECT_KINDS = {
    flutter: "Flutter project ZIP: lib/ (screens, theme, main), pubspec.yaml, SVG assets",
    tailwind: "Tailwind project ZIP: index.html, Screens.jsx, tailwind.config.js, SVG assets",
    compose: "Jetpack Compose ZIP: Screens.kt, Colors.kt, SVG assets",
    pdf: "PDF: one page per screen",
    page: "One HTML file (CSS and JS inside)",
    css: "CSS file only",
    js: "JavaScript file only",
    web: "Web project ZIP: index.html, styles.css, script.js and SVG assets",
    tokens: "Design tokens ZIP: variables.css, tailwind.config.js, tokens.json",
  };
  async function projectDownload() {
    const kind = document.getElementById("projFormat").value, msg = document.getElementById("projMsg");
    const html = buildPageHTML(), sp = splitPage(html), base = fileBase(currentName);
    if (!(await confirmDownload())) return;
    if (kind === "page") saveBlob("index.html", new Blob([html], { type: "text/html" }));
    else if (kind === "css") saveBlob("styles.css", new Blob([sp.css], { type: "text/css" }));
    else if (kind === "js") saveBlob("script.js", new Blob([sp.js], { type: "text/javascript" }));
    else if (kind === "web") saveBlob(base + "-web.zip", makeZip([
      { name: "index.html", data: new TextEncoder().encode(sp.index) }, { name: "styles.css", data: new TextEncoder().encode(sp.css) },
      { name: "script.js", data: new TextEncoder().encode(sp.js) }, ...assetFiles()]));
    else if (kind === "tokens") saveBlob(base + "-tokens.zip", makeZip(tokenFiles(collectTokens())));
    else if (kind === "tailwind") saveBlob(base + "-tailwind.zip", makeZip(tailwindFiles()));
    else if (kind === "compose") saveBlob(base + "-compose.zip", makeZip(composeFiles()));
    else if (kind === "flutter") saveBlob(base + "-flutter.zip", makeZip(flutterFiles()));
    else if (kind === "pdf") { msg.textContent = "Making PDF…"; saveBlob(base + ".pdf", makePDF(await pdfPages())); }
    msg.textContent = "Saved " + (kind === "page" ? "index.html" : PROJECT_KINDS[kind].split(":")[0]) + ".";
  }

  function exportNode(o, ox, oy) {
    const b = bbox(o);
    const pos = `left:${b.x - ox}px;top:${b.y - oy}px;width:${Math.max(1, b.w)}px;height:${Math.max(1, b.h)}px;${o.rot ? `rotate:${o.rot}deg;` : ""}${blendCSS(o)}${o.opacity < 1 ? `opacity:${o.opacity};` : ""}${animCSS(o)}${filterCSS(o) ? `filter:${filterCSS(o)};` : ""}${fxExportCSS(o, b)}`;
    if (o.type === "image") {
      const c = o.crop;
      if (c) return `<div style="${pos}overflow:hidden;border-radius:${o.rx || 0}px"><img src="${o.src}" alt="" style="position:absolute;left:${-c.x / c.w * 100}%;top:${-c.y / c.h * 100}%;width:${100 / c.w}%;height:${100 / c.h}%"></div>`;
      const mz = macroOf(o);
      if (mz) return `<div style="${pos}overflow:hidden;border-radius:${o.rx || 0}px"><img src="${o.src}" alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill;transform:scale(${(1 + mz / 100 * 1.5).toFixed(3)})"></div>`;
      return `<img src="${o.src}" alt="" style="${pos}object-fit:fill;border-radius:${o.rx || 0}px">`;
    }
    if (o.type === "icon") return `<svg style="${pos}" viewBox="0 0 256 256" fill="${esc(o.fill || "#17191d")}" role="img" aria-label="${esc((o.name || "icon").replace(/-/g, " "))}">${safeIcon(o.svg)}</svg>`;
    if (o.type === "model") {
      const data = modelStore.get(o.mid);
      const img = `<img src="${o.poster || ""}" alt="" style="width:100%;height:100%;object-fit:contain">`;
      if (!data) return `<div style="${pos}border-radius:${o.rx || 0}px;overflow:hidden">${img}</div>`;
      const bg = o.bg3d ? `background:${o.bg3d};` : "";
      return `<model-viewer src="${data}" alt="3D model" camera-orbit="${Math.round(o.yaw || 0)}deg ${Math.round(90 - (o.pitch == null ? 15 : o.pitch))}deg ${Math.round(100 / (o.zoom3d || 1))}%" ` +
        `exposure="${o.light == null ? 1 : o.light}" shadow-intensity="0"${o.interact === false ? "" : " camera-controls"}${o.spin ? " auto-rotate" : ""} ` +
        `style="${pos}${bg}border-radius:${o.rx || 0}px;overflow:hidden;--poster-color:transparent">${img.replace("<img ", '<img slot="poster" ')}</model-viewer>`;
    }
    if (o.type === "arc") {
      const stroke = o.strokeWidth ? ` stroke="${o.stroke}" stroke-width="${o.strokeWidth}"${dashAttr(o)}` : "";
      const paint = o.hot ? ' fill="transparent"' : o.paint === "outline" ? ` fill="none" stroke="${fillRef(o)}" stroke-width="${o.ow || 3}"` : ` fill="${fillRef(o)}"${fillOp(o)}${stroke}`;
      return `<svg style="${pos}overflow:visible" viewBox="${b.x} ${b.y} ${Math.max(1, b.w)} ${Math.max(1, b.h)}">${gradDef(o)}<path d="${arcD(o)}"${paint}/></svg>`;
    }
    if (o.type === "chart") return `<svg style="${pos}overflow:visible" viewBox="0 0 ${o.w} ${o.h}">${chartBody(o, 0, 0)}</svg>`;
    if (o.type === "el") return exportEl(o, pos);
    if (o.type === "ellipse" && !o.hot && (isEllPie(o) || (o.ratio || 0) > 0.005)) {
      const d = isEllPie(o) ? arcD(ellAsArc(o), -o.x, -o.y) : ringD(o, -o.x, -o.y);
      return `<div style="${pos}background:${bgOf(o)};clip-path:path(evenodd,'${d}')"></div>`;
    }
    if (o.type === "rect" || o.type === "ellipse") {
      const rad = o.type === "ellipse" ? "50%" : `${o.rx || 0}px`;
      if (o.hot) return `<div style="${pos}border-radius:${rad};cursor:pointer;-webkit-tap-highlight-color:transparent"></div>`;
      if (o.paint === "glass") return `<div style="${pos}border-radius:${rad};box-sizing:border-box;${glassCSS(o)}"></div>`;
      if (o.paint === "outline") return `<div style="${pos}background:transparent;border-radius:${rad};border:${o.ow || 3}px solid ${esc(o.fill)};box-sizing:border-box"></div>`;
      const border = o.strokeWidth ? `border:${o.strokeWidth}px ${bstyle(o)} ${o.stroke};` : "";
      return `<div style="${pos}background:${bgOf(o)};border-radius:${rad};${border}box-sizing:border-box"></div>`;
    }
    if (o.type === "text") {
      return `<div style="${pos}font-size:${o.size}px;line-height:1.2;${textCSS(o)}font-family:${o.font || FONTS[0][1]};white-space:pre-wrap">${esc(o.text)}</div>`;
    }
    if (o.type === "poly") {
      const pts = o.points.map((p) => `${p.x},${p.y}`).join(" ");
      if (o.paint === "glass" && !o.hot) return `<div style="${pos}${polyClip(o, b)}${glassCSS(o)}"></div>`;
      const stroke = o.strokeWidth ? ` stroke="${o.stroke}" stroke-width="${o.strokeWidth}"${dashAttr(o)}` : "";
      return `<svg style="${pos}overflow:visible" viewBox="${b.x} ${b.y} ${Math.max(1, b.w)} ${Math.max(1, b.h)}">${gradDef(o)}<path d="${roundPath(o.points, o.rx || 0)}"${o.hot ? ' fill="transparent" pointer-events="all"' : o.paint === "outline" ? ` fill="none" stroke="${fillRef(o)}" stroke-width="${o.ow || 3}"` : ` fill="${fillRef(o)}"${fillOp(o)}${stroke}`}/></svg>`;
    }
    return "";
  }

  function tagNode(html, o) {
    const attrs = ` id="e${o.id}"` + (o.startHidden ? ` class="uf-h"` : "") + (o.name ? ` data-nm="${esc(o.name)}"` : "") +
      (hasMotion(o) ? ` data-play="${motionRunCSS(o)}" data-dur="${playsForever(o.motion) ? 0 : o.motion.dur + (o.motion.delay || 0)}"` : "") +
      (o.triggers && o.triggers.length ? ` data-tr="${esc(JSON.stringify(o.triggers))}"` : "") +
      (scrubSpec(o) ? ` data-scrub="${esc(JSON.stringify(scrubSpec(o)))}"` : "");
    return html.replace(/^<([a-zA-Z][a-zA-Z0-9-]*)/, (m, t) => `<${t}${attrs}`);
  }

  // One screen. The section is the device size; its content can scroll inside it.
  function screenMarkup(scr, on) {
    const objs = scr.objects;
    fxScope = objs;
    const fr = objs.find((o) => o.type === "frame");
    const items = objs.filter((o) => o.type !== "frame");
    let minX = 0, minY = 0, W = 390, H = 844, bg = "#ffffff";
    if (fr) { minX = fr.x; minY = fr.y; W = Math.ceil(fr.w); H = Math.ceil(fr.h); bg = fr.fill; }
    else if (items.length) {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (const o of items) { const b = rbox(o); x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h); }
      minX = x1; minY = y1; W = Math.ceil(x2 - x1); H = Math.ceil(y2 - y1); bg = "transparent";
    }
    const viewH = fr ? (fr.viewH || fr.h) : H;
    const roots = items.filter(o => !o.parentId);
    const nodes = roots.map(o => {
      if (o.type !== "group") return tagNode(exportNode(o, minX, minY), o);
      const vw = Math.max(1, o.viewW || o.w), vh = Math.max(1, o.viewH || o.h);
      const kids = items.filter(q => q.parentId === o.id).map(q => tagNode(exportNode(q, o.x, o.y), q)).join("\n");
      const overflowX = (o.direction || "both") === "vertical" ? "hidden" : "auto";
      const overflowY = (o.direction || "both") === "horizontal" ? "hidden" : "auto";
      return `<div id="e${o.id}" class="uf-scroll-group" style="position:absolute;left:${o.x-minX}px;top:${o.y-minY}px;width:${vw}px;height:${vh}px;overflow-x:${overflowX};overflow-y:${overflowY};overscroll-behavior:contain;scrollbar-width:none;">` +
        `<div style="position:relative;width:${Math.max(o.w,vw)}px;height:${Math.max(o.h,vh)}px">${kids}</div></div>`;
    }).join("\n    ");
    const defs = items.map(filterDef).join("");
    const defsHtml = defs ? `<svg width="0" height="0" style="position:absolute"><defs>${defs}</defs></svg>` : "";
    const frTr = fr && (fr.triggers || []).length ? ` data-tr="${esc(JSON.stringify(fr.triggers))}"` : "";
    return `<section class="uf-screen${on ? " on" : ""}" id="sc${scr.id}"${frTr} style="width:${W}px;height:${viewH}px;background:${bg}">` +
      `<div class="uf-inner" style="position:relative;width:${W}px;height:${H}px">\n    ${nodes}\n    ${defsHtml}\n  </div></section>`;
  }

  function buildPageHTML() {
    syncActive();
    const all = state.screens.flatMap((sc) => sc.objects);
    const secs = state.screens.map((sc, i) => screenMarkup(sc, i === 0)).join("\n  ");
    fxScope = null;
    const motion = motionCSS(all) + zBaseCSS();
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(currentName)}</title>
  <style>
    body { margin: 0; min-height: 100vh; background: #e9e7f3; display: flex; align-items: center; justify-content: center; font-family: system-ui, sans-serif; }
    .uf-screen { position: relative; display: none; overflow-x: hidden; overflow-y: auto; scrollbar-width: none; box-shadow: 0 10px 40px rgba(0,0,0,.15); }
    .uf-screen::-webkit-scrollbar { display: none; }
    .uf-screen.on { display: block; }
    #uf-stage { position: relative; }
    .uf-tx { position: absolute !important; left: 0; top: 0; }
    .uf-ovl { position: absolute; left: 0; top: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); z-index: 5; }
    .uf-ovl > .uf-screen { display: block; }
    .uf-inner > * { position: absolute; }
    .uf-h { display: none !important; }
    .uf-fade { animation: ufFade .35s ease; }
    .uf-slide-left { animation: ufSL .35s ease; }
    .uf-slide-up { animation: ufSU .35s ease; }
    @keyframes ufFade { from { opacity: 0 } to { opacity: 1 } }
    @keyframes ufSL { from { transform: translateX(40px); opacity: 0 } to { transform: none; opacity: 1 } }
    @keyframes ufSU { from { transform: translateY(40px); opacity: 0 } to { transform: none; opacity: 1 } }
    ${KEYFRAMES}
    ${UF_EL_CSS}
    ${motion}
  </style>
${fontLink(all)}${all.some((q) => q.type === "model") ? '  <script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"></script>\n' : ""}</head>
<body>
  <div id="uf-stage">${secs}</div>
  <script>
  (function () {
    var busy = false;
    function flowN(b) {
      var t = b.tr === undefined ? 'none' : b.tr, d = b.dir || 'left';
      if (t === 'fade') t = 'dissolve';
      else if (t === 'slide-left') { t = 'push'; d = 'left'; }
      else if (t === 'slide-up') { t = 'push'; d = 'up'; }
      return { tr: t, dir: d, ms: b.ms == null ? 300 : Math.max(0, Math.min(3000, +b.ms || 0)), ease: b.ease || 'ease-out', reset: b.reset !== false, smart: !!b.smart };
    }
    function relBox(el, sec) {
      var a = el.getBoundingClientRect(), s = sec.getBoundingClientRect();
      return { x: a.left - s.left, y: a.top - s.top, w: a.width, h: a.height };
    }
    var navStack = [], overlays = [];
    function closeOverlays() { overlays.forEach(function (o) { o.w.parentNode && o.w.parentNode.removeChild(o.w); }); overlays = []; }
    function go(sid, fl, back) {
      var t = document.getElementById('sc' + sid);
      var cur = document.querySelector('.uf-screen.on');
      if (!t || busy || t === cur) return;
      if (!back && cur) navStack.push(cur.id.slice(2));
      closeOverlays();
      if (cur) cur.setAttribute('data-sy', String(cur.scrollTop));
      var keep = fl.reset ? 0 : (+t.getAttribute('data-sy') || 0);
      if (!cur || fl.tr === 'none' || !fl.ms || !t.animate || !cur.animate) {
        if (cur) cur.classList.remove('on');
        t.classList.add('on');
        t.scrollTop = keep;
        runLoad(t);
        return;
      }
      busy = true;
      if (fl.smart) fl.tr = 'dissolve';
      var stage = document.getElementById('uf-stage');
      var W = parseFloat(t.style.width) || t.offsetWidth, H = parseFloat(t.style.height) || t.offsetHeight;
      stage.style.width = W + 'px'; stage.style.height = H + 'px';
      t.classList.add('on', 'uf-tx'); cur.classList.add('uf-tx');
      t.style.zIndex = '2'; cur.style.zIndex = '1';
      t.scrollTop = keep;
      var dx = fl.dir === 'left' ? W : fl.dir === 'right' ? -W : 0;
      var dy = fl.dir === 'up' ? H : fl.dir === 'down' ? -H : 0;
      var opts = { duration: fl.ms, easing: fl.ease, fill: 'none' };
      var first;
      if (fl.tr === 'dissolve') {
        first = t.animate([{ opacity: 0 }, { opacity: 1 }], opts);
        cur.animate([{ opacity: 1 }, { opacity: 0 }], opts);
      } else {
        first = t.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0px,0px)' }], opts);
        if (fl.tr === 'slide') cur.animate([{ transform: 'translate(0px,0px)' }, { transform: 'translate(' + (-dx) + 'px,' + (-dy) + 'px)' }], opts);
      }
      // Smart animate: elements with the same data-nm on both screens glide from their old place.
      var oldEls = [];
      if (fl.smart) {
        var oldMap = {};
        cur.querySelectorAll('[data-nm]').forEach(function (e) { var k = e.getAttribute('data-nm'); if (!(k in oldMap)) oldMap[k] = e; });
        oldEls = Object.keys(oldMap).map(function (k) { return oldMap[k]; });
        t.querySelectorAll('[data-nm]').forEach(function (ne) {
          var oe = oldMap[ne.getAttribute('data-nm')];
          if (!oe) return;
          var o = relBox(oe, cur), n = relBox(ne, t);
          if (!o.w || !n.w || !o.h || !n.h) return;
          oe.style.visibility = 'hidden';
          ne.animate([{ transform: 'translate(' + (o.x - n.x) + 'px,' + (o.y - n.y) + 'px) scale(' + (o.w / n.w) + ',' + (o.h / n.h) + ')', transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], opts);
        });
      }
      first.onfinish = function () {
        cur.classList.remove('on', 'uf-tx');
        t.classList.remove('uf-tx');
        t.style.zIndex = ''; cur.style.zIndex = '';
        stage.style.width = ''; stage.style.height = '';
        oldEls.forEach(function (e) { e.style.visibility = ''; });
        busy = false;
        runLoad(t);
      };
    }
    function runLoad(scr) {
      if (scr._ufl) seq(scr._ufl, 0);
      var ns = scr.querySelectorAll('[data-tr]');
      for (var i = 0; i < ns.length; i++) if (ns[i]._ufl) seq(ns[i]._ufl, 0);
    }
    function goBack() {
      var prev = navStack.pop();
      if (prev == null) return;
      go(prev, { tr: 'none', ms: 0, reset: true }, true);
    }
    // A pop-up screen: a copy of the screen on a dimmed layer above the current one.
    function openOverlay(sid) {
      var sec = document.getElementById('sc' + sid);
      if (!sec) return;
      for (var i = 0; i < overlays.length; i++) if (overlays[i].sid === String(sid)) return;
      var w = document.createElement('div');
      w.className = 'uf-ovl';
      var c = sec.cloneNode(true);
      c.removeAttribute('id');
      c.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
      c.classList.add('on');
      w.appendChild(c);
      document.getElementById('uf-stage').appendChild(w);
      overlays.push({ sid: String(sid), w: w, el: c });
      if (c.hasAttribute('data-tr')) bind(c);
      c.querySelectorAll('[data-tr]').forEach(function (n) { bind(n); });
      runLoad(c);
    }
    function closeOverlay() {
      var o = overlays.pop();
      if (o && o.w.parentNode) o.w.parentNode.removeChild(o.w);
    }
    function run(b) {
      if (b.act === 'goto') return go(b.target, flowN(b));
      if (b.act === 'back') return goBack();
      if (b.act === 'overlay') return openOverlay(b.target);
      if (b.act === 'close') return closeOverlay();
      var el = document.getElementById('e' + b.target);
      if (!el) return;
      if (b.act === 'show') el.classList.remove('uf-h');
      else if (b.act === 'hide') el.classList.add('uf-h');
      else if (b.act === 'toggle') el.classList.toggle('uf-h');
    }
    function play(id) {
      var el = document.getElementById('e' + id);
      var css = el && el.getAttribute('data-play');
      if (!css) return 0;
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = css;
      return (parseFloat(el.getAttribute('data-dur')) || 0) * 1000;
    }
    function seq(list, i) {
      for (; i < list.length; i++) {
        var b = list[i];
        if (b.act === 'wait') { (function (n) { setTimeout(function () { seq(list, n); }, Math.max(0, +b.secs || 0) * 1000); })(i + 1); return; }
        if (b.act === 'play') {
          var ms = play(b.target);
          if (b.await && ms > 0) { (function (n) { setTimeout(function () { seq(list, n); }, ms); })(i + 1); return; }
          continue;
        }
        run(b);
        if (b.act === 'goto') return;
      }
    }
    // Wires up a node's tap, hover, load and swipe triggers (also used for overlay copies).
    function bind(el) {
      var list = JSON.parse(el.getAttribute('data-tr'));
      var isSwipe = function (b) { return (b.on || '').indexOf('swipe') === 0; };
      var click = list.filter(function (b) { return b.on !== 'hover' && b.on !== 'load' && b.on !== 'scroll' && b.on !== 'drag' && !isSwipe(b); });
      var load = list.filter(function (b) { return b.on === 'load'; });
      if (load.length) el._ufl = load;
      var hover = list.filter(function (b) { return b.on === 'hover'; });
      var swipes = list.filter(isSwipe);
      if (click.length) el.addEventListener('click', function (e) {
        if (el.classList.contains('uf-screen')) { var inner = e.target.closest('[data-tr]'); if (inner && inner !== el) return; }
        if (click.some(function (b) { return b.act !== 'goto'; })) e.preventDefault();
        seq(click, 0);
      });
      if (hover.length) el.addEventListener('mouseenter', function () { seq(hover, 0); });
      if (swipes.length) {
        // the finger usually ends on another element, so the release is listened for on the whole page
        el.addEventListener('pointerdown', function (e) {
          var sx = e.clientX, sy = e.clientY;
          var up = function (ev) {
            document.removeEventListener('pointerup', up);
            var dx = ev.clientX - sx, dy = ev.clientY - sy;
            if (Math.hypot(dx, dy) < 45) return;
            var dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'swipe-left' : 'swipe-right') : (dy < 0 ? 'swipe-up' : 'swipe-down');
            var hit = swipes.filter(function (b) { return b.on === dir; });
            if (hit.length) seq(hit, 0);
          };
          document.addEventListener('pointerup', up);
        });
      }
    }
    var nodes = document.querySelectorAll('[data-tr]');
    for (var n = 0; n < nodes.length; n++) bind(nodes[n]);
    // Scroll and drag blocks: the same engine as the editor preview.
    var scrubber = (${rayScrubEngine.toString()})();
    var scrubItems = [];
    var scrubNodes = document.querySelectorAll('[data-scrub]');
    for (var q = 0; q < scrubNodes.length; q++) {
      var nd = scrubNodes[q], sp = JSON.parse(nd.getAttribute('data-scrub'));
      scrubItems.push({ key: nd.id, id: Number(nd.id.slice(1)), el: nd, on: sp.on, mode: sp.mode, from: sp.from, to: sp.to, dur: sp.dur, ease: sp.ease, screen: nd.closest('.uf-screen') });
    }
    scrubber.sync(scrubItems);
    scrubItems.forEach(function (it) {
      if (it.on !== 'scroll' || !it.screen) return;
      it.screen.addEventListener('scroll', function () { scrubber.drive(it.key, it.screen.scrollTop); });
      scrubber.drive(it.key, it.screen.scrollTop);
    });
    var firstScreen = document.querySelector('.uf-screen.on');
    if (firstScreen) runLoad(firstScreen);
  })();
  </script>
</body>
</html>
`;
    return html;
  }
  function exportHTML() { showExport(buildPageHTML()); }

  function togglePreview() {
    state.linkFrom = null;
    state.preview = !state.preview;
    seqToken++;
    state.scroll = 0;
    if (state.preview) previewReset();
    state.playState = {};
    if (state.preview) { state.draft = null; drag = null; }
    if (!state.preview) clearModels();
    world.dataset.pv = "0"; // force a rebuild so animations start from the beginning
    render();
    if (state.preview) scrubStart(); else scrubStop();
    if (state.preview) runLoadBlocks();
  }

  const ACTIONS = {
    play: togglePreview,
    undo, redo, delete: deleteSelected, finish: finishPoly,
    group: groupSelected, ungroup: ungroupSelected,
    multiselect: () => { state.multiSelect = !state.multiSelect; if (state.multiSelect) { state.selectedId = null; state.selectedIds = []; } flash(state.multiSelect ? "Multi-select on: tap layer rows to select several." : "Multi-select off."); render(); },
    fit: fitView, save: () => doSave(true), newproj: newProject, home: goHome,
    rename: renameProject,
    namenewsubmit: submitNameDialog,
    namenewcancel: closeNameDialog,
    ngonmake: makeNgon,
    ngoncancel: cancelNgon,
    profile: openProfile,
    renamescreen: renameScreen, dupscreen: dupScreen, delscreen: delScreen,
    screenleft: () => moveScreen(-1), screenright: () => moveScreen(1),
    settings: () => openSettings(),
    settingsclose: () => document.getElementById("settingsModal").classList.add("hidden"),
    backupall: () => backupAll(),
    restorebackup: () => document.getElementById("restoreInput").click(),
    profilesave: saveProfile,
    profileclose: () => document.getElementById("profileModal").classList.add("hidden"),
    exportcopy: copyExport,
    exportpreview: previewExport,
    exportdownload: downloadExport,
    exportclose: () => exportModal.classList.add("hidden"),
    canceltemplate: () => document.getElementById("templateModal").classList.add("hidden"),
    importcancel: closeImportDialog, importgo: importGo, duplicate: duplicateSelected, export: exportHTML,
    projdownload: projectDownload, exportimage: openImageModal, imgclose: () => imgModal.classList.add("hidden"), imgdownload: imageDownload, imgaddsetting: imgAddSetting, imgbulk: imgBulk,
    layers: () => { state.sheet = state.sheet === "layers" ? "closed" : "layers"; render(); },
    closesheet: () => { state.sheet = "closed"; state.selectedId = null; render(); },
    shapemenu: () => { state.menuOpen = !state.menuOpen; state.elMenu = false; render(); },
    kfadd: () => {
      const o = getSel();
      if (!o || !o.anim || !o.anim.kf) return;
      pushHistory();
      const last = o.anim.kf[o.anim.kf.length - 1];
      o.anim.kf.push({ p: Math.min(100, (last ? last.p : 0) + 25), dx: 0, dy: 0, s: 1, r: 0, o: 1 });
      o.anim.kf.sort((u, v) => u.p - v.p);
      render();
    },
    kfdel: (b) => {
      const o = getSel();
      if (!o || !o.anim || !o.anim.kf || o.anim.kf.length <= 2) return;
      pushHistory();
      o.anim.kf.splice(Number(b.dataset.i), 1);
      render();
    },
    addblk: addBlock,
    proto: () => { if (state.preview) togglePreview(); state.proto = !state.proto; if (state.proto) enterProto(); else render(); },
    flowclose: closeFlow,
    addchart: addChart,
    addscreen: () => { pendingMode = "screen"; document.getElementById("templateModal").classList.remove("hidden"); },
    addkf: () => {
      const o = getSel();
      if (!o || o.type === "frame") return;
      pushHistory();
      const m = (o.motion = o.motion || { dur: 2, loop: false, ease: "ease-in-out", frames: [] });
      if (!m.frames.length) {
        m.frames.push({ t: 0, dx: 0, dy: 0, rot: 0, scale: 100, op: 100 });
        m.frames.push({ t: m.dur, dx: 60, dy: 0, rot: 0, scale: 100, op: 100 });
      } else {
        const last = m.frames[m.frames.length - 1];
        m.frames.push({ ...last, t: Math.round((last.t + 0.5) * 10) / 10 });
        m.dur = Math.max(m.dur, m.frames[m.frames.length - 1].t);
      }
      render();
    },
    tlcreate: () => {
      const o = getSel(); if (!o || o.type === "frame") return;
      pushHistory();
      o.motion = { dur: 2, loop: false, ease: "ease-in-out", start: "load", fps: 12, frames: [NEUTRAL(0), NEUTRAL(2)] };
      tl.id = o.id; tl.t = 2; tl.sel = 1; openSec.mo = true;
      render();
    },
    tladd: () => {
      const o = getSel(); if (!hasMotion(o)) return;
      const m = o.motion, gap = 0.5 / (m.fps || 12);
      const near = m.frames.findIndex((f) => Math.abs(f.t - tl.t) < gap);
      if (near >= 0) { tl.sel = near; renderProps(); return; }
      if (tl.t <= 0 || tl.t >= m.dur) { flash("Move the playhead between the start and the end first."); return; }
      pushHistory();
      const v = absAt(o, tl.t);
      m.frames.push({ t: tl.t, x: v.x, y: v.y, w: v.w, h: v.h, rot: v.rot, op: v.op });
      m.frames.sort((a, b) => a.t - b.t);
      tl.sel = m.frames.findIndex((f) => f.t === tl.t);
      render();
    },
    tldel: () => {
      const o = getSel(); if (!hasMotion(o)) return;
      const m = o.motion;
      if (m.frames.length <= 2 || tl.sel === 0 || tl.sel === m.frames.length - 1) { flash("The start and end keyframes can't be deleted."); return; }
      pushHistory(); m.frames.splice(tl.sel, 1); tl.sel = Math.max(0, tl.sel - 1); tl.t = m.frames[tl.sel].t;
      render();
    },
    tlprev: () => { const o = getSel(); if (!hasMotion(o)) return; tl.t = snapT(o.motion, tl.t - 1 / (o.motion.fps || 12)); renderProps(); },
    tlnext: () => { const o = getSel(); if (!hasMotion(o)) return; tl.t = snapT(o.motion, tl.t + 1 / (o.motion.fps || 12)); renderProps(); },
    tlplay: () => {
      const o = getSel(); if (!hasMotion(o) || state.preview) return;
      drawWorld(); // clear any scrub pose, then run the real animation on the canvas
      const ms = playAnim(o.id), node = nodeOf(o.id);
      if (node && ms) node.addEventListener("animationend", () => drawWorld(), { once: true });
      else if (node && !ms) flash("Looping animation: tap Preview again or edit anything to stop it.");
    },
    clearmotion: () => { const o = getSel(); if (o && o.motion) { pushHistory(); o.motion = null; render(); } },
    resizemode: () => { state.cropMode = false; render(); },
    cropmode: () => { state.cropMode = true; render(); },
    resetcrop: () => {
      const o = getSel();
      if (!o || o.type !== "image" || !o.crop) return;
      pushHistory();
      const c = o.crop, sx = o.w / c.w, sy = o.h / c.h;
      o.x -= c.x * sx; o.y -= c.y * sy; o.w = sx; o.h = sy; o.crop = null;
      render();
    },
    addimage: () => document.getElementById("imgInput").click(),
    addmodel: () => document.getElementById("modelInput").click(),
    addicon: () => openIconPicker(),
    replaceicon: () => { const o = getSel(); if (o && o.type === "icon") openIconPicker(o.id); },
    iconclose: () => document.getElementById("iconModal").classList.add("hidden"),
    elmenu: () => { state.elMenu = !state.elMenu; state.menuOpen = false; render(); },
    forward: () => moveLayer(1), backward: () => moveLayer(-1)
  };

  document.getElementById("designNameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submitNameDialog(); }
    if (e.key === "Escape") { e.preventDefault(); closeNameDialog(); }
  });
  document.getElementById("nameModal").addEventListener("click", (e) => {
    if (e.target.id === "nameModal") closeNameDialog();
  });

  document.addEventListener("click", (e) => {
    const toolBtn = e.target.closest("[data-tool]");
    if (toolBtn) { setTool(toolBtn.dataset.tool); return; }
    const actBtn = e.target.closest("[data-action]");
    if (actBtn && ACTIONS[actBtn.dataset.action]) { ACTIONS[actBtn.dataset.action](actBtn); return; }
    const li = e.target.closest("[data-layer]");
    if (li) {
      const id = Number(li.dataset.layer);
      if (state.multiSelect) {
        const set = new Set(state.selectedIds || []);
        if (set.has(id)) set.delete(id); else set.add(id);
        state.selectedIds = [...set]; state.selectedId = state.selectedIds[state.selectedIds.length-1] ?? null;
      } else { state.selectedId = id; state.selectedIds = [id]; }
      render();
    }
  });

  // ---------- pointer interaction on canvas ----------
  function startPinch() {
    const pts = [...pointers.values()].slice(0, 2);
    return { mode: "pinch", d0: dist(pts), z0: state.zoom, px0: state.panX, py0: state.panY, m0: mid(pts) };
  }

  function updatePinch() {
    const pts = [...pointers.values()].slice(0, 2);
    const r = svg.getBoundingClientRect();
    const m = mid(pts);
    const nz = clamp(drag.z0 * dist(pts) / drag.d0, 0.2, 8);
    // World point that started under the pinch midpoint stays under the current midpoint.
    const wx = (drag.m0.x - r.left - drag.px0) / drag.z0;
    const wy = (drag.m0.y - r.top - drag.py0) / drag.z0;
    state.zoom = nz;
    state.panX = m.x - r.left - wx * nz;
    state.panY = m.y - r.top - wy * nz;
  }

  let tapHit = null, lastTapAt = 0, swipeFrom = null;
  svg.addEventListener("pointerdown", (e) => {
    tapHit = null;
    if (state.preview) {
      if (txBusy) return;
      if (e.target.closest("foreignObject")) return; // let the real control handle the touch
      { const th = e.target.closest("[data-id]"); tapHit = th ? { id: Number(th.dataset.id), x: e.clientX, y: e.clientY } : null; swipeFrom = { x: e.clientX, y: e.clientY, el: th }; }
      const mx = scrollMax();
      const scrollGroupEl = e.target.closest("[data-scroll-group]");
      const groupId = scrollGroupEl ? Number(scrollGroupEl.dataset.scrollGroup) : null;
      const group = groupId != null ? state.objects.find(o=>o.id===groupId && o.type==="group") : null;
      if (group) {
        svg.setPointerCapture(e.pointerId);
        drag = { mode:"groupScroll", groupId, sx:e.clientX, sy:e.clientY, x0:e.clientX, y0:e.clientY, lastX:e.clientX, lastY:e.clientY, lastT:performance.now(), vx:0, vy:0, sX:group.scrollX||0, sY:group.scrollY||0, maxX:Math.max(0, ...groupChildren(group).map(q=>bbox(q).x+bbox(q).w-group.x))-(group.viewW||group.w), maxY:Math.max(0, ...groupChildren(group).map(q=>bbox(q).y+bbox(q).h-group.y))-(group.viewH||group.h) };
      } else if (mx > 0) {
        svg.setPointerCapture(e.pointerId);
        drag = { mode: "scroll", sy: e.clientY, s0: state.scroll, max: mx, x0: e.clientX, y0: e.clientY, lastY:e.clientY, lastT:performance.now(), vy:0 };
      } else {
        svg.setPointerCapture(e.pointerId);
        drag = { mode: "scroll", sy: e.clientY, s0: 0, max: 0, x0: e.clientX, y0: e.clientY };
      }
      const hit = e.target.closest("[data-id]");
      drag.tap = hit ? Number(hit.dataset.id) : null;
      return;
    }
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      // Second finger: cancel whatever single-pointer gesture was running.
      if (drag && drag.mode === "create") {
        discardCreate();
        if (drag.pushed && JSON.stringify(state.objects) === drag.before) history.past.pop();
      }
      drag = startPinch();
      render();
      return;
    }
    if (pointers.size > 2) return;

    const p = toWorld(e);

    if (state.proto && !state.preview && !(e.button === 1 || spaceDown || state.tool === "hand")) {
      const dot = e.target.closest("[data-pdot]"), lk = e.target.closest("[data-plink]"), lb = e.target.closest("[data-pscreen]");
      if (dot) {
        const key = dot.dataset.pdot;
        if (state.linkFrom === key) { state.linkFrom = null; render(); return; }          // tap the same plus: cancel
        if (state.linkFrom) { const from = state.linkFrom; state.linkFrom = null; linkProto(from, key.split("|")[0]); render(); return; }
        state.linkFrom = key; state.linkCur = p; render(); return;                         // start: the arrow follows the pointer
      }
      if (state.linkFrom) {
        const from = state.linkFrom, hit = protoScreenAt(p);
        state.linkFrom = null;
        if (hit) { linkProto(from, hit.sc.id); render(); } else render();                  // tap a screen: connect; empty: cancel
        return;
      }
      if (lk) { const [sid, oid, idx] = lk.dataset.plink.split("|"); openConnect(Number(oid), Number(idx), sid); return; }
      if (lb) { state.proto = false; switchScreen(lb.dataset.pscreen); render(); return; }
      drag = { mode: "pan", sx: e.clientX, sy: e.clientY, px: state.panX, py: state.panY };
      return;
    }
    if (e.button === 1 || spaceDown || state.tool === "hand") {
      drag = { mode: "pan", sx: e.clientX, sy: e.clientY, px: state.panX, py: state.panY };
      return;
    }

    const cornerEl = e.target.closest("[data-scrcorner]");
    if (cornerEl && state.screens.some((x) => x.id === cornerEl.dataset.scrcorner)) {
      const sid = cornerEl.dataset.scrcorner;
      activateScreen(sid);
      pushHistory();
      drag = { mode: "moveScreen", sid, start: p, orig: state.objects.map((o) => clone(o)), before: JSON.stringify(state.objects), pushed: true };
      render();
      return;
    }

    if (state.tool === "poly") {
      drag = { mode: "polyfree", sx: e.clientX, sy: e.clientY, pts: [{ x: p.x, y: p.y }], moved: false };
      return;
    }

    if (state.tool === "ngon") {
      if (!state.ngon || state.ngon.length >= 2) state.ngon = [];
      state.ngon.push({ x: p.x, y: p.y });
      if (state.ngon.length === 2) document.getElementById("ngonModal").classList.remove("hidden");
      render();
      return;
    }

    if (state.tool === "text") {
      pushHistory();
      const o = makeObject("text", p.x, p.y);
      state.objects.push(o);
      state.selectedId = o.id;
      state.tool = "select";
      render();
      return;
    }

    if (state.tool === "cut") { cutLine = [{ x: p.x, y: p.y }]; drag = { mode: "cut" }; render(); return; }
    if (state.tool !== "select") {
      const before = JSON.stringify(state.objects);
      pushHistory();
      const o = makeObject(state.tool, p.x, p.y);
      state.objects.push(o);
      state.selectedId = o.id;
      state.tool = "select";
      drag = { mode: "create", obj: o, start: p, before, pushed: true };
      render();
      return;
    }

    // Select tool
    { const oh = e.target.closest("[data-id]"); const oid = oh && Number(oh.dataset.id);
      if (oid && !state.objects.some((q) => q.id === oid)) { const owner = state.screens.find((s) => s.objects.some((q) => q.id === oid)); if (owner) activateScreen(owner.id); } }
    const groupHit = e.target.closest("[data-group]");
    const objectHit = e.target.closest("[data-id]");
    const hitObject = objectHit && state.objects.find(q => q.id === Number(objectHit.dataset.id));
    // Children remain directly selectable/editable; empty group viewport selects the group.
    const el = hitObject && hitObject.parentId ? objectHit : (groupHit || e.target.closest("[data-handle],[data-vertex],[data-radius],[data-rotate],[data-arc],[data-hole],[data-eangle],[data-id]"));
    const sel = getSel();
    if (el && el.dataset.arc && sel && sel.type === "arc") {
      drag = { mode: "arc", part: el.dataset.arc, s0: arcStart(sel), sw0: arcSweep(sel), before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.handle && sel && sel.type === "image" && state.cropMode && sel.iw) {
      drag = { mode: "crop", handle: el.dataset.handle, orig: bbox(sel), crop: { ...(sel.crop || { x: 0, y: 0, w: 1, h: 1 }) },
        rot: sel.rot || 0, before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.eangle && sel && sel.type === "ellipse") {
      drag = { mode: "eangle", before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.hole && sel && sel.type === "ellipse") {
      drag = { mode: "hole", before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.handle && sel) {
      drag = { mode: "resize", handle: el.dataset.handle, orig: bbox(sel), rot: sel.rot || 0, before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.rotate !== undefined && sel) {
      const rb = bbox(sel);
      drag = { mode: "rotate", c: { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 }, before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.radius !== undefined && sel) {
      const bb = bbox(sel);
      drag = { mode: "radius", c: { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 }, rot: sel.rot || 0, before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.vertex !== undefined && sel) {
      const vb = bbox(sel);
      drag = { mode: "vertex", idx: Number(el.dataset.vertex), c: { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }, rot: sel.rot || 0, before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      return;
    }
    if (el && el.dataset.id) {
      const hitId = Number(el.dataset.group || el.dataset.id);
      if ((e.shiftKey || state.multiSelect) && !groupHit) {
        const arr = new Set(state.selectedIds || (state.selectedId != null ? [state.selectedId] : []));
        if (arr.has(hitId)) arr.delete(hitId); else arr.add(hitId);
        state.selectedIds = [...arr]; state.selectedId = state.selectedIds[state.selectedIds.length-1] ?? null;
        drag = null; render(); return;
      }
      state.selectedId = hitId; state.selectedIds = [hitId];
      const o = getSel();
      drag = { mode: "move", start: p, orig: clone(o), before: JSON.stringify(state.objects), pushed: true };
      pushHistory();
      render();
      return;
    }
    state.selectedId = null; state.selectedIds = [];
    if (e.pointerType === "touch") {
      drag = { mode: "touchEmpty", start: p, sx: e.clientX, sy: e.clientY, px: state.panX, py: state.panY };
      drag.timer = setTimeout(() => { if (drag && drag.mode === "touchEmpty") { drag.mode = "marquee"; drag.active = true; drag.end = drag.start; drawWorld(); } }, 380);
    } else {
      drag = { mode: "marquee", active: true, start: p, end: p };
    }
    render();
  });

  svg.addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.linkFrom && !drag) { state.linkCur = toWorld(e); drawWorld(); return; }
    if (!drag) return;

    if (drag.mode === "groupScroll") {
      const g = state.objects.find(o=>o.id===drag.groupId); if (!g) return;
      const dir = g.direction || "both";
      const now = performance.now(), dt = Math.max(1, now - drag.lastT);
      drag.vx = (drag.lastX - e.clientX) / dt;
      drag.vy = (drag.lastY - e.clientY) / dt;
      drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = now;
      if (dir !== "vertical") g.scrollX = clamp(drag.sX - (e.clientX-drag.sx)/state.zoom, 0, Math.max(0,drag.maxX));
      if (dir !== "horizontal") g.scrollY = clamp(drag.sY - (e.clientY-drag.sy)/state.zoom, 0, Math.max(0,drag.maxY));
      const content = world.querySelector(`[data-group-content="${drag.groupId}"]`);
      if (content) content.setAttribute("transform", `translate(${-g.scrollX} ${-g.scrollY})`);
      return;
    }
    if (drag.mode === "scroll") {
      const now = performance.now(), dt = Math.max(1, now - drag.lastT);
      drag.vy = (drag.lastY - e.clientY) / dt;
      drag.lastY = e.clientY; drag.lastT = now;
      state.scroll = clamp(drag.s0 - (e.clientY - drag.sy) / state.zoom, 0, drag.max);
      applyScroll();
      return;
    }
    if (drag.mode === "moveScreen") {
      const q = toWorld(e), dx = q.x - drag.start.x, dy = q.y - drag.start.y;
      const sc = state.screens.find((x) => x.id === drag.sid);
      if (sc) sc.objects.splice(0, sc.objects.length, ...drag.orig.map((o) => shiftObj(clone(o), dx, dy)));
      drawWorld(); return;
    }
    if (drag.mode === "touchEmpty") {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) <= 10) return;
      clearTimeout(drag.timer); drag.mode = "pan";
    }
    if (drag.mode === "marquee") { if (drag.active) { drag.end = toWorld(e); drawWorld(); } return; }
    if (drag.mode === "pinch") { updatePinch(); drawWorld(); return; }
    if (drag.mode === "pan") {
      state.panX = drag.px + e.clientX - drag.sx;
      state.panY = drag.py + e.clientY - drag.sy;
      drawWorld();
      return;
    }

    const p = toWorld(e);
    if (drag.mode === "polyfree") {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
      if (drag.moved) {
        const last = drag.pts[drag.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) > 3 / state.zoom) drag.pts.push({ x: p.x, y: p.y });
        state.draft = drag.pts;
        drawWorld();
      }
      return;
    }
    if (drag.mode === "cut") {
      const last = cutLine[cutLine.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 3 / state.zoom) cutLine.push({ x: p.x, y: p.y });
      drawWorld();
      return;
    }
    if (drag.mode === "create") {
      Object.assign(drag.obj, resizeBox({ x: drag.start.x, y: drag.start.y, w: 0, h: 0 }, "se", p));
    } else if (drag.mode === "move") {
      const o = getSel(); if (!o) return;
      const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      if (o.type === "group") {
        o.x = drag.orig.x + dx; o.y = drag.orig.y + dy;
        const ix = dx - (drag.lastDx || 0), iy = dy - (drag.lastDy || 0);
        groupChildren(o).forEach(ch => { if (ch.type === "poly") ch.points = ch.points.map(q=>({x:q.x+ix,y:q.y+iy})); else { ch.x += ix; ch.y += iy; } });
        drag.lastDx = dx; drag.lastDy = dy;
      } else if (o.type === "poly") o.points = drag.orig.points.map((q) => ({ x: q.x + dx, y: q.y + dy }));
      else { o.x = drag.orig.x + dx; o.y = drag.orig.y + dy; }
    } else if (drag.mode === "resize") {
      const o = getSel(); if (!o) return;
      const nb = resizeRot(drag.orig, drag.handle, drag.rot, p);
      if (o.type === "group") {
        const dx = nb.x - o.x, dy = nb.y - o.y;
        o.x = nb.x; o.y = nb.y; o.viewW = nb.w; o.viewH = nb.h;
        groupChildren(o).forEach(ch => { if (ch.type === "poly") ch.points = ch.points.map(q=>({x:q.x+dx,y:q.y+dy})); else { ch.x += dx; ch.y += dy; } });
      } else Object.assign(o, nb);
    } else if (drag.mode === "crop") {
      const o = getSel(); if (!o) return;
      cropMove(o, drag, p);
    } else if (drag.mode === "rotate") {
      const o = getSel(); if (!o) return;
      let a = Math.atan2(p.y - drag.c.y, p.x - drag.c.x) * 180 / Math.PI + 90;
      a = ((a % 360) + 360) % 360;
      const snap = Math.round(a / 15) * 15;
      if (Math.abs(a - snap) < 4) a = snap % 360; // snaps to 0, 15, 30 ... degrees
      o.rot = Math.round(a);
    } else if (drag.mode === "radius") {
      const o = getSel(); if (!o) return;
      const lp = rotAbout(p, drag.c, -drag.rot);
      o.rx = clamp(o.x + o.w - lp.x, 0, Math.min(o.w, o.h) / 2);
    } else if (drag.mode === "arc") {
      const o = getSel(); if (!o || o.type !== "arc") return;
      const b = bbox(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const lp = rotAbout(p, { x: cx, y: cy }, -(o.rot || 0));
      const u = (lp.x - cx) / Math.max(1, b.w / 2), v = (lp.y - cy) / Math.max(1, b.h / 2);
      const deg = (Math.atan2(v, u) / RAD + 360) % 360;
      if (drag.part === "start") {
        o.sweep = clamp(Math.round(((drag.s0 + drag.sw0 - deg) % 360 + 360) % 360), 1, 360);
        o.start = Math.round(deg) % 360;
        arcTip = `Start ${o.start}°`;
      } else if (drag.part === "sweep") {
        o.sweep = clamp(Math.round(((deg - drag.s0) % 360 + 360) % 360), 1, 360);
        arcTip = `Sweep: ${(o.sweep / 360 * 100).toFixed(1)}%`;
      } else {
        const mid = (arcStart(o) + arcSweep(o) / 2) * RAD;
        o.ratio = clamp(Math.round((u * Math.cos(mid) + v * Math.sin(mid)) * 100) / 100, 0, 0.98);
        arcTip = `Ratio ${Math.round(o.ratio * 100)}%`;
      }
    } else if (drag.mode === "eangle") {
      const o = getSel(); if (!o || o.type !== "ellipse") return;
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2, rx = Math.max(1, o.w / 2), ry = Math.max(1, o.h / 2);
      const a = Math.atan2((p.y - cy) / ry, (p.x - cx) / rx) / RAD;
      let sw = ((a - arcStart(o)) % 360 + 360) % 360;
      if (sw < 1) sw = 360;
      o.sweep = Math.round(clamp(sw, 5, 360));
    } else if (drag.mode === "hole") {
      const o = getSel(); if (!o || o.type !== "ellipse") return;
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2, rx = Math.max(1, o.w / 2), ry = Math.max(1, o.h / 2);
      o.ratio = clamp(Math.round(Math.hypot((p.x - cx) / rx, (p.y - cy) / ry) * 100) / 100, 0, 0.98);
    } else if (drag.mode === "vertex") {
      const o = getSel(); if (!o) return;
      o.points[drag.idx] = rotAbout(p, drag.c, -drag.rot);
    }
    drawWorld();
  });

  function discardCreate() {
    if (!drag || drag.mode !== "create") return;
    state.objects = state.objects.filter((o) => o.id !== drag.obj.id);
    state.selectedId = null;
  }

  function endPointer(e) {
    pointers.delete(e.pointerId);
    arcTip = null;
    if (!drag) return;
    if (drag.mode === "cut") { const line = cutLine; cutLine = null; drag = null; doCut(line); render(); return; }
    if (drag.mode === "touchEmpty") { clearTimeout(drag.timer); drag = null; render(); return; }
    if (drag.mode === "marquee") { const d = drag; drag = null; clearTimeout(d.timer); if (d.active && d.end) selectInRect(d.start, d.end); render(); return; }
    if (drag.mode === "moveScreen") { drag = null; render(); return; }
    if (drag.mode === "polyfree") {
      const d = drag; drag = null;
      if (!d.moved) { if (!state.draft) state.draft = []; state.draft.push(d.pts[0]); render(); return; }
      state.draft = d.pts;
      finishPoly();
      return;
    }


    if (drag.mode === "groupScroll") {
      const d = drag; drag = null;
      if (d.tap != null && Math.hypot(e.clientX-d.x0,e.clientY-d.y0)<8) playTap(d.tap, toWorld(e).x);
      if (e.type !== "pointercancel" && Math.hypot(e.clientX-d.x0,e.clientY-d.y0) >= 8) {
        const g = state.objects.find(o=>o.id===d.groupId && o.type==="group");
        if (g) {
          let vx = (g.direction === "vertical" ? 0 : d.vx / state.zoom) * 13;
          let vy = (g.direction === "horizontal" ? 0 : d.vy / state.zoom) * 13;
          const glide = () => {
            if (!state.preview) return;
            const oldX = g.scrollX, oldY = g.scrollY;
            g.scrollX = clamp(g.scrollX + vx, 0, Math.max(0,d.maxX));
            g.scrollY = clamp(g.scrollY + vy, 0, Math.max(0,d.maxY));
            const content = world.querySelector(`[data-group-content="${d.groupId}"]`);
            if (content) content.setAttribute("transform", `translate(${-g.scrollX} ${-g.scrollY})`);
            if (g.scrollX === oldX) vx = 0;
            if (g.scrollY === oldY) vy = 0;
            vx *= .90; vy *= .90;
            if (Math.abs(vx) > .15 || Math.abs(vy) > .15) requestAnimationFrame(glide);
          };
          if (Math.abs(vx) > .5 || Math.abs(vy) > .5) requestAnimationFrame(glide);
        }
      }
      return;
    }
    if (drag.mode === "scroll") {
      const d = drag; drag = null;
      if (d.tap != null && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) playTap(d.tap, toWorld(e).x);
      if (e.type !== "pointercancel" && Math.abs(d.vy) > .03) {
        let v = d.vy * 13;
        const glide = () => {
          if (!state.preview) return;
          const old = state.scroll;
          state.scroll = clamp(state.scroll + v, 0, d.max);
          applyScroll(); v *= .90;
          if (state.scroll !== old && Math.abs(v) > .15) requestAnimationFrame(glide);
        };
        requestAnimationFrame(glide);
      }
      return;
    }
    if (drag.mode === "pinch") {
      if (pointers.size < 2) drag = null;
      render();
      return;
    }
    if (drag.mode === "pan") { drag = null; render(); return; }

    if (drag.mode === "create") {
      const o = drag.obj;
      // A click without a drag: discard the empty shape.
      if (o.type !== "text" && o.w < 3 && o.h < 3) discardCreate();
    }
    // Nothing actually changed (e.g. a plain click): drop the no-op undo entry.
    if (drag.pushed && JSON.stringify(state.objects) === drag.before) history.past.pop();
    drag = null;
    render();
  }

  svg.addEventListener("pointerup", (e) => {
    const th = tapHit; tapHit = null;
    const sf = swipeFrom; swipeFrom = null;
    endPointer(e);
    if (sf && state.preview && !txBusy) {
      const dx = e.clientX - sf.x, dy = e.clientY - sf.y;
      if (Math.hypot(dx, dy) > 45) {
        const on = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "swipe-left" : "swipe-right") : (dy < 0 ? "swipe-up" : "swipe-down");
        const owner = swipeOwner(sf.el ? previewObj(Number(sf.el.dataset.id)) : undefined, on);
        if (owner) { lastTapAt = Date.now(); fireTriggers(owner, on); }
        return;
      }
    }
    if (th && state.preview && !txBusy && Math.hypot(e.clientX - th.x, e.clientY - th.y) < 10) {
      const o = previewObj(th.id);
      const owner = tapTriggerOwner(o);
      if (owner) { lastTapAt = Date.now(); fireTriggers(owner, "click"); }
    }
  });
  svg.addEventListener("pointercancel", endPointer);

  svg.addEventListener("click", (e) => {
    if (!state.preview || Date.now() - lastTapAt < 500) return; // pointerup already handled this tap
    const el = e.target.closest("[data-id]");
    const o = el && previewObj(Number(el.dataset.id));
    const owner = tapTriggerOwner(o);
    if (owner) fireTriggers(owner, "click");
  });
  let hoverId = null;
  svg.addEventListener("pointerover", (e) => {
    if (!state.preview) return;
    const el = e.target.closest("[data-id]");
    const id = el ? Number(el.dataset.id) : null;
    if (id === hoverId) return;
    hoverId = id;
    const o = id != null && state.objects.find((q) => q.id === id);
    if (o) fireTriggers(o, "hover");
  });

  svg.addEventListener("dblclick", () => { if (state.draft) finishPoly(); });

  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const nz = clamp(state.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.2, 8);
    const wx = (mx - state.panX) / state.zoom;
    const wy = (my - state.panY) / state.zoom;
    state.zoom = nz;
    state.panX = mx - wx * nz;
    state.panY = my - wy * nz;
    drawWorld();
  }, { passive: false });

  // ---------- properties panel ----------
  propsEl.addEventListener("change", (e) => {
    const key = e.target.dataset.groupbox, o = getSel();
    if (!key || !isGroup(o)) return;
    pushHistory();
    if (key === "direction") o.direction = e.target.value;
    else o[key] = Math.max(20, Number(e.target.value) || 20);
    render();
  });
  propsEl.addEventListener("focusin", (e) => {
    if (!e.target.matches("[data-key],[data-box],[data-fx],[data-sh],[data-gr],[data-gl],[data-f2],[data-m3],[data-tl],[data-pt],[data-ex],[data-arcp]") || propsEdit) return;
    propsEdit = { before: JSON.stringify(state.objects) };
    pushHistory();
  });
  propsEl.addEventListener("focusout", (e) => {
    if (!e.target.matches("[data-key],[data-box],[data-fx],[data-sh],[data-gr],[data-gl],[data-f2],[data-m3],[data-tl],[data-pt],[data-ex],[data-arcp]") || !propsEdit) return;
    if (JSON.stringify(state.objects) === propsEdit.before) history.past.pop();
    propsEdit = null;
    render();
  });
  propsEl.addEventListener("input", (e) => {
    const k = e.target.dataset.pt, po = getSel();
    if (!k || !po) return;
    if (k === "paint") { po.paint = e.target.value; if (po.paint === "outline" && !po.ow) po.ow = 3; if (po.paint === "glass" && !po.glass) po.glass = { ...GLASS_DEFAULT }; render(); return; }
    if (k === "hot") { po.hot = e.target.checked; render(); return; }
    if (k === "ow") po.ow = parseFloat(e.target.value) || 3;
    else po.glass = { ...GLASS_DEFAULT, ...(po.glass || {}), [k]: parseFloat(e.target.value) };
    const sp = e.target.previousElementSibling && e.target.previousElementSibling.querySelector("span"); if (sp) sp.textContent = e.target.value + (k === "ow" || k === "blur" ? "px" : "%");
    drawWorld(); scheduleSave();
  });
  propsEl.addEventListener("input", (e) => {
    const mk = e.target.dataset.m3, mo = getSel();
    if (!mk || !mo || mo.type !== "model") return;
    if (mk === "interact") mo.interact = e.target.checked;
    else if (mk === "bgOn") { mo.bg3d = e.target.checked ? (mo.bg3d || "#1a1630") : ""; renderProps(); }
    else if (mk === "bg3d") mo.bg3d = e.target.value;
    else {
      mo[mk] = parseFloat(e.target.value);
      const sp = e.target.parentElement.querySelector(".rowBetween span"); if (sp) sp.textContent = Math.round(mo[mk] * 100) / 100;
    }
    drawWorld(); scheduleSave(); schedulePoster(mo);
  });
  propsEl.addEventListener("input", (e) => {
    const key = e.target.dataset.key;
    const o = getSel();
    const box = e.target.dataset.box;
    if (o && box) {
      const v = parseFloat(e.target.value);
      if (!isFinite(v)) return;
      const b = bbox(o);
      const nb = { x: b.x, y: b.y, w: b.w, h: b.h };
      nb[box] = (box === "w" || box === "h") ? Math.max(1, v) : v;
      setBox(o, nb);
      drawWorld();
      scheduleSave();
      return;
    }
    const hexKey = e.target.dataset.gradhex;
    if (o && hexKey) {
      const hex = e.target.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        setGrad(o, hexKey, hex);
        const native = propsEl.querySelector(`[data-gr="${hexKey}"]`);
        if (native) native.value = hex;
        drawWorld(); scheduleSave();
      }
      return;
    }
    const grk = e.target.dataset.gr, glk = e.target.dataset.gl, f2k = e.target.dataset.f2;
    if (o && grk && grk !== "midOn" && e.target.tagName !== "SELECT") { setGrad(o, grk, e.target.value); drawWorld(); scheduleSave(); return; }
    if (o && glk === "on") return;
    if (o && glk) {
      const gg = (o.glow = o.glow || { on: false, color: "#ff6b57", size: 14, opacity: 0.8 });
      const n = parseFloat(e.target.value);
      gg[glk] = glk === "color" ? e.target.value : (glk === "opacity" ? n / 100 : n);
      drawWorld(); scheduleSave(); return;
    }
    if (o && f2k) {
      (o.fx2 = o.fx2 || { wave: 0, grain: 0, rgb: 0 })[f2k] = parseFloat(e.target.value);
      drawWorld(); scheduleSave(); return;
    }
    const fxk = e.target.dataset.fx, shk = e.target.dataset.sh;
    if (o && shk === "on") return;
    if (o && (fxk || shk)) {
      const n = parseFloat(e.target.value);
      if (fxk) fxOf(o)[fxk] = n;
      else shOf(o)[shk] = shk === "color" ? e.target.value : (shk === "opacity" ? n / 100 : n);
      drawWorld();
      scheduleSave();
      return;
    }
    if (!o || !key) return;
    let v = e.target.value;
    if (key === "strokeWidth" || key === "rx" || key === "ow") v = Math.max(0, parseFloat(v) || 0);
    if (key === "size") v = Math.max(6, parseFloat(v) || 6);
    if (key === "optionsText") {
      o.options = v.split("\n").map((x) => x.trim()).filter(Boolean);
      scheduleSave();
      return;
    }
    if (key === "rot") v = (((parseFloat(v) || 0) % 360) + 360) % 360;
    if (key === "fillOp") v = clamp(parseFloat(v) || 0, 0, 100);
    if (key === "opacity") v = clamp((parseFloat(v) || 0) / 100, 0, 1);
    o[key] = v;
    drawWorld();
    scheduleSave();
  });

  propsEl.addEventListener("click", (e) => {
    const o = getSel();
    if (!o || !o.grad) return;
    const quick = e.target.closest("[data-gradquick]");
    const wheel = e.target.closest(".hueWheel");
    const shade = e.target.closest(".shadePalette");
    if (!quick && !wheel && !shade) return;
    let color = quick ? quick.dataset.gradquick : o.grad.c2;
    if (wheel || shade) {
      const r = (wheel || shade).getBoundingClientRect();
      const px = clamp((e.clientX - r.left) / r.width, 0, 1);
      const py = clamp((e.clientY - r.top) / r.height, 0, 1);
      if (wheel) (pickerTmp[o.id] = pickerTmp[o.id] || {}).hue = Math.round(Math.atan2(e.clientY - (r.top + r.height/2), e.clientX - (r.left + r.width/2)) * 180 / Math.PI + 90 + 360) % 360;
      const hue = (pickerTmp[o.id] && pickerTmp[o.id].hue) ?? 260;
      const sat = shade ? px * 100 : 85;
      const light = shade ? 100 - py * 100 : 55;
      const a = sat / 100, b = light / 100;
      const k = n => (n + hue / 30) % 12;
      const f = n => b - a * Math.min(b, 1 - b) * Math.max(-1, Math.min(k(n)-3, Math.min(9-k(n),1)));
      color = "#" + [f(0),f(8),f(4)].map(v => Math.round(v*255).toString(16).padStart(2,"0")).join("");
    }
    pushHistory();
    setGrad(o, "c2", color);
    render();
  });

  propsEl.addEventListener("change", (e) => {
    const k = e.target.dataset.anim;
    const o = getSel();
    if (o && e.target.dataset.kf !== undefined && o.anim && o.anim.kf) {
      pushHistory();
      const row = o.anim.kf[Number(e.target.dataset.kf)];
      const fld = e.target.dataset.f;
      if (row) {
        const n = parseFloat(e.target.value) || 0;
        row[fld] = fld === "p" ? clamp(n, 0, 100) : (fld === "o" ? clamp(n, 0, 1) : n);
      }
      o.anim.kf.sort((u, v) => u.p - v.p);
      render();
      return;
    }
    if (o && e.target.dataset.sh === "on") { pushHistory(); shOf(o).on = e.target.checked; render(); return; }
    if (o && e.target.dataset.stroke) {
      pushHistory();
      o.strokeWidth = e.target.checked ? (o.strokeWidth || 2) : 0;
      render();
      return;
    }
    if (o && e.target.dataset.mo) {
      pushHistory();
      const m = (o.motion = o.motion || { dur: 2, loop: false, ease: "ease-in-out", frames: [] });
      const mk = e.target.dataset.mo;
      if (mk === "loop") m.loop = e.target.checked;
      else if (mk === "dur") { // keyframes keep their place on the timeline when the length changes
        const nd = Math.max(0.2, parseFloat(e.target.value) || 2), od = m.dur || nd;
        m.frames.forEach((f) => { f.t = Math.round(f.t * nd / od * 1000) / 1000; });
        m.dur = nd;
      }
      else if (mk === "start") m.start = e.target.value;
      else if (mk === "delay") m.delay = Math.max(0, parseFloat(e.target.value) || 0);
      else if (mk === "fps") m.fps = Number(e.target.value) || 12;
      else m.ease = e.target.value;
      render();
      return;
    }
    if (o && o.motion && e.target.dataset.mi !== undefined) {
      pushHistory();
      o.motion.frames[Number(e.target.dataset.mi)][e.target.dataset.mf] = parseFloat(e.target.value) || 0;
      o.motion.frames.sort((a, b) => a.t - b.t);
      render();
      return;
    }
    if (o && e.target.dataset.gr && e.target.tagName === "SELECT") { pushHistory(); setGrad(o, "type", e.target.value); render(); return; }
    if (o && e.target.dataset.gl === "on") {
      pushHistory();
      o.glow = o.glow || { on: false, color: "#ff6b57", size: 14, opacity: 0.8 };
      o.glow.on = e.target.checked;
      render();
      return;
    }
    if (e.target.type === "range") { render(); return; }
    if (!k || !o) return;
    pushHistory();
    o.anim = o.anim || { preset: "none", duration: 0.6, delay: 0, easing: "ease-out", loop: false };
    if (e.target.type === "checkbox") o.anim[k] = e.target.checked;
    else if (k === "duration") o.anim[k] = Math.max(0.1, parseFloat(e.target.value) || 0.6);
    else if (k === "delay") o.anim[k] = Math.max(0, parseFloat(e.target.value) || 0);
    else o.anim[k] = e.target.value;
    if (k === "preset" && o.anim.preset === "custom" && !o.anim.kf) o.anim.kf = KF_DEFAULT();
    render();
  });

  // ---------- layers: long-press a layer (or drag its grip) to move it up or down ----------
  let lyr = null, lyrTimer = null, lyrHold = null;
  const LONG_PRESS_MS = 450;
  function cancelLyrHold() { clearTimeout(lyrTimer); lyrTimer = null; lyrHold = null; }
  function liftLayer(id, pid) {
    cancelLyrHold();
    lyr = { id, over: null, pid };
    state.selectedId = id; state.selectedIds = [id];
    render();
    const li = layersEl.querySelector(`[data-layer="${id}"]`);
    if (li) li.classList.add("lifting");
    try { navigator.vibrate && navigator.vibrate(12); } catch (_) {}
    try { layersEl.setPointerCapture(pid); } catch (_) {}
  }
  layersEl.addEventListener("pointerdown", (e) => {
    if (lyr) return;
    const li = e.target.closest("[data-layer]");
    if (!li) return;
    const id = Number(li.dataset.layer);
    if (e.target.closest("[data-grip]")) { e.preventDefault(); liftLayer(id, e.pointerId); return; }
    lyrHold = { x: e.clientX, y: e.clientY, id, pid: e.pointerId };
    lyrTimer = setTimeout(() => { const h = lyrHold; cancelLyrHold(); if (h) liftLayer(h.id, h.pid); }, LONG_PRESS_MS);
  });
  layersEl.addEventListener("pointermove", (e) => {
    if (!lyr) {
      if (lyrHold && Math.hypot(e.clientX - lyrHold.x, e.clientY - lyrHold.y) > 8) cancelLyrHold();
      return;
    }
    layersEl.querySelectorAll(".dropTarget").forEach((x) => x.classList.remove("dropTarget"));
    const t = document.elementFromPoint(e.clientX, e.clientY);
    const over = t && t.closest("[data-layer]");
    if (over) { over.classList.add("dropTarget"); lyr.over = Number(over.dataset.layer); }
  });
  // stop the list from scrolling while a layer is being dragged
  layersEl.addEventListener("touchmove", (e) => { if (lyr) e.preventDefault(); }, { passive: false });
  layersEl.addEventListener("contextmenu", (e) => { if (e.target.closest("[data-layer]")) e.preventDefault(); });
  function endLayerDrag() {
    cancelLyrHold();
    if (!lyr) return;
    const d = lyr; lyr = null;
    if (d.over != null && d.over !== d.id && RayHooks.layerDrop && RayHooks.layerDrop(d.id, d.over)) { render(); return; }
    if (d.over != null && d.over !== d.id) {
      const from = state.objects.findIndex((o) => o.id === d.id);
      const to = state.objects.findIndex((o) => o.id === d.over);
      if (from >= 0 && to >= 0) {
        pushHistory();
        const moved = state.objects.splice(from, 1)[0];
        state.objects.splice(to, 0, moved);
      }
    }
    render();
  }
  layersEl.addEventListener("pointerup", endLayerDrag);
  layersEl.addEventListener("pointercancel", endLayerDrag);
  propsEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-delkf]");
    const o = getSel();
    if (!b || !o || !o.motion) return;
    pushHistory();
    o.motion.frames.splice(Number(b.dataset.delkf), 1);
    render();
  });
  propsEl.addEventListener("toggle", (e) => {
    if (e.target.dataset && e.target.dataset.sec) openSec[e.target.dataset.sec] = e.target.open;
    if (e.target.dataset && e.target.dataset.sec === "mo") {
      const o = getSel();
      if (hasMotion(o)) { if (e.target.open) applyLivePose(o); else drawWorld(); }
    }
  }, true);

  // timeline: tap/drag the bar to scrub, tap a diamond to select it, drag a middle diamond to retime it
  let tlDrag = null;
  const moveHead = (m) => { const h = propsEl.querySelector(".tlHead"); if (h) h.style.left = (tl.t / m.dur * 100) + "%"; };
  propsEl.addEventListener("pointerdown", (e) => {
    const trk = e.target.closest(".tlTrack"), o = getSel();
    if (!trk || !hasMotion(o)) return;
    const m = o.motion, rect = trk.getBoundingClientRect(), kf = e.target.closest("[data-tlk]");
    tlDrag = { trk, m, o, idx: kf ? Number(kf.dataset.tlk) : null, x0: e.clientX, moved: false, pushed: false,
      timeAt: (x) => snapT(m, (x - rect.left) / Math.max(1, rect.width) * m.dur) };
    try { trk.setPointerCapture(e.pointerId); } catch (_) {}
    if (tlDrag.idx == null) { tl.t = tlDrag.timeAt(e.clientX); moveHead(m); applyLivePose(o); }
    else { tl.sel = tlDrag.idx; tl.t = m.frames[tlDrag.idx].t; }
  });
  propsEl.addEventListener("pointermove", (e) => {
    const d = tlDrag; if (!d) return;
    if (d.idx == null) { tl.t = d.timeAt(e.clientX); moveHead(d.m); applyLivePose(d.o); return; }
    if (!d.moved && Math.abs(e.clientX - d.x0) < 6) return;
    if (d.idx === 0 || d.idx === d.m.frames.length - 1) return; // start and end stay pinned
    const gap = 1 / (d.m.fps || 12), lo = d.m.frames[d.idx - 1].t + gap, hi = d.m.frames[d.idx + 1].t - gap;
    if (hi < lo) return;
    if (!d.pushed) { pushHistory(); d.pushed = true; }
    d.moved = true;
    const t = clamp(d.timeAt(e.clientX), lo, hi);
    d.m.frames[d.idx].t = t; tl.t = t;
    const el = d.trk.querySelector(`[data-tlk="${d.idx}"]`); if (el) el.style.left = (t / d.m.dur * 100) + "%";
    moveHead(d.m); applyLivePose(d.o);
  });
  const endTl = () => { if (!tlDrag) return; tlDrag = null; scheduleSave(); renderProps(); };
  propsEl.addEventListener("pointerup", endTl);
  propsEl.addEventListener("pointercancel", endTl);
  propsEl.addEventListener("input", (e) => {
    const k = e.target.dataset.tl;
    if (!k || k === "t") return;
    const o = getSel(); if (!hasMotion(o)) return;
    const f = o.motion.frames[tl.sel], v = parseFloat(e.target.value);
    if (!f || Number.isNaN(v)) return;
    f[k] = v;
    propsEl.querySelectorAll(`[data-tl="${k}"]`).forEach((x) => { if (x !== e.target) x.value = v; });
    tl.t = f.t; moveHead(o.motion); applyLivePose(o); scheduleSave();
  });
  propsEl.addEventListener("change", (e) => {
    if (e.target.dataset.tl !== "t") return;
    const o = getSel(); if (!hasMotion(o)) return;
    const m = o.motion, f = m.frames[tl.sel];
    if (!f || tl.sel === 0 || tl.sel === m.frames.length - 1) return;
    const gap = 1 / (m.fps || 12), lo = m.frames[tl.sel - 1].t + gap, hi = m.frames[tl.sel + 1].t - gap;
    pushHistory(); f.t = clamp(snapT(m, parseFloat(e.target.value) || f.t), lo, Math.max(lo, hi)); tl.t = f.t;
    render();
  });

  propsEl.addEventListener("change", (e) => {
    const t = e.target, o = getSel();
    if (!o) return;
    const ch = t.dataset.ch;
    if (ch) {
      pushHistory();
      if (ch === "values") o.values = t.value.split(",").map((x) => parseFloat(x)).filter((x) => isFinite(x));
      else if (ch === "dots") o.dots = t.checked;
      else o[ch] = t.value; // ckind, tmode
      render();
      return;
    }
    if (t.dataset.blk === "hidden") { pushHistory(); o.startHidden = t.checked; render(); return; }
    if (t.dataset.gr === "midOn") { pushHistory(); setGrad(o, "mid", t.checked ? ((o.grad && o.grad.mid) || "#ffd60a") : null); render(); return; }
    if (t.dataset.bi !== undefined && t.dataset.bk) {
      const tr = (o.triggers || [])[Number(t.dataset.bi)];
      if (!tr) return;
      pushHistory();
      const k = t.dataset.bk, v = t.type === "checkbox" ? t.checked : t.value;
      if (k === "act") {
        tr.act = v;
        const firstAnim = state.objects.find(hasMotion);
        tr.target = v === "goto" || v === "overlay" ? (state.screens[0] ? state.screens[0].id : "") : v === "play" ? (firstAnim ? String(firstAnim.id) : "") : "";
        if (v === "goto") Object.assign(tr, { ...FLOW_DEFAULT, ...tr });
        if (v === "wait" && tr.secs == null) tr.secs = 1;
      } else if (k === "secs") tr.secs = Math.max(0, parseFloat(v) || 0);
      else tr[k] = v;
      render();
    }
  });

  propsEl.addEventListener("click", (e) => {
    const o = getSel();
    const sw = e.target.closest("[data-sw]");
    if (sw && o) {
      pushHistory();
      const key = sw.dataset.sw, val = sw.dataset.val;
      if (key === "c2" || key === "mid") { if (o.grad) o.grad[key] = val; }
      else o[key] = val;
      render();
      return;
    }
    const db = e.target.closest("[data-delblk]");
    if (db && o && o.triggers) {
      pushHistory();
      o.triggers.splice(Number(db.dataset.delblk), 1);
      render();
    }
  });

  propsEl.addEventListener("input", (e) => {
    const t = e.target, o = getSel();
    if (!o) return;
    if (t.dataset.arcp) {
      const v = parseFloat(t.value);
      if (!isFinite(v)) return;
      if (t.dataset.arcp === "start") o.start = v % 360;
      else if (t.dataset.arcp === "sweep") o.sweep = clamp(v, 1, 360);
      else o.ratio = clamp(v / 100, 0, 0.98);
      const sp = t.previousElementSibling && t.previousElementSibling.querySelector("span");
      if (sp) sp.textContent = t.dataset.arcp === "start" ? `${Math.round(v)}°` : t.dataset.arcp === "sweep" ? `${(v / 360 * 100).toFixed(1)}%` : `${Math.round(v)}%`;
      drawWorld(); scheduleSave(); return;
    }
    if (t.dataset.ex && t.dataset.ex !== "maskBy") {
      const v = parseFloat(t.value);
      if (!isFinite(v)) return;
      o[t.dataset.ex] = clamp(v, 0, 100);
      drawWorld(); scheduleSave();
    }
  });
  propsEl.addEventListener("change", (e) => {
    const o = getSel();
    if (!o || e.target.dataset.ex !== "maskBy") return;
    pushHistory();
    if (e.target.value) o.maskBy = Number(e.target.value); else delete o.maskBy;
    render();
  });
  propsEl.addEventListener("click", (e) => {
    const fo = e.target.closest("[data-flowopen]"), o = getSel();
    if (fo && o) openConnect(o.id, Number(fo.dataset.flowopen));
  });

  // ---------- keyboard ----------
  window.addEventListener("keydown", (e) => {
    if (e.target.matches("input,textarea,select")) return;
    if (e.code === "Space") { spaceDown = true; e.preventDefault(); return; }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && key === "y") { e.preventDefault(); redo(); return; }
    if (mod && key === "g" && !e.shiftKey) { e.preventDefault(); groupSelected(); return; }
    if (mod && key === "g" && e.shiftKey) { e.preventDefault(); ungroupSelected(); return; }
    if (mod) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelected(); return; }
    if (e.key === "Enter") { finishPoly(); return; }
    if (e.key === "Escape" && state.linkFrom) { state.linkFrom = null; render(); return; }
    if (e.key === "Escape") {
      if (state.draft) { state.draft = null; render(); }
      else { state.selectedId = null; render(); }
      return;
    }
    const map = { v: "select", r: "rect", o: "ellipse", t: "text", p: "poly", h: "hand" };
    if (map[key]) setTool(map[key]);
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Space") spaceDown = false; });

  // ---------- start ----------
  render();
  // Tap the grab handle to collapse the bottom sheet, tap again to open it.
  document.getElementById("sheet").addEventListener("click", (e) => {
    if (!e.target.closest(".sheetHandle")) return;
    const sh = document.getElementById("sheet");
    sh.dataset.mini = sh.dataset.mini === "1" ? "0" : "1";
  });
  (async function init() {
    try {
      await rebuildMeta();
      let list = await UIStore.list();
      if (!list.length) {
        // Migrate the old single-slot v1 save, if there is one.
        let data = null;
        try {
          const d = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
          if (d && Array.isArray(d.objects)) data = d;
        } catch (e) { /* ignore corrupted old save */ }
        // New users start on an empty home screen (with the "Start here" hint).
        if (data) await createProject("Untitled", data);
      } else {
        await openProject(list[0].id);
      }
      renderHome();
    } catch (err) {
      flash("Storage unavailable: autosave is off.");
    }
  })();
  // Helpers the Animate workspace (animate.js) uses. Nothing else depends on this.
  window.RayApi = {
    saveBlob,
    absAt, absOf, frameAbs, poseFor, poseFromAbs, motionCSS, motionRunCSS, playsForever, iterOf, showText,
    hooks: RayHooks,
    layerKeyAt, orderKey, rootsInOrder, reorderWorld, localIdx,
    state, render, drawWorld, getSel, pushHistory, flash, scheduleSave, nodeOf, poseAt, applyPose,
    hasMotion, NEUTRAL, snapT, esc, labelOf, FLOW_DEFAULT, ACTS, rebuildPreview, easeOf, EASE_FN,
    exportHTML: () => { exportHTML(); return exportHtml; },
    setSel: (id) => { state.selectedId = id; state.selectedIds = id == null ? [] : [id]; render(); },
  };
})();
