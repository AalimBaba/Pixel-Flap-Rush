"use strict";

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d", { alpha: false });
  const soloBtn = document.getElementById("soloBtn");
  const dualBtn = document.getElementById("dualBtn");
  const restartBtn = document.getElementById("restartBtn");
  const modeLabel = document.getElementById("modeLabel");
  const bestLabel = document.getElementById("bestLabel");

  const W = canvas.width;
  const H = canvas.height;
  const GROUND_H = 34;
  const CEILING = 0;
  const WORLD_BOTTOM = H - GROUND_H;
  const STORAGE_BEST = "pixelFlapRush.bestScore";
  const STORAGE_GHOST = "pixelFlapRush.bestGhost";

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const rand = (min, max) => min + Math.random() * (max - min);
  const choice = (items) => items[(Math.random() * items.length) | 0];
  const circleRect = (cx, cy, r, rx, ry, rw, rh) => {
    const px = clamp(cx, rx, rx + rw);
    const py = clamp(cy, ry, ry + rh);
    const dx = cx - px;
    const dy = cy - py;
    return dx * dx + dy * dy <= r * r;
  };

  const palette = {
    skyTop: "#77d8ff",
    skyBottom: "#b6f3ff",
    cloud: "#fff8dc",
    cloudShade: "#c8f1ff",
    hill: "#43c86c",
    hillDark: "#219c59",
    ground: "#d99b44",
    groundDark: "#7d5130",
    pipe: "#47e06c",
    pipeDark: "#15793f",
    pipeLite: "#a4ff73",
    ink: "#10131d",
    white: "#fff7d6",
    yellow: "#ffe95a",
    magenta: "#ff4dff",
    cyan: "#5cf7ff",
    red: "#ff576f",
    green: "#62ff9d"
  };

  class Particle {
    constructor(x, y, color, speed = 80, life = 0.55, size = 2) {
      const angle = rand(0, Math.PI * 2);
      const burst = rand(speed * 0.35, speed);
      this.x = x;
      this.y = y;
      this.vx = Math.cos(angle) * burst;
      this.vy = Math.sin(angle) * burst;
      this.color = color;
      this.life = life;
      this.maxLife = life;
      this.size = size;
      this.gravity = rand(90, 190);
    }

    update(dt) {
      this.life -= dt;
      this.vy += this.gravity * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }

    draw(ctx) {
      if (this.life <= 0) return;
      ctx.globalAlpha = clamp(this.life / this.maxLife, 0, 1);
      ctx.fillStyle = this.color;
      ctx.fillRect((this.x | 0), (this.y | 0), this.size, this.size);
      ctx.globalAlpha = 1;
    }
  }

  class Popup {
    constructor(x, y, text, color) {
      this.x = x;
      this.y = y;
      this.text = text;
      this.color = color;
      this.life = 0.8;
      this.maxLife = 0.8;
    }

    update(dt) {
      this.life -= dt;
      this.y -= 34 * dt;
    }

    draw(ctx) {
      const a = clamp(this.life / this.maxLife, 0, 1);
      ctx.globalAlpha = a;
      drawText(ctx, this.text, this.x, this.y, 2, this.color, "center");
      ctx.globalAlpha = 1;
    }
  }

  class Bird {
    constructor(x, y, color, accent, key, name) {
      this.spawnX = x;
      this.spawnY = y;
      this.color = color;
      this.accent = accent;
      this.key = key;
      this.name = name;
      this.reset();
    }

    reset() {
      this.x = this.spawnX;
      this.y = this.spawnY;
      this.vy = 0;
      this.radius = 8;
      this.baseRadius = 8;
      this.alive = true;
      this.score = 0;
      this.shield = 0;
      this.invincible = 0;
      this.boost = 0;
      this.shrink = 0;
      this.flapPhase = 0;
      this.record = [];
      this.lastRecordT = -1;
    }

    flap() {
      if (!this.alive) return;
      this.vy = -178;
      this.flapPhase = 1;
      spawnBurst(this.x - 4, this.y + 8, this.accent, 8, 70, 0.34, 2);
    }

    update(dt, elapsed, state) {
      if (!this.alive) return;
      this.invincible = Math.max(0, this.invincible - dt);
      this.boost = Math.max(0, this.boost - dt);
      this.shrink = Math.max(0, this.shrink - dt);
      this.radius = this.shrink > 0 ? 5.5 : this.baseRadius;
      this.flapPhase = Math.max(0, this.flapPhase - dt * 5);

      this.vy += state.gravity * dt;
      this.vy = clamp(this.vy, -230, 260);
      this.y += this.vy * dt;

      if (this.y - this.radius < CEILING) {
        this.y = CEILING + this.radius;
        this.vy = 0;
      }

      if (this.y + this.radius > WORLD_BOTTOM) {
        this.y = WORLD_BOTTOM - this.radius;
        this.die(state);
      }

      if (elapsed - this.lastRecordT >= 0.04) {
        this.record.push([Number(elapsed.toFixed(2)), Number(this.y.toFixed(2))]);
        this.lastRecordT = elapsed;
      }
    }

    hit(state) {
      if (!this.alive || this.invincible > 0) return;
      if (this.shield > 0) {
        this.shield = 0;
        this.invincible = 1.1;
        state.shake = Math.max(state.shake, 4);
        spawnBurst(this.x, this.y, palette.cyan, 26, 130, 0.55, 2);
        state.popups.push(new Popup(this.x + 12, this.y - 12, "BLOCK", palette.cyan));
        return;
      }
      this.die(state);
    }

    die(state) {
      if (!this.alive) return;
      this.alive = false;
      state.shake = Math.max(state.shake, 9);
      spawnBurst(this.x, this.y, this.color, 34, 170, 0.75, 3);
      state.popups.push(new Popup(this.x + 8, this.y - 10, "KO", palette.red));
    }

    draw(ctx) {
      const angle = clamp(this.vy / 260, -0.52, 0.82);
      ctx.save();
      ctx.translate(this.x | 0, this.y | 0);
      ctx.rotate(angle);

      if (this.shield > 0 || this.invincible > 0) {
        ctx.globalAlpha = this.invincible > 0 ? 0.55 + Math.sin(performance.now() / 45) * 0.18 : 0.42;
        ctx.fillStyle = this.shield > 0 ? palette.cyan : palette.green;
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(-13 - i, -10 - i, 26 + i * 2, 20 + i * 2);
        }
        ctx.globalAlpha = 1;
      }

      const s = this.shrink > 0 ? 0.78 : 1;
      ctx.scale(s, s);
      ctx.fillStyle = this.color;
      ctx.fillRect(-9, -7, 18, 14);
      ctx.fillRect(-5, -10, 11, 4);
      ctx.fillStyle = this.accent;
      ctx.fillRect(-13, -3 + Math.round(this.flapPhase * 3), 8, 8);
      ctx.fillStyle = "#fffef2";
      ctx.fillRect(2, -7, 5, 5);
      ctx.fillStyle = palette.ink;
      ctx.fillRect(5, -5, 2, 2);
      ctx.fillStyle = "#ff9b37";
      ctx.fillRect(8, -1, 8, 4);
      ctx.fillRect(14, 1, 3, 2);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(-7, 5, 13, 2);
      ctx.restore();
    }
  }

  class Pipe {
    constructor(x, gapY, gap, index, scoreAtSpawn) {
      this.x = x;
      this.baseX = x;
      this.gapY = gapY;
      this.baseGapY = gapY;
      this.gap = gap;
      this.w = 38;
      this.index = index;
      this.passed = false;
      this.age = 0;
      this.verticalAmp = clamp(8 + scoreAtSpawn * 1.15, 8, 34);
      this.verticalSpeed = rand(1.2, 2.2) + scoreAtSpawn * 0.018;
      this.horizontalAmp = scoreAtSpawn > 4 ? clamp(scoreAtSpawn * 0.85, 4, 18) : 0;
      this.horizontalSpeed = rand(1.3, 2.5);
      this.phase = rand(0, Math.PI * 2);
    }

    update(dt, speed) {
      this.age += dt;
      this.baseX -= speed * dt;
      this.x = this.baseX + Math.sin(this.age * this.horizontalSpeed + this.phase) * this.horizontalAmp;
      this.gapY = this.baseGapY + Math.sin(this.age * this.verticalSpeed + this.phase) * this.verticalAmp;
      this.gapY = clamp(this.gapY, 58, WORLD_BOTTOM - 58);
    }

    rects() {
      const topH = this.gapY - this.gap / 2;
      const bottomY = this.gapY + this.gap / 2;
      return [
        { x: this.x, y: -10, w: this.w, h: topH + 10 },
        { x: this.x, y: bottomY, w: this.w, h: WORLD_BOTTOM - bottomY }
      ];
    }

    draw(ctx) {
      const rects = this.rects();
      for (const r of rects) {
        ctx.fillStyle = palette.pipeDark;
        ctx.fillRect(r.x | 0, r.y | 0, r.w, r.h);
        ctx.fillStyle = palette.pipe;
        ctx.fillRect((r.x + 4) | 0, r.y | 0, r.w - 8, r.h);
        ctx.fillStyle = palette.pipeLite;
        ctx.fillRect((r.x + 9) | 0, r.y | 0, 5, r.h);
      }
      ctx.fillStyle = palette.pipeDark;
      ctx.fillRect((this.x - 4) | 0, (this.gapY - this.gap / 2 - 11) | 0, this.w + 8, 12);
      ctx.fillRect((this.x - 4) | 0, (this.gapY + this.gap / 2 - 1) | 0, this.w + 8, 12);
      ctx.fillStyle = palette.pipeLite;
      ctx.fillRect((this.x + 6) | 0, (this.gapY - this.gap / 2 - 9) | 0, 7, 8);
      ctx.fillRect((this.x + 6) | 0, (this.gapY + this.gap / 2 + 1) | 0, 7, 8);
    }
  }

  class PowerUp {
    constructor(x, y, type) {
      this.x = x;
      this.y = y;
      this.type = type;
      this.baseY = y;
      this.age = 0;
      this.radius = 9;
      this.collected = false;
    }

    update(dt, speed) {
      this.age += dt;
      this.x -= speed * dt;
      this.y = this.baseY + Math.sin(this.age * 4) * 5;
    }

    apply(bird, state) {
      this.collected = true;
      const color = this.type === "shield" ? palette.cyan : this.type === "boost" ? palette.green : palette.magenta;
      if (this.type === "shield") bird.shield = 1;
      if (this.type === "boost") {
        bird.boost = 3.2;
        bird.invincible = Math.max(bird.invincible, 3.2);
      }
      if (this.type === "shrink") bird.shrink = 5.2;
      state.popups.push(new Popup(this.x, this.y - 12, this.type.toUpperCase(), color));
      spawnBurst(this.x, this.y, color, 30, 135, 0.65, 2);
    }

    draw(ctx) {
      const color = this.type === "shield" ? palette.cyan : this.type === "boost" ? palette.green : palette.magenta;
      ctx.save();
      ctx.translate(this.x | 0, this.y | 0);
      ctx.globalAlpha = 0.45 + Math.sin(this.age * 8) * 0.15;
      ctx.fillStyle = color;
      ctx.fillRect(-11, -11, 22, 22);
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#10131d";
      ctx.fillRect(-8, -8, 16, 16);
      ctx.fillStyle = color;
      if (this.type === "shield") {
        ctx.fillRect(-4, -6, 8, 3);
        ctx.fillRect(-6, -3, 12, 6);
        ctx.fillRect(-3, 3, 6, 4);
      } else if (this.type === "boost") {
        ctx.fillRect(-2, -7, 5, 8);
        ctx.fillRect(-6, -1, 12, 3);
        ctx.fillRect(-7, 2, 5, 5);
        ctx.fillRect(2, 2, 5, 5);
      } else {
        ctx.fillRect(-6, -3, 12, 6);
        ctx.fillRect(-3, -6, 6, 12);
      }
      ctx.restore();
    }
  }

  const state = {
    mode: "solo",
    gravity: 520,
    baseSpeed: 104,
    speed: 104,
    elapsed: 0,
    runActive: false,
    pipes: [],
    powerups: [],
    particles: [],
    popups: [],
    shake: 0,
    spawnTimer: 0,
    powerTimer: 4,
    pipeIndex: 0,
    groundOffset: 0,
    best: Number(localStorage.getItem(STORAGE_BEST) || 0),
    ghost: loadGhost(),
    players: []
  };

  state.players = [
    new Bird(104, 116, palette.yellow, "#ff9b37", "Space", "P1"),
    new Bird(84, 150, palette.magenta, palette.cyan, "ArrowUp", "P2")
  ];

  function loadGhost() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_GHOST) || "null");
      return data && Array.isArray(data.path) ? data : null;
    } catch {
      return null;
    }
  }

  function saveBestFromRun() {
    const lead = state.players.reduce((best, p) => p.score > best.score ? p : best, state.players[0]);
    if (lead.score > state.best && lead.record.length > 8) {
      state.best = lead.score;
      state.ghost = { score: lead.score, path: lead.record.slice(0, 2800) };
      localStorage.setItem(STORAGE_BEST, String(state.best));
      localStorage.setItem(STORAGE_GHOST, JSON.stringify(state.ghost));
      updateLabels();
    }
  }

  function activePlayers() {
    return state.mode === "dual" ? state.players : [state.players[0]];
  }

  function spawnBurst(x, y, color, count, speed, life, size) {
    for (let i = 0; i < count; i++) {
      state.particles.push(new Particle(x, y, color, speed, life, size));
    }
  }

  function resetGame() {
    state.elapsed = 0;
    state.runActive = true;
    state.pipes = [];
    state.powerups = [];
    state.particles = [];
    state.popups = [];
    state.shake = 0;
    state.spawnTimer = 0.55;
    state.powerTimer = 3.2;
    state.pipeIndex = 0;
    state.speed = state.baseSpeed;
    state.players.forEach((p, i) => {
      p.spawnY = state.mode === "dual" ? 112 + i * 42 : 126;
      p.reset();
    });
    for (let i = 0; i < 3; i++) spawnPipe(W + 80 + i * 155);
    updateLabels();
  }

  function spawnPipe(x = W + 18) {
    const leadScore = Math.max(...activePlayers().map((p) => p.score));
    const gap = clamp(96 - leadScore * 1.35, 68, 96);
    const margin = 42 + gap / 2;
    const gapY = rand(margin, WORLD_BOTTOM - margin);
    state.pipes.push(new Pipe(x, gapY, gap, state.pipeIndex++, leadScore));
  }

  function spawnPowerUp() {
    const x = W + 30;
    const y = rand(56, WORLD_BOTTOM - 46);
    state.powerups.push(new PowerUp(x, y, choice(["shield", "boost", "shrink"])));
  }

  function updateLabels() {
    bestLabel.textContent = `Best ${state.best}`;
    modeLabel.textContent = state.mode === "dual" ? "Dual" : "Solo";
    soloBtn.classList.toggle("active", state.mode === "solo");
    dualBtn.classList.toggle("active", state.mode === "dual");
  }

  function flapFor(code) {
    if (!state.runActive) resetGame();
    for (const player of activePlayers()) {
      if (player.key === code) player.flap();
    }
  }

  function handleAnyTouch(e) {
    e.preventDefault();
    if (state.mode === "dual") {
      const rect = canvas.getBoundingClientRect();
      const x = (e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX) - rect.left;
      flapFor(x > rect.width / 2 ? "ArrowUp" : "Space");
    } else {
      flapFor("Space");
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp") {
      e.preventDefault();
      flapFor(e.code);
    }
    if (e.code === "KeyR") resetGame();
  }, { passive: false });

  canvas.addEventListener("touchstart", handleAnyTouch, { passive: false });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") return;
    handleAnyTouch(e);
  }, { passive: false });

  soloBtn.addEventListener("click", () => {
    state.mode = "solo";
    resetGame();
  });
  dualBtn.addEventListener("click", () => {
    state.mode = "dual";
    resetGame();
  });
  restartBtn.addEventListener("click", resetGame);

  function update(dt) {
    if (!state.runActive) return;

    state.elapsed += dt;
    const players = activePlayers();
    const leadScore = Math.max(...players.map((p) => p.score));
    const boost = players.some((p) => p.boost > 0) ? 1.32 : 1;
    state.speed = (state.baseSpeed + leadScore * 3.8) * boost;
    state.groundOffset = (state.groundOffset + state.speed * dt) % 24;
    state.shake = Math.max(0, state.shake - dt * 22);

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnPipe();
      state.spawnTimer = clamp(1.42 - leadScore * 0.018, 1.04, 1.42);
    }

    state.powerTimer -= dt;
    if (state.powerTimer <= 0) {
      if (Math.random() < 0.72) spawnPowerUp();
      state.powerTimer = rand(6.5, 10.5);
    }

    for (const pipe of state.pipes) pipe.update(dt, state.speed);
    state.pipes = state.pipes.filter((pipe) => pipe.baseX + pipe.w > -30);

    for (const power of state.powerups) power.update(dt, state.speed * 0.95);
    state.powerups = state.powerups.filter((power) => !power.collected && power.x > -30);

    for (const player of players) player.update(dt, state.elapsed, state);

    for (const pipe of state.pipes) {
      for (const player of players) {
        if (!player.alive) continue;
        if (!pipe.passed && pipe.x + pipe.w < player.x - player.radius) {
          player.score += 1;
          pipe.passed = true;
          state.popups.push(new Popup(player.x + 18, player.y - 18, "+1", player.color));
          spawnBurst(player.x + 18, player.y, player.color, 12, 70, 0.45, 2);
        }
        for (const rect of pipe.rects()) {
          if (circleRect(player.x, player.y, player.radius, rect.x, rect.y, rect.w, rect.h)) {
            player.hit(state);
          }
        }
      }
    }

    for (const power of state.powerups) {
      for (const player of players) {
        if (!player.alive || power.collected) continue;
        const dx = player.x - power.x;
        const dy = player.y - power.y;
        if (dx * dx + dy * dy < (player.radius + power.radius) ** 2) {
          power.apply(player, state);
        }
      }
    }

    state.particles.forEach((p) => p.update(dt));
    state.popups.forEach((p) => p.update(dt));
    state.particles = state.particles.filter((p) => p.life > 0);
    state.popups = state.popups.filter((p) => p.life > 0);

    if (players.every((p) => !p.alive)) {
      state.runActive = false;
      saveBestFromRun();
    }
  }

  function drawText(ctx, text, x, y, scale = 2, color = palette.white, align = "left") {
    const glyphs = tinyFont;
    const str = String(text).toUpperCase();
    const width = [...str].reduce((sum, ch) => sum + ((glyphs[ch] ? glyphs[ch][0].length : 3) + 1) * scale, 0) - scale;
    let px = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    drawTiny(ctx, str, px + scale, y + scale, scale, "rgba(0,0,0,0.45)");
    drawTiny(ctx, str, px, y, scale, color);
  }

  function drawTiny(ctx, str, x, y, scale, color) {
    ctx.fillStyle = color;
    let px = x;
    for (const ch of str) {
      const rows = tinyFont[ch] || tinyFont["?"];
      for (let row = 0; row < rows.length; row++) {
        for (let col = 0; col < rows[row].length; col++) {
          if (rows[row][col] === "1") ctx.fillRect((px + col * scale) | 0, (y + row * scale) | 0, scale, scale);
        }
      }
      px += (rows[0].length + 1) * scale;
    }
  }

  function drawBackground(ctx) {
    const grd = ctx.createLinearGradient(0, 0, 0, WORLD_BOTTOM);
    grd.addColorStop(0, palette.skyTop);
    grd.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    drawCloudLayer(ctx, 0.2, 38, 0.35);
    drawCloudLayer(ctx, 0.38, 80, 0.55);

    const hillOffset = (state.elapsed * state.speed * 0.18) % 96;
    for (let x = -96 - hillOffset; x < W + 96; x += 96) {
      ctx.fillStyle = palette.hillDark;
      ctx.fillRect(x | 0, WORLD_BOTTOM - 36, 82, 36);
      ctx.fillStyle = palette.hill;
      ctx.fillRect((x + 8) | 0, WORLD_BOTTOM - 47, 66, 47);
      ctx.fillRect((x + 28) | 0, WORLD_BOTTOM - 58, 26, 58);
    }
  }

  function drawCloudLayer(ctx, factor, y, alpha) {
    const offset = (state.elapsed * state.speed * factor) % 138;
    ctx.globalAlpha = alpha;
    for (let x = -138 - offset; x < W + 138; x += 138) {
      ctx.fillStyle = palette.cloudShade;
      ctx.fillRect((x + 6) | 0, y + 8, 42, 10);
      ctx.fillStyle = palette.cloud;
      ctx.fillRect(x | 0, y, 30, 12);
      ctx.fillRect((x + 18) | 0, y - 8, 26, 20);
      ctx.fillRect((x + 40) | 0, y + 2, 28, 12);
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(ctx) {
    ctx.fillStyle = palette.groundDark;
    ctx.fillRect(0, WORLD_BOTTOM, W, GROUND_H);
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, WORLD_BOTTOM + 4, W, GROUND_H - 4);
    const ox = state.groundOffset | 0;
    for (let x = -24 - ox; x < W + 24; x += 24) {
      ctx.fillStyle = "#f3cc66";
      ctx.fillRect(x, WORLD_BOTTOM, 14, 4);
      ctx.fillStyle = "#915c38";
      ctx.fillRect(x + 5, WORLD_BOTTOM + 16, 4, 4);
      ctx.fillRect(x + 16, WORLD_BOTTOM + 24, 5, 3);
    }
  }

  function drawGhost(ctx) {
    if (!state.ghost || !state.ghost.path || state.ghost.path.length < 3 || state.mode !== "solo") return;
    let y = null;
    const path = state.ghost.path;
    for (let i = 1; i < path.length; i++) {
      if (path[i][0] >= state.elapsed) {
        const a = path[i - 1];
        const b = path[i];
        const t = (state.elapsed - a[0]) / Math.max(0.001, b[0] - a[0]);
        y = a[1] + (b[1] - a[1]) * clamp(t, 0, 1);
        break;
      }
    }
    if (y === null) return;
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.translate(104, y | 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-9, -7, 18, 14);
    ctx.fillRect(-5, -10, 11, 4);
    ctx.fillStyle = palette.cyan;
    ctx.fillRect(-13, -3, 8, 8);
    ctx.fillStyle = palette.ink;
    ctx.fillRect(4, -5, 3, 3);
    ctx.restore();
    drawText(ctx, `GHOST ${state.ghost.score}`, 132, y - 6, 1, "#ffffff");
  }

  function drawHud(ctx) {
    const players = activePlayers();
    if (state.mode === "solo") {
      drawText(ctx, players[0].score, W / 2, 18, 4, palette.white, "center");
    } else {
      drawText(ctx, `P1 ${players[0].score}`, 12, 14, 2, players[0].color);
      drawText(ctx, `P2 ${players[1].score}`, W - 12, 14, 2, players[1].color, "right");
    }

    const p = players[0];
    let x = 12;
    if (p.shield > 0) {
      drawText(ctx, "SHIELD", x, H - 20, 1, palette.cyan);
      x += 48;
    }
    if (p.boost > 0) {
      drawText(ctx, "BOOST", x, H - 20, 1, palette.green);
      x += 42;
    }
    if (p.shrink > 0) drawText(ctx, "SMALL", x, H - 20, 1, palette.magenta);

    if (!state.runActive) {
      ctx.fillStyle = "rgba(10, 16, 34, 0.64)";
      ctx.fillRect(0, 0, W, H);
      drawText(ctx, "PIXEL FLAP", W / 2, 78, 4, palette.yellow, "center");
      drawText(ctx, state.elapsed > 0 ? "SPACE / TAP TO RETRY" : "SPACE / TAP TO START", W / 2, 128, 2, palette.white, "center");
      drawText(ctx, "UP ARROW FOR P2 IN DUAL", W / 2, 154, 1, palette.cyan, "center");
      drawText(ctx, `BEST ${state.best}`, W / 2, 178, 2, palette.green, "center");
    }
  }

  function render() {
    ctx.save();
    const sx = state.shake ? rand(-state.shake, state.shake) : 0;
    const sy = state.shake ? rand(-state.shake, state.shake) : 0;
    ctx.translate(sx | 0, sy | 0);

    drawBackground(ctx);
    drawGhost(ctx);
    state.powerups.forEach((p) => p.draw(ctx));
    state.pipes.forEach((p) => p.draw(ctx));
    activePlayers().forEach((p) => p.draw(ctx));
    state.particles.forEach((p) => p.draw(ctx));
    state.popups.forEach((p) => p.draw(ctx));
    drawGround(ctx);
    drawHud(ctx);

    ctx.restore();
  }

  const tinyFont = {
    "0": ["111", "101", "101", "101", "111"],
    "1": ["010", "110", "010", "010", "111"],
    "2": ["111", "001", "111", "100", "111"],
    "3": ["111", "001", "111", "001", "111"],
    "4": ["101", "101", "111", "001", "001"],
    "5": ["111", "100", "111", "001", "111"],
    "6": ["111", "100", "111", "101", "111"],
    "7": ["111", "001", "010", "010", "010"],
    "8": ["111", "101", "111", "101", "111"],
    "9": ["111", "101", "111", "001", "111"],
    "A": ["010", "101", "111", "101", "101"],
    "B": ["110", "101", "110", "101", "110"],
    "C": ["111", "100", "100", "100", "111"],
    "D": ["110", "101", "101", "101", "110"],
    "E": ["111", "100", "110", "100", "111"],
    "F": ["111", "100", "110", "100", "100"],
    "G": ["111", "100", "101", "101", "111"],
    "H": ["101", "101", "111", "101", "101"],
    "I": ["111", "010", "010", "010", "111"],
    "J": ["001", "001", "001", "101", "111"],
    "K": ["101", "101", "110", "101", "101"],
    "L": ["100", "100", "100", "100", "111"],
    "M": ["101", "111", "111", "101", "101"],
    "N": ["101", "111", "111", "111", "101"],
    "O": ["111", "101", "101", "101", "111"],
    "P": ["111", "101", "111", "100", "100"],
    "Q": ["111", "101", "101", "111", "001"],
    "R": ["111", "101", "111", "110", "101"],
    "S": ["111", "100", "111", "001", "111"],
    "T": ["111", "010", "010", "010", "010"],
    "U": ["101", "101", "101", "101", "111"],
    "V": ["101", "101", "101", "101", "010"],
    "W": ["101", "101", "111", "111", "101"],
    "X": ["101", "101", "010", "101", "101"],
    "Y": ["101", "101", "010", "010", "010"],
    "Z": ["111", "001", "010", "100", "111"],
    "+": ["000", "010", "111", "010", "000"],
    "/": ["001", "001", "010", "100", "100"],
    " ": ["0", "0", "0", "0", "0"],
    "?": ["111", "001", "011", "000", "010"]
  };

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  resetGame();
  state.runActive = false;
  updateLabels();
  requestAnimationFrame(loop);
})();
