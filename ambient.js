// ============================================================
// AMBIENT — suara alam: angin, air mengalir, dan kicau burung
// Disintesis langsung di browser (Web Audio API), tanpa berkas audio.
// Tidak menyala otomatis: browser mewajibkan klik dari pengguna.
// ============================================================
(function () {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const btn = document.getElementById('ambient-toggle');
  if (!btn) return;
  if (!Ctx) return; // browser tanpa Web Audio: tombol tetap tersembunyi

  const label = btn.querySelector('.ambient-label');
  const MAX_LEVEL = 0.6;   // volume keseluruhan, dibuat pelan agar nyaman di kantor
  const FADE_IN = 3;       // detik
  const FADE_OUT = 1.2;    // detik

  let ctx = null;
  let master = null;
  let waterGain = null;
  let noiseBuf = null;
  let running = false;
  const timers = new Set();

  const rand = (a, b) => a + Math.random() * (b - a);

  // Jadwal berbasis setTimeout, dan semuanya dibersihkan saat suara dimatikan
  function later(fn, ms) {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  }

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
  }

  // Noise putih 4 detik (stereo), dipakai ulang oleh angin dan air
  function makeNoise(c) {
    const len = c.sampleRate * 4;
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function loopSource(c) {
    const s = c.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    return s;
  }

  function osc(c, freq) {
    const o = c.createOscillator();
    o.frequency.value = freq;
    o.start();
    return o;
  }

  function build() {
    ctx = new Ctx();
    noiseBuf = makeNoise(ctx);

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // ----- Angin: noise dibandingkan bandpass, frekuensinya bergeser pelan -----
    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    windGain.connect(master);

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.6;
    const windSrc = loopSource(ctx);
    windSrc.connect(windFilter).connect(windGain);
    windSrc.start();

    // Hembusan: pergeseran frekuensi lambat (LFO) dan gain yang naik-turun
    const windLfo = osc(ctx, 0.07);
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.value = 320;
    windLfo.connect(windLfoDepth).connect(windFilter.frequency);

    const gust1 = osc(ctx, 0.19);
    const gust2 = osc(ctx, 0.053);
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 0.05;
    gust1.connect(gustDepth);
    gust2.connect(gustDepth);
    gustDepth.connect(windGain.gain);

    // ----- Air mengalir: noise diredam (lowpass) lalu dibatasi di rentang tengah -----
    waterGain = ctx.createGain();
    waterGain.gain.value = 0.2;
    waterGain.connect(master);

    const waterLP = ctx.createBiquadFilter();
    waterLP.type = 'lowpass';
    waterLP.frequency.value = 1200;
    const waterBP = ctx.createBiquadFilter();
    waterBP.type = 'bandpass';
    waterBP.frequency.value = 1400;
    waterBP.Q.value = 0.4;

    const waterSrc = loopSource(ctx);
    waterSrc.connect(waterLP).connect(waterBP).connect(waterGain);
    waterSrc.start();

    // Arus air sedikit berdenyut
    const flowLfo = osc(ctx, 0.11);
    const flowDepth = ctx.createGain();
    flowDepth.gain.value = 0.04;
    flowLfo.connect(flowDepth).connect(waterGain.gain);
  }

  // Riak air: gelembung kecil berupa nada yang naik sebentar
  function bubble() {
    if (!running) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f0 = rand(350, 1100);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * rand(1.8, 2.6), t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(rand(0.02, 0.05), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(waterGain);
    o.start(t);
    o.stop(t + 0.08);
    later(bubble, rand(60, 350));
  }

  // Satu kicauan: 2–4 nada pendek yang disapu frekuensinya, diletakkan di kiri/kanan
  function chirp(startTime, pan) {
    const c = ctx;
    const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (out.pan) out.pan.value = pan;
    out.connect(master);

    const notes = Math.floor(rand(2, 5));
    const base = rand(2200, 4200);
    let t = startTime;
    for (let i = 0; i < notes; i++) {
      const dur = rand(0.05, 0.12);
      const f = base * rand(0.9, 1.25);
      const sweep = rand(1.2, 1.7) * (Math.random() < 0.5 ? 1 : 0.75);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * sweep, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(rand(0.03, 0.07), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + rand(0.04, 0.1);
    }
    // Lepas node setelah kicauan selesai agar tidak menumpuk di memori
    later(() => out.disconnect(), (t - startTime) * 1000 + 300);
  }

  // Burung sesekali bersahut-sahutan, dengan jeda acak
  function birds() {
    if (!running) return;
    const t0 = ctx.currentTime + 0.05;
    const count = Math.random() < 0.6 ? 1 : Math.floor(rand(2, 4));
    for (let i = 0; i < count; i++) {
      chirp(t0 + i * rand(0.3, 0.9), rand(-0.7, 0.7));
    }
    later(birds, rand(2500, 7000));
  }

  function setUi(on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('on', on);
    label.textContent = on ? 'Nyala' : 'Mati';
  }

  function start() {
    if (!ctx) build();
    ctx.resume();
    running = true;

    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(MAX_LEVEL, now + FADE_IN);

    later(birds, 800);
    bubble();
    setUi(true);
  }

  function stop() {
    running = false;
    clearTimers();

    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + FADE_OUT);
    // Hentikan pemrosesan setelah redup; dilewati bila sudah dinyalakan lagi
    setTimeout(() => {
      if (!running && ctx) ctx.suspend();
    }, FADE_OUT * 1000 + 100);

    setUi(false);
  }

  btn.hidden = false;
  btn.addEventListener('click', () => (running ? stop() : start()));

  // Jika tab disembunyikan, suara dimatikan agar tidak terus berbunyi di latar belakang
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) stop();
  });
})();
