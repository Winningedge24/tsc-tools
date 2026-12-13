/* Confluence Horizon
   Fixed, non-interactive backdrop for the public landing page.
   Sixteen architectural contour ridges recede toward a horizon. Each ridge
   is a sample of one slow multi-harmonic surface. When those harmonics
   crest together, a short emerald sheen traces the alignment and then
   fades back into the hairline. Light and dark palettes follow data-theme
   and the site's --bg / --accent tokens. */

(function () {
  "use strict";

  if (window.__tscConfluenceHorizon) return;
  window.__tscConfluenceHorizon = true;
  if (!document.body || document.body.getAttribute("data-page") !== "home") return;

  var RIDGES = 16;
  var STEPS_PER_PX = 7;
  var DPR_CAP = 2;

  var canvas = document.createElement("canvas");
  canvas.className = "confluence-horizon";
  canvas.setAttribute("aria-hidden", "true");
  canvas.setAttribute("role", "presentation");
  var skip = document.querySelector("a.skip");
  if (skip && skip.parentNode) skip.insertAdjacentElement("afterend", canvas);
  else document.body.insertBefore(canvas, document.body.firstChild);

  var ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  var ridges = [];
  var pool = [];
  var poolCursor = 0;
  var i;
  for (i = 0; i < RIDGES; i++) ridges.push([]);

  var viewW = 0;
  var viewH = 0;
  var viewDpr = 1;
  var pal = null;
  var paintedDark = null;
  var active = false;
  var reduced = false;
  var elapsed = 0.6;
  var loopOn = false;
  var rafId = 0;
  var lastStamp = 0;
  var resizeTimer = 0;
  var ready = false;
  var paintAttr = "";
  var motionAttr = "";

  var pointerX = 0;
  var pointerY = 0;
  var targetX = 0;
  var targetY = 0;

  var scratchX = [];
  var scratchY = [];

  var motionQuery = null;
  try { motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)"); }
  catch (err) { motionQuery = null; }

  function clamp01(v) {
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function rgba(rgb, a) {
    var v = clamp01(a);
    return "rgba(" + (rgb[0] | 0) + "," + (rgb[1] | 0) + "," + (rgb[2] | 0) + "," + v.toFixed(3) + ")";
  }

  function mix(a, b, t) {
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t
    ];
  }

  function parseColor(input) {
    var s = (input || "").replace(/\s+/g, "");
    var hex = s.charAt(0) === "#" ? s.slice(1) : "";
    if (hex.length === 3) {
      hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    }
    if (hex.length === 6 && /^[0-9a-fA-F]+$/.test(hex)) {
      var n = parseInt(hex, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    var m = s.match(/^rgba?\((\d+),(\d+),(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return null;
  }

  function readToken(name, fallback) {
    var value = "";
    try { value = getComputedStyle(document.documentElement).getPropertyValue(name); }
    catch (err) { value = ""; }
    value = (value || "").trim();
    return value || fallback;
  }

  function buildPalette() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    var bgFallback = dark ? "#101418" : "#f4f6f8";
    var accentFallback = dark ? "#1f8a80" : "#0f5c56";
    var bgRgb = parseColor(readToken("--bg", bgFallback)) || (dark ? [16, 20, 24] : [244, 246, 248]);
    var accent = parseColor(readToken("--accent", accentFallback)) || (dark ? [31, 138, 128] : [15, 92, 86]);
    paintedDark = dark;
    if (dark) {
      pal = {
        dark: true,
        bg: "rgb(" + bgRgb[0] + "," + bgRgb[1] + "," + bgRgb[2] + ")",
        bgRgb: bgRgb,
        far: [124, 144, 158],
        near: [196, 208, 216],
        alphaFar: 0.46,
        alphaNear: 0.78,
        halo: accent,
        mid: [96, 186, 174],
        core: [206, 236, 228],
        hazeAlpha: 0.085
      };
    } else {
      pal = {
        dark: false,
        bg: "rgb(" + bgRgb[0] + "," + bgRgb[1] + "," + bgRgb[2] + ")",
        bgRgb: bgRgb,
        far: [104, 128, 122],
        near: [48, 76, 78],
        alphaFar: 0.5,
        alphaNear: 0.8,
        halo: accent,
        mid: [14, 112, 102],
        core: [11, 84, 78],
        hazeAlpha: 0.035
      };
    }
  }

  function wantsField() {
    var root = document.documentElement;
    if (root.classList.contains("tsc-signed-in")) return false;
    var gate = root.getAttribute("data-gate");
    if (gate === "in" || gate === "pending") return false;
    return true;
  }

  function pixelRatio() {
    var dpr = window.devicePixelRatio || 1;
    if (dpr < 1) dpr = 1;
    if (dpr > DPR_CAP) dpr = DPR_CAP;
    return dpr;
  }

  function point(x, y, sheen) {
    var p = pool[poolCursor];
    if (!p) {
      p = { x: 0, y: 0, sheen: 0 };
      pool[poolCursor] = p;
    }
    p.x = x;
    p.y = y;
    p.sheen = sheen;
    poolCursor += 1;
    return p;
  }

  /* Shared surface. depth 0 sits on the horizon, depth 1 is the foreground.
     Screen wavelength stretches as ridges approach, which is the perspective. */
  function sampleField(worldX, depth, seconds) {
    var freq = 1 + (1 - depth) * 0.42;
    var p1 = worldX * 2.45 * freq + depth * 1.65 + seconds * 0.062;
    var p2 = worldX * 5.85 * freq - depth * 2.15 + 0.45 - seconds * 0.091;
    var p3 = worldX * 10.4 * freq + depth * 0.85 + seconds * 0.041;
    var s1 = Math.sin(p1);
    var s2 = Math.sin(p2);
    var s3 = Math.sin(p3);
    var envelope = 0.8 + 0.2 * Math.sin(worldX * 0.82 * freq + depth * 1.25 + seconds * 0.028);
    var h = (s1 * 0.62 + s2 * 0.26 + s3 * 0.12) * envelope;
    var align = (Math.cos(p1 - p2) + Math.cos(p2 - p3) + Math.cos(p1 - p3)) / 3;
    var sheen = smoothstep(0.64, 0.9, align) * smoothstep(0.14, 0.66, h);
    return { h: h, sheen: sheen };
  }

  function verticalMask(y, h) {
    var u = y / h;
    return smoothstep(0.035, 0.12, u) * (1 - smoothstep(0.9, 1, u));
  }

  function buildRidge(index, seconds) {
    var depth = index / (RIDGES - 1);
    var space = Math.pow(depth, 1.55);
    var horizon = viewH * (0.15 + pointerY * 0.012);
    var front = viewH * (0.92 + pointerY * 0.014);
    var baseY = horizon + (front - horizon) * space;
    var amp = viewH * (0.0075 + 0.028 * space);
    var span = viewW * (0.84 + 0.92 * depth);
    var shiftX = pointerX * (6 + 16 * depth);
    var shiftY = pointerY * (3 + 8 * depth);
    var steps = Math.max(72, Math.round(viewW / STEPS_PER_PX));
    var ridge = ridges[index];
    var n = 0;
    var s;
    for (s = 0; s <= steps; s++) {
      var u = s / steps;
      var worldX = (u - 0.5) * 2;
      var field = sampleField(worldX + seconds * 0.018, depth, seconds);
      var x = viewW * 0.5 + shiftX + worldX * span * 0.5;
      var bow = worldX * worldX * amp * 0.62;
      var y = baseY + field.h * amp + bow + shiftY;
      ridge[n++] = point(x, y, field.sheen);
    }
    ridge.length = n;
    bloomSheen(ridge);
    var p;
    for (p = 0; p < ridge.length; p++) ridge[p].sheen *= verticalMask(ridge[p].y, viewH);
    return {
      depth: depth,
      alpha: (pal.alphaFar + (pal.alphaNear - pal.alphaFar) * depth) * verticalMask(baseY, viewH),
      width: 0.8 + 0.45 * depth,
      color: mix(pal.far, pal.near, depth)
    };
  }

  /* Spread a tight phase alignment into a short ribbon so the sheen
     eases on and off instead of sparking a single pixel. */
  function bloomSheen(ridge) {
    var n = ridge.length;
    if (n < 5) return;
    var raw = new Array(n);
    var prefix = new Array(n + 1);
    var i;
    prefix[0] = 0;
    for (i = 0; i < n; i++) {
      raw[i] = ridge[i].sheen;
      prefix[i + 1] = prefix[i] + raw[i];
    }
    var radius = Math.max(10, (n / 20) | 0);
    var acc = new Array(n);
    for (i = 0; i < n; i++) {
      var a = i - radius;
      var b = i + radius;
      if (a < 0) a = 0;
      if (b > n - 1) b = n - 1;
      acc[i] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
    prefix[0] = 0;
    for (i = 0; i < n; i++) prefix[i + 1] = prefix[i] + acc[i];
    for (i = 0; i < n; i++) {
      var a = i - radius;
      var b = i + radius;
      if (a < 0) a = 0;
      if (b > n - 1) b = n - 1;
      var blurred = (prefix[b + 1] - prefix[a]) / (b - a + 1);
      var v = blurred * 2.15;
      if (v < raw[i]) v = raw[i];
      if (v > 1) v = 1;
      ridge[i].sheen = v;
    }
  }

  function strokeRidge(pts, color, alpha, width) {
    if (pts.length < 2 || alpha < 0.02) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    var i;
    for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = rgba(color, alpha);
    ctx.stroke();
  }

  function flushSheen(level, rgb, alphaMul, width) {
    if (level < 0 || scratchX.length < 2) {
      scratchX.length = 0;
      scratchY.length = 0;
      return;
    }
    ctx.beginPath();
    ctx.moveTo(scratchX[0], scratchY[0]);
    var i;
    for (i = 1; i < scratchX.length; i++) ctx.lineTo(scratchX[i], scratchY[i]);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = rgba(rgb, alphaMul * ((level + 1) / 6));
    ctx.stroke();
    scratchX.length = 0;
    scratchY.length = 0;
  }

  function paintSheenLayer(pts, width, rgb, alphaMul, minA) {
    var level = -1;
    var i;
    for (i = 1; i < pts.length; i++) {
      var a = (pts[i - 1].sheen + pts[i].sheen) * 0.5;
      var next = a < minA ? -1 : Math.min(5, (a * 6) | 0);
      if (next !== level) {
        flushSheen(level, rgb, alphaMul, width);
        level = next;
        if (next >= 0) {
          scratchX.push(pts[i - 1].x);
          scratchY.push(pts[i - 1].y);
        }
      }
      if (next >= 0) {
        scratchX.push(pts[i].x);
        scratchY.push(pts[i].y);
      }
    }
    flushSheen(level, rgb, alphaMul, width);
  }

  function paintSheen(pts, width) {
    paintSheenLayer(pts, width * 8, pal.halo, pal.dark ? 0.42 : 0.3, 0.08);
    paintSheenLayer(pts, width * 3, pal.mid, pal.dark ? 0.62 : 0.58, 0.08);
    paintSheenLayer(pts, Math.max(0.8, width), pal.core, pal.dark ? 0.9 : 0.96, 0.08);
  }

  function paintAtmosphere() {
    var horizon = viewH * (0.15 + pointerY * 0.012);
    var top = Math.max(0, horizon - viewH * 0.05);
    var g = ctx.createLinearGradient(0, top, 0, horizon + viewH * 0.46);
    g.addColorStop(0, rgba(pal.halo, 0));
    g.addColorStop(0.4, rgba(pal.halo, pal.hazeAlpha));
    g.addColorStop(1, rgba(pal.halo, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, top, viewW, viewH * 0.52);
  }

  /* Soften the field behind the centered hero type so hairlines stay
     visible around the headline without cutting through the letters. */
  function paintReadabilityWell() {
    var cx = viewW * 0.5;
    var cy = viewH * 0.3;
    var rx = Math.min(viewW * 0.36, 470);
    var ry = Math.min(viewH * 0.24, 196);
    if (rx < 48 || ry < 48) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx / ry, 1);
    var g = ctx.createRadialGradient(0, 0, ry * 0.1, 0, 0, ry);
    g.addColorStop(0, rgba(pal.bgRgb, pal.dark ? 0.62 : 0.82));
    g.addColorStop(0.38, rgba(pal.bgRgb, pal.dark ? 0.28 : 0.4));
    g.addColorStop(1, rgba(pal.bgRgb, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, ry, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function paintVignette() {
    var bg = pal.bgRgb;
    var edge = rgba(bg, 1);
    var clear = rgba(bg, 0);
    var hx = ctx.createLinearGradient(0, 0, viewW, 0);
    hx.addColorStop(0, edge);
    hx.addColorStop(0.055, rgba(bg, 0.78));
    hx.addColorStop(0.14, clear);
    hx.addColorStop(0.86, clear);
    hx.addColorStop(0.945, rgba(bg, 0.78));
    hx.addColorStop(1, edge);
    ctx.fillStyle = hx;
    ctx.fillRect(0, 0, viewW, viewH);

    var hy = ctx.createLinearGradient(0, 0, 0, viewH);
    hy.addColorStop(0, edge);
    hy.addColorStop(0.04, rgba(bg, 0.4));
    hy.addColorStop(0.105, clear);
    hy.addColorStop(0.84, clear);
    hy.addColorStop(0.94, rgba(bg, 0.8));
    hy.addColorStop(1, edge);
    ctx.fillStyle = hy;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  function drawFrame() {
    if (!pal || viewW < 2 || viewH < 2) return;
    ctx.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, viewW, viewH);
    paintAtmosphere();

    poolCursor = 0;
    var seconds = reduced ? 3.2 : elapsed;
    var metas = [];
    var r;
    for (r = 0; r < RIDGES; r++) metas.push(buildRidge(r, seconds));
    for (r = 0; r < RIDGES; r++) {
      strokeRidge(ridges[r], metas[r].color, metas[r].alpha, metas[r].width);
      paintSheen(ridges[r], metas[r].width);
    }
    paintReadabilityWell();
    paintVignette();

    if (!ready) {
      ready = true;
      canvas.setAttribute("data-ready", "1");
    }
    var paintNow = pal.dark ? "dark" : "light";
    var motionNow = reduced || document.hidden || !loopOn ? "still" : "run";
    if (paintNow !== paintAttr) {
      paintAttr = paintNow;
      canvas.setAttribute("data-paint", paintNow);
    }
    if (motionNow !== motionAttr) {
      motionAttr = motionNow;
      canvas.setAttribute("data-motion", motionNow);
    }
  }

  function layout() {
    if (!active) return;
    var w = canvas.clientWidth | 0;
    var h = canvas.clientHeight | 0;
    if (w < 2 || h < 2) return;
    var dpr = pixelRatio();
    var bw = Math.round(w * dpr);
    var bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    viewW = w;
    viewH = h;
    viewDpr = dpr;
  }

  function tick(now) {
    if (!loopOn) return;
    if (document.hidden) {
      stopLoop();
      canvas.setAttribute("data-motion", "still");
      return;
    }
    if (!lastStamp) lastStamp = now;
    var dt = (now - lastStamp) / 1000;
    lastStamp = now;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    elapsed += dt;
    var k = 1 - Math.exp(-dt / 1.7);
    pointerX += (targetX - pointerX) * k;
    pointerY += (targetY - pointerY) * k;
    drawFrame();
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (loopOn || reduced || !active || document.hidden) return;
    loopOn = true;
    lastStamp = 0;
    canvas.setAttribute("data-motion", "run");
    rafId = window.requestAnimationFrame(tick);
  }

  function stopLoop() {
    loopOn = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
    lastStamp = 0;
  }

  function present() {
    layout();
    if (!active) return;
    if (reduced || document.hidden) drawFrame();
    else startLoop();
  }

  function syncFromRoot() {
    var nowActive = wantsField();
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    var themeChanged = pal && dark !== paintedDark;
    if (!pal || dark !== paintedDark) buildPalette();
    if (nowActive !== active) {
      active = nowActive;
      if (!active) {
        stopLoop();
        canvas.setAttribute("data-motion", "still");
        return;
      }
      present();
      return;
    }
    if (themeChanged && active) drawFrame();
  }

  function onPointerMove(event) {
    if (reduced || !active || !viewW || !viewH) return;
    var nx = (event.clientX / viewW - 0.5) * 2;
    var ny = (event.clientY / viewH - 0.5) * 2;
    if (nx > 1) nx = 1;
    else if (nx < -1) nx = -1;
    if (ny > 1) ny = 1;
    else if (ny < -1) ny = -1;
    if (Math.abs(nx - targetX) < 0.006 && Math.abs(ny - targetY) < 0.006) return;
    targetX = nx;
    targetY = ny;
  }

  function releasePointer(event) {
    if (event && event.relatedTarget) return;
    targetX = 0;
    targetY = 0;
  }

  function onMotionChange() {
    reduced = !!(motionQuery && motionQuery.matches);
    if (!active) return;
    if (reduced) {
      stopLoop();
      pointerX = pointerY = targetX = targetY = 0;
      drawFrame();
    } else if (!document.hidden) startLoop();
  }

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerout", releasePointer, { passive: true });
  window.addEventListener("blur", function () {
    targetX = 0;
    targetY = 0;
  });
  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      layout();
      if (active && !loopOn) drawFrame();
    }, 150);
  }, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopLoop();
      canvas.setAttribute("data-motion", "still");
      return;
    }
    if (!active) return;
    if (reduced) drawFrame();
    else startLoop();
  });

  if (motionQuery) {
    if (motionQuery.addEventListener) motionQuery.addEventListener("change", onMotionChange);
    else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
  }

  var rootObserver = new MutationObserver(syncFromRoot);
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-gate", "class"]
  });

  reduced = !!(motionQuery && motionQuery.matches);
  active = wantsField();
  buildPalette();
  present();
})();
