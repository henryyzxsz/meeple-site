// Floating game pieces behind every page: dice, gems and tokens that drift, turn, and lean away from the pointer.
// Plain WebGL with no library, so the page loads one small file. It draws only while the tab is visible, slows to a
// stop and dims while a game is live (the game sets data-live on <html>), turns calm where a page asks for it
// (<body data-depth="calm">), and draws a single still frame for visitors who prefer reduced motion.
// Without WebGL nothing changes: the page keeps its plain background and solid cards.
(function () {
  "use strict";
  if (window.__meepleDepth) return; window.__meepleDepth = true;
  var root = document.documentElement;

  // ---- Shapes: each is a list of points and its faces (outward, any polygon). Edges come from the faces.
  var T = (1 + Math.sqrt(5)) / 2;
  var SHAPES = {
    cube: { v: [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]], f: [[0,3,2,1],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,4,7,3]], r: 0.62 },
    octa: { v: [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]], f: [[0,2,4],[2,1,4],[1,3,4],[3,0,4],[2,0,5],[1,2,5],[3,1,5],[0,3,5]], r: 1.05 },
    tetra: { v: [[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]], f: [[0,1,2],[0,3,1],[0,2,3],[1,3,2]], r: 0.62 },
    ico: { v: [[-1,T,0],[1,T,0],[-1,-T,0],[1,-T,0],[0,-1,T],[0,1,T],[0,-1,-T],[0,1,-T],[T,0,-1],[T,0,1],[-T,0,-1],[-T,0,1]],
      f: [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]], r: 0.55 }
  };
  var KINDS = ["cube", "octa", "ico", "cube", "tetra", "octa", "ico", "cube"];
  var PALETTE = {
    dark: [[0.36,0.55,1.0],[0.56,0.48,1.0],[0.25,0.81,0.62],[1.0,0.70,0.36],[1.0,0.48,0.54]],
    light: [[0.18,0.38,0.84],[0.42,0.33,0.85],[0.12,0.54,0.41],[0.78,0.48,0.10],[0.82,0.34,0.29]]
  };

  function sub(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
  function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; }
  function build(shape) {
    var v = shape.v.map(function (p) { return [p[0]*shape.r, p[1]*shape.r, p[2]*shape.r]; }), tri = [], line = [], seen = {};
    shape.f.forEach(function (face) {
      var c = [0,0,0]; face.forEach(function (i) { c[0] += v[i][0]; c[1] += v[i][1]; c[2] += v[i][2]; });
      var n = norm(cross(sub(v[face[1]], v[face[0]]), sub(v[face[2]], v[face[0]])));
      var out = n[0]*c[0] + n[1]*c[1] + n[2]*c[2] > 0, list = out ? face : face.slice().reverse(); if (!out) n = [-n[0], -n[1], -n[2]];
      for (var k = 1; k < list.length - 1; k++) [list[0], list[k], list[k+1]].forEach(function (i) { tri.push(v[i][0], v[i][1], v[i][2], n[0], n[1], n[2]); });
      for (var e = 0; e < face.length; e++) { var a = face[e], b = face[(e+1) % face.length], key = Math.min(a,b) + "-" + Math.max(a,b); if (!seen[key]) { seen[key] = 1; line.push(v[a][0], v[a][1], v[a][2], v[b][0], v[b][1], v[b][2]); } }
    });
    return { tri: new Float32Array(tri), line: new Float32Array(line) };
  }

  var SOLID_V = "attribute vec3 p;attribute vec3 n;uniform mat4 m;uniform mat3 r;uniform mat4 vp;varying vec3 vn;varying vec3 vw;void main(){vec4 w=m*vec4(p,1.0);vw=w.xyz;vn=r*n;gl_Position=vp*w;}";
  var SOLID_F = "precision mediump float;uniform vec3 c;uniform float a;uniform vec3 eye;uniform float rim;varying vec3 vn;varying vec3 vw;" +
    "void main(){vec3 N=normalize(vn),V=normalize(eye-vw),L=normalize(vec3(-0.45,0.75,0.5));float d=max(dot(N,L),0.0),f=pow(1.0-max(dot(N,V),0.0),2.0),s=pow(max(dot(reflect(-L,N),V),0.0),24.0);" +
    "vec3 col=c*(0.42+0.58*d)+vec3(s*0.35)+mix(c,vec3(1.0),0.55)*f*rim;gl_FragColor=vec4(col*a,a);}";
  var LINE_V = "attribute vec3 p;uniform mat4 m;uniform mat4 vp;void main(){gl_Position=vp*(m*vec4(p,1.0));}";
  var LINE_F = "precision mediump float;uniform vec3 c;uniform float a;void main(){gl_FragColor=vec4(c*a,a);}";
  var GLOW_V = "attribute vec2 q;uniform vec3 at;uniform float s;uniform mat4 pr;varying vec2 vq;void main(){vq=q;gl_Position=pr*vec4(at+vec3(q*s,0.0),1.0);}";
  var GLOW_F = "precision mediump float;uniform vec3 c;uniform float k;uniform float cover;varying vec2 vq;void main(){float r=length(vq);float g=exp(-r*r*4.0)*clamp(1.0-r,0.0,1.0)*k;gl_FragColor=vec4(c*g,g*cover);}";

  function start() {
    if (!document.body || document.body.getAttribute("data-depth") === "off" || !window.WebGLRenderingContext) return;
    // The glass look switches on at once; the shapes join when the browser has a spare moment, fading in.
    root.classList.add("x-depth-on");
    (window.requestIdleCallback || function (f) { return setTimeout(f, 150); })(begin, { timeout: 1200 });
  }
  function begin() {
    var canvas = document.createElement("canvas");
    canvas.className = "x-depth"; canvas.setAttribute("aria-hidden", "true");
    var gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, depth: true, powerPreference: "low-power" });
    if (!gl) { root.classList.remove("x-depth-on"); return; }
    var small = matchMedia("(max-width: 750px), (pointer: coarse)").matches;
    var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches || root.getAttribute("data-motion") === "reduced"; };
    document.body.insertBefore(canvas, document.body.firstChild);

    function program(vs, fs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); gl.attachShader(p, sh); });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("depth: shader did not build");
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), at = {}, na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), i, info;
      for (i = 0; i < n; i++) { info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
      for (i = 0; i < na; i++) { info = gl.getActiveAttrib(p, i); at[info.name] = gl.getAttribLocation(p, info.name); }
      return { p: p, u: u, a: at };
    }
    var solid, lines, glow, meshes, quad, shapes, ready = false;
    function setup() {
      solid = program(SOLID_V, SOLID_F); lines = program(LINE_V, LINE_F); glow = program(GLOW_V, GLOW_F);
      meshes = {};
      Object.keys(SHAPES).forEach(function (k) {
        var g = build(SHAPES[k]), t = gl.createBuffer(), l = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, t); gl.bufferData(gl.ARRAY_BUFFER, g.tri, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, l); gl.bufferData(gl.ARRAY_BUFFER, g.line, gl.STATIC_DRAW);
        meshes[k] = { t: t, tn: g.tri.length / 6, l: l, ln: g.line.length / 3 };
      });
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      ready = true;
    }

    // ---- The pieces: spread evenly over the screen at different depths, each with its own drift and spin.
    var count = small ? 6 : 14, seed = 7;
    var rand = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    shapes = [];
    // Bigger, nearer pieces keep to the sides; the ones behind the reading column sit far back, small and faint.
    var cols = small ? 2 : 4, rows = Math.ceil(count / cols), centers = small ? [0.1, 0.9] : [0.06, 0.34, 0.66, 0.94];
    for (var i = 0; i < count; i++) {
      var col = i % cols, middle = !small && (col === 1 || col === 2);
      var cx = centers[col] + (rand() - 0.5) * (small ? 0.16 : 0.14), cy = (Math.floor(i / cols) + 0.15 + rand() * 0.7) / rows;
      var ax = norm([rand() - 0.5, rand() - 0.5, rand() - 0.5]);
      // A phone screen is all reading column, so there every piece is small and set back.
      shapes.push({ kind: KINDS[i % KINDS.length], color: i % 5, u: cx, v: cy, z: small ? -6.5 + rand() * 3.5 : middle ? -6.5 + rand() * 2.5 : -4 + rand() * 5, size: small ? 0.34 + rand() * 0.22 : middle ? 0.45 + rand() * 0.3 : 0.5 + rand() * 0.45, faint: small ? 0.75 : middle ? 0.6 : 1,
        axis: ax, angle: rand() * 6.28, spin: (0.12 + rand() * 0.28) * (rand() < 0.5 ? -1 : 1), rise: 0.012 + rand() * 0.018, sway: rand() * 6.28,
        push: [0, 0], wob: 0 });
    }
    shapes.sort(function (a, b) { return a.z - b.z; });

    // ---- Matrices (column-major, as WebGL reads them).
    var W = 1, H = 1, aspect = 1, fov = 45 * Math.PI / 180, cam = 10;
    function perspective() { var f = 1 / Math.tan(fov / 2), nr = 0.1, fr = 60; return [f/aspect,0,0,0, 0,f,0,0, 0,0,(fr+nr)/(nr-fr),-1, 0,0,2*fr*nr/(nr-fr),0]; }
    function mul(a, b) { var o = new Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3]; } return o; }
    function rotation(ax, t) { var c = Math.cos(t), s = Math.sin(t), k = 1 - c, x = ax[0], y = ax[1], z = ax[2];
      return [c+x*x*k, y*x*k+z*s, z*x*k-y*s, x*y*k-z*s, c+y*y*k, z*y*k+x*s, x*z*k+y*s, y*z*k-x*s, c+z*z*k]; }

    function resize() {
      var ratio = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
      W = Math.max(1, Math.round(canvas.clientWidth * ratio)); H = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      aspect = W / H; gl.viewport(0, 0, W, H);
    }

    // ---- What the page wants right now: full motion, calm, or stopped (live game); and the theme's colors.
    var pointer = [0, 0], eased = [0, 0], scroll = window.scrollY, easedScroll = scroll, speed = 1, fade = 0, shown = 0, last = 0, clock = 0, frame = 0, running = false;
    function mood() {
      if (root.hasAttribute("data-live")) return { speed: 0, fade: 0.35 };
      if (document.body.getAttribute("data-depth") === "calm") return { speed: 0.35, fade: 0.7 };
      return { speed: 1, fade: 1 };
    }
    function dark() { return root.getAttribute("data-theme") === "dark"; }

    function draw() {
      var d = dark(), pal = d ? PALETTE.dark : PALETTE.light;
      var P = perspective(), camX = eased[0] * 0.55, camY = eased[1] * 0.4;
      var V = [1,0,0,0, 0,1,0,0, 0,0,1,0, -camX, -camY, -cam, 1], VP = mul(P, V);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      var half = Math.tan(fov / 2), placed = shapes.map(function (s) {
        var depth = cam - s.z, hh = half * depth, hw = hh * aspect;
        // Drift upward and wrap, so the screen never empties; nearer pieces move a little more with scrolling.
        var v = (s.v + s.rise * clock + easedScroll * (0.00012 + 0.00006 * (s.z + 6))) % 1; if (v < 0) v += 1;
        var x = (s.u * 2 - 1) * hw * 1.08 + Math.sin(clock * 0.21 + s.sway) * 0.25 + s.push[0], y = (v * 2 - 1) * hh * 1.18 + s.push[1];
        return { s: s, x: x, y: y, z: s.z };
      });
      // Glow behind each piece.
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.useProgram(glow.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(glow.a.q); gl.vertexAttribPointer(glow.a.q, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(glow.u.pr, false, P); gl.uniform1f(glow.u.cover, d ? 0 : 0.55);
      placed.forEach(function (o) { var c = pal[o.s.color];
        gl.uniform3f(glow.u.at, o.x - camX, o.y - camY, o.z - cam); gl.uniform1f(glow.u.s, o.s.size * 2.6); gl.uniform3fv(glow.u.c, c); gl.uniform1f(glow.u.k, (d ? 0.36 : 0.2) * o.s.faint);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
      gl.disableVertexAttribArray(glow.a.q);
      // The pieces themselves, then their edges.
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE);
      gl.useProgram(solid.p); gl.uniformMatrix4fv(solid.u.vp, false, VP); gl.uniform3f(solid.u.eye, camX, camY, cam); gl.uniform1f(solid.u.rim, d ? 0.9 : 0.5);
      gl.enableVertexAttribArray(solid.a.p); gl.enableVertexAttribArray(solid.a.n);
      var models = placed.map(function (o) {
        var s = o.s, R = rotation(s.axis, s.angle), k = s.size;
        var M = [R[0]*k,R[1]*k,R[2]*k,0, R[3]*k,R[4]*k,R[5]*k,0, R[6]*k,R[7]*k,R[8]*k,0, o.x,o.y,o.z,1], mesh = meshes[s.kind];
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.t); gl.vertexAttribPointer(solid.a.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(solid.a.n, 3, gl.FLOAT, false, 24, 12);
        gl.uniformMatrix4fv(solid.u.m, false, M); gl.uniformMatrix3fv(solid.u.r, false, R); gl.uniform3fv(solid.u.c, pal[s.color]); gl.uniform1f(solid.u.a, (d ? 0.62 : 0.38) * s.faint);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.tn);
        return M;
      });
      gl.disableVertexAttribArray(solid.a.n); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(lines.p); gl.uniformMatrix4fv(lines.u.vp, false, VP); gl.enableVertexAttribArray(lines.a.p);
      placed.forEach(function (o, i) { var mesh = meshes[o.s.kind], c = pal[o.s.color];
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.l); gl.vertexAttribPointer(lines.a.p, 3, gl.FLOAT, false, 0, 0);
        gl.uniformMatrix4fv(lines.u.m, false, models[i]); gl.uniform3f(lines.u.c, Math.min(1, c[0] + 0.3), Math.min(1, c[1] + 0.3), Math.min(1, c[2] + 0.3)); gl.uniform1f(lines.u.a, (d ? 0.45 : 0.3) * o.s.faint);
        gl.drawArrays(gl.LINES, 0, mesh.ln); });
      gl.disableVertexAttribArray(lines.a.p);
      return placed;
    }

    function step(now) {
      frame = 0; if (!running) return;
      var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      var want = mood();
      // Easing toward a stop is quicker than easing back to life, so a game gets a still background within about two seconds.
      speed += (want.speed - speed) * Math.min(1, dt * (want.speed === 0 ? 3 : 1.6)); fade += (want.fade - fade) * Math.min(1, dt * 2.6);
      if (Math.abs(speed - want.speed) < 0.004) speed = want.speed;
      if (Math.abs(fade - shown) > 0.004) { shown = fade; canvas.style.opacity = fade.toFixed(3); }
      clock += dt * speed;
      eased[0] += (pointer[0] - eased[0]) * Math.min(1, dt * 2.5 * speed); eased[1] += (pointer[1] - eased[1]) * Math.min(1, dt * 2.5 * speed);
      easedScroll += (scroll - easedScroll) * Math.min(1, dt * 4);
      var placed = draw(), px = pointer[0], py = pointer[1];
      // Pieces near the pointer lean away and spin a little faster, then settle back.
      placed.forEach(function (o) {
        var s = o.s, depth = cam - s.z, sx = (o.x - eased[0] * 0.55) / (Math.tan(fov / 2) * depth * aspect), sy = (o.y - eased[1] * 0.4) / (Math.tan(fov / 2) * depth);
        var dx = sx - px, dy = sy - py, dist = Math.hypot(dx * aspect, dy), near = Math.max(0, 1 - dist / 0.35) * speed;
        s.push[0] += ((near ? dx / (dist || 1) * near * 0.6 : 0) - s.push[0]) * Math.min(1, dt * 2);
        s.push[1] += ((near ? dy / (dist || 1) * near * 0.6 : 0) - s.push[1]) * Math.min(1, dt * 2);
        s.wob += (near * 2.2 - s.wob) * Math.min(1, dt * 3);
        s.angle += (s.spin * (1 + s.wob)) * dt * speed;
      });
      // A live game: once everything has settled, stop drawing until something changes.
      if (speed === 0 && Math.abs(fade - want.fade) < 0.005) { fade = shown = want.fade; canvas.style.opacity = String(want.fade); running = false; last = 0; return; }
      frame = requestAnimationFrame(step);
    }
    function wake() {
      if (!ready || document.hidden) return;
      if (reduce()) { running = false; if (frame) cancelAnimationFrame(frame); frame = 0; var m = mood(); fade = shown = m.fade; canvas.style.opacity = String(m.fade); draw(); return; }
      if (!running) { running = true; last = 0; frame = requestAnimationFrame(step); }
    }
    function sleep() { running = false; if (frame) cancelAnimationFrame(frame); frame = 0; }

    // If this device can't build the shapes, step aside and leave the plain page.
    try { setup(); } catch (e) { canvas.remove(); root.classList.remove("x-depth-on"); return; }
    resize(); wake();
    var resizing = 0, idle = function () { return !running && !root.hasAttribute("data-live") && !reduce(); };
    window.addEventListener("resize", function () { clearTimeout(resizing); resizing = setTimeout(function () { resize(); if (running) return; if (reduce()) wake(); else { running = true; last = 0; frame = requestAnimationFrame(step); } }, 120); });
    window.addEventListener("pointermove", function (e) { if (e.pointerType === "touch") return; pointer[0] = e.clientX / innerWidth * 2 - 1; pointer[1] = -(e.clientY / innerHeight * 2 - 1); if (idle()) wake(); }, { passive: true });
    window.addEventListener("scroll", function () { scroll = window.scrollY; if (idle()) wake(); }, { passive: true });
    document.addEventListener("visibilitychange", function () { if (document.hidden) sleep(); else wake(); });
    // Theme switches, a game starting or ending, and the page's calm setting all just wake the loop; it eases to the new state.
    new MutationObserver(function () { if (reduce()) wake(); else if (!running) wake(); }).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-live", "data-motion"] });
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", function () { sleep(); wake(); });
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; sleep(); });
    canvas.addEventListener("webglcontextrestored", function () { setup(); resize(); wake(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
