// Latar belakang: lembaran kertas beterbangan yang terdorong oleh mouse,
// ditambah satu pesawat kertas yang mengikuti kursor. Klik area kosong = hembusan angin.
(() => {
  const canvas = document.getElementById("kertas");
  const ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const mouse = { x: 0, y: 0, vx: 0, vy: 0, seen: false };
  const plane = { x: -60, y: 120, vx: 2, vy: 0, trail: [] };
  let w = 0, h = 0, sheets = [], last = 0;
  const rand = (a, b) => a + Math.random() * (b - a);

  function sheet() {
    const z = rand(.45, 1);                       // kedalaman: kecil = jauh
    return { z, x: rand(0, w), y: rand(0, h), vx: 0, vy: 0, angle: rand(0, 6.3),
      spin: rand(-.008, .008), flip: rand(0, 6.3), size: 46 * z };
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = w * ratio; canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const total = Math.max(18, Math.min(60, Math.round(w * h / 24000)));
    sheets = Array.from({ length: total }, sheet).sort((a, b) => a.z - b.z);
    draw();
  }

  function push(x, y, radius, force) {
    for (const s of sheets) {
      const dx = s.x - x, dy = s.y - y, d = Math.hypot(dx, dy) || 1;
      if (d > radius) continue;
      const f = (1 - d / radius) * force * s.z;
      s.vx += dx / d * f; s.vy += dy / d * f;
      s.spin += rand(-.012, .012) * f;
    }
  }

  function update(step) {
    if (mouse.seen) {
      push(mouse.x, mouse.y, 170, .5 * step);
      for (const s of sheets)                     // ikut terseret arah gerakan mouse
        if (Math.hypot(s.x - mouse.x, s.y - mouse.y) < 190) {
          s.vx += mouse.vx * .018 * s.z; s.vy += mouse.vy * .018 * s.z;
        }
    }
    mouse.vx *= .85; mouse.vy *= .85;
    for (const s of sheets) {
      s.vx *= .96; s.vy *= .96;
      s.x += (s.vx + .35 * s.z + Math.sin(s.flip) * .3) * step;
      s.y += (s.vy - .25 * s.z + Math.cos(s.flip * .7) * .3) * step;
      s.angle += s.spin * step;
      s.spin = s.spin * .99 + Math.sign(s.spin) * .00006;
      s.flip += .018 * step;
      const m = 60;                               // keluar layar, masuk dari sisi seberang
      if (s.x > w + m) s.x = -m; else if (s.x < -m) s.x = w + m;
      if (s.y > h + m) s.y = -m; else if (s.y < -m) s.y = h + m;
    }
    const t = performance.now() / 1000;
    const tx = mouse.seen ? mouse.x : w * (.5 + .38 * Math.cos(t * .35));
    const ty = mouse.seen ? mouse.y : h * (.45 + .3 * Math.sin(t * .6));
    plane.vx = (plane.vx + (tx - plane.x) * .0016 * step) * .965;
    plane.vy = (plane.vy + (ty - plane.y) * .0016 * step) * .965;
    plane.x += plane.vx * step; plane.y += plane.vy * step;
    plane.trail.push([plane.x, plane.y]);
    if (plane.trail.length > 26) plane.trail.shift();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    for (const s of sheets) {
      const pw = s.size * (.35 + .65 * Math.abs(Math.cos(s.flip))), ph = s.size * 1.35;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = .2 + .55 * s.z;
      ctx.fillStyle = Math.cos(s.flip) > 0 ? "#f6efdc" : "#d9cfb6";
      const fold = pw * .28;
      ctx.beginPath();                            // kertas dengan sudut terlipat
      ctx.moveTo(-pw / 2, -ph / 2); ctx.lineTo(pw / 2 - fold, -ph / 2);
      ctx.lineTo(pw / 2, -ph / 2 + fold); ctx.lineTo(pw / 2, ph / 2);
      ctx.lineTo(-pw / 2, ph / 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#6f7f95";
      for (let i = 0; i < 5; i++)                 // baris tulisan
        ctx.fillRect(-pw * .34, -ph * .24 + i * ph * .13, pw * (i === 4 ? .4 : .68), 1.5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (calm.matches) return;
    ctx.strokeStyle = "#ffffff66"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 7]);
    ctx.beginPath();
    plane.trail.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke(); ctx.setLineDash([]);
    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(Math.atan2(plane.vy, plane.vx));
    for (const [color, side] of [["#fff", -1], ["#cfd8e6", 1]]) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-18, 15 * side); ctx.lineTo(-9, 0); ctx.fill();
    }
    ctx.restore();
  }

  function frame(now) {
    const step = Math.min((now - last) / 16.7 || 1, 3);
    last = now;
    if (!calm.matches) { update(step); draw(); }
    requestAnimationFrame(frame);
  }

  addEventListener("pointermove", e => {
    if (mouse.seen) { mouse.vx = e.clientX - mouse.x; mouse.vy = e.clientY - mouse.y; }
    Object.assign(mouse, { x: e.clientX, y: e.clientY, seen: true });
  });
  addEventListener("pointerdown", e => {
    if (!e.target.closest("dialog, .glass, header, button, input, select, label")) push(e.clientX, e.clientY, 340, 16);
  });
  document.documentElement.addEventListener("pointerleave", () => mouse.seen = false);
  addEventListener("pointerup", e => { if (e.pointerType === "touch") mouse.seen = false; });
  addEventListener("resize", resize);
  calm.addEventListener("change", resize);
  resize();
  requestAnimationFrame(frame);
})();
