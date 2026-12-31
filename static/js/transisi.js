// Transisi masuk/keluar: ribuan kertas menutup layar, lalu beterbangan pergi di halaman berikutnya.
const Tirai = (() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TOTAL = 1600;

  // Acak dengan benih tetap, supaya posisi kertas sama persis di kedua halaman
  function papers(w, h) {
    let seed = 7;
    const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const cols = Math.ceil(Math.sqrt(TOTAL * w / h)), rows = Math.ceil(TOTAL / cols);
    const cw = w / cols, ch = h / rows, size = Math.max(cw, ch) * 1.9;
    return Array.from({ length: cols * rows }, (_, i) => {
      const x = (i % cols + r()) * cw, y = (Math.floor(i / cols) + r()) * ch;
      const a = Math.atan2(y - h / 2, x - w / 2) + (r() - .5) * .8;
      const far = Math.hypot(w, h) * (.7 + r() * .4);
      return { x, y, ox: x + Math.cos(a) * far, oy: y + Math.sin(a) * far,
        angle: (r() - .5) * 1.6, spin: (r() - .5) * 7, size: size * (.8 + r() * .5),
        delay: r() * .35, tone: Math.floor(r() * 3), order: r() };
    }).sort((p, q) => p.order - q.order);
  }

  function sprite(color) {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = 60; c.height = 80;
    g.fillStyle = color; g.fillRect(0, 0, 60, 80);
    g.strokeStyle = "#0000002e"; g.strokeRect(.5, .5, 59, 79);
    g.fillStyle = "#6f7f9577";
    for (let i = 0; i < 6; i++) g.fillRect(9, 16 + i * 9, i === 5 ? 22 : 42, 2);
    return c;
  }

  function stage() {
    const canvas = document.createElement("canvas"), w = innerWidth, h = innerHeight;
    canvas.width = w; canvas.height = h;
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:20";
    document.body.append(canvas);
    const ctx = canvas.getContext("2d"), list = papers(w, h);
    const sprites = ["#f6efdc", "#e9dfc4", "#fffaf0"].map(sprite);
    // cover: 0 = kertas di luar layar, 1 = layar tertutup penuh
    function draw(t, opening) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const back = opening ? 1 - t * 4 : (t - .7) / .3;   // alas agar tidak ada celah
      if (back > 0) { ctx.globalAlpha = Math.min(back, 1); ctx.fillStyle = "#e9dfc4"; ctx.fillRect(0, 0, w, h); }
      ctx.globalAlpha = 1;
      for (const p of list) {
        const k = Math.min(Math.max((t - p.delay) / .65, 0), 1);
        const away = opening ? k * k : Math.pow(1 - k, 3);  // 0 = di tempat, 1 = di luar
        if (away > .999) continue;
        const x = p.x + (p.ox - p.x) * away, y = p.y + (p.oy - p.y) * away;
        const a = p.angle + p.spin * away, s = p.size / 80;
        ctx.setTransform(Math.cos(a) * s, Math.sin(a) * s, -Math.sin(a) * s, Math.cos(a) * s, x, y);
        ctx.drawImage(sprites[p.tone], -30, -40);
      }
    }
    return { canvas, draw };
  }

  function play(draw, opening, duration) {
    return new Promise(done => {
      let start;
      const frame = now => {
        start ??= now;
        const t = Math.min((now - start) / duration, 1);
        draw(t, opening);
        t < 1 ? requestAnimationFrame(frame) : done();
      };
      requestAnimationFrame(frame);
    });
  }

  // Halaman baru langsung tertutup kertas kalau datang dari transisi
  let waiting = null;
  if (sessionStorage.getItem("tirai") && !calm) {
    waiting = stage();
    waiting.draw(1, false);
  }
  sessionStorage.removeItem("tirai");

  return {
    async tutup(url) {
      if (!calm) {
        await play(stage().draw, false, 1100);
        sessionStorage.setItem("tirai", "1");
      }
      location.replace(url);
    },
    async buka() {
      if (!waiting) return;
      const { canvas, draw } = waiting;
      waiting = null;
      await play(draw, true, 1300);
      canvas.remove();
    },
  };
})();
// Tombol Kembali bisa memunculkan halaman lama yang masih tertutup kertas
addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
