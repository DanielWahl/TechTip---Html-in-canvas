// =============================================================================
// Champions Cup — HTML-in-Canvas Tournament Bracket
//
// What's special: every match card you see is a real, interactive HTML
// element. The canvas pulls them in via the experimental `drawElementImage()`
// API so we get the best of both worlds:
//   - HTML/CSS for layout, hover, transitions, accessibility, focus rings
//   - Canvas for transforms (skew/rotate/scale), particles, blend modes,
//     compositing, and bezier connectors that snake between cards.
// =============================================================================

const canvas = document.getElementById("bracket");
const ctx = canvas.getContext("2d");
const fallback = document.getElementById("fallback");

// -- Feature detection ---------------------------------------------------------
// Current Chrome behind `chrome://flags/#canvas-draw-element` exposes either
// `drawElementImage` (spec name) or `drawElement` (older alias). Both must be
// called INSIDE a `canvas.onpaint` callback — drawing them anywhere else is a
// no-op because the engine only generates the required paint records during
// the canvas's paint phase. Trigger paints with `canvas.requestPaint()`.
//
// Each call returns a DOMMatrix you must write back to `element.style.transform`
// to keep DOM hit-testing / focus / accessibility aligned with the drawn pixels.
const drawElementInto =
  ctx.drawElementImage?.bind(ctx) ?? ctx.drawElement?.bind(ctx);

console.log("[html-in-canvas]",
  "drawElementImage:", typeof ctx.drawElementImage === "function",
  "drawElement:",      typeof ctx.drawElement === "function",
  "requestPaint:",     typeof canvas.requestPaint === "function");

if (!drawElementInto) {
  fallback.classList.remove("hidden");
}

// -- Tournament data -----------------------------------------------------------

const TEAMS = [
  { name: "Lions",   emoji: "🦁", seed: 1, color: "#f59e0b" },
  { name: "Sharks",  emoji: "🦈", seed: 8, color: "#3b82f6" },
  { name: "Eagles",  emoji: "🦅", seed: 4, color: "#a16207" },
  { name: "Wolves",  emoji: "🐺", seed: 5, color: "#94a3b8" },
  { name: "Tigers",  emoji: "🐯", seed: 3, color: "#ea580c" },
  { name: "Bears",   emoji: "🐻", seed: 6, color: "#a3623a" },
  { name: "Dragons", emoji: "🐉", seed: 2, color: "#dc2626" },
  { name: "Falcons", emoji: "🪶", seed: 7, color: "#7c3aed" },
];

// Bracket structure: 4 QF -> 2 SF -> 1 F. Sources reference earlier match ids.
function buildTournament() {
  return {
    matches: [
      { id: "qf1", round: 0, slot: 0, teamA: TEAMS[0], teamB: TEAMS[1], scoreA: null, scoreB: null, played: false },
      { id: "qf2", round: 0, slot: 1, teamA: TEAMS[2], teamB: TEAMS[3], scoreA: null, scoreB: null, played: false },
      { id: "qf3", round: 0, slot: 2, teamA: TEAMS[4], teamB: TEAMS[5], scoreA: null, scoreB: null, played: false },
      { id: "qf4", round: 0, slot: 3, teamA: TEAMS[6], teamB: TEAMS[7], scoreA: null, scoreB: null, played: false },
      { id: "sf1", round: 1, slot: 0, teamA: null, teamB: null, scoreA: null, scoreB: null, played: false, sources: ["qf1", "qf2"] },
      { id: "sf2", round: 1, slot: 1, teamA: null, teamB: null, scoreA: null, scoreB: null, played: false, sources: ["qf3", "qf4"] },
      { id: "f",   round: 2, slot: 0, teamA: null, teamB: null, scoreA: null, scoreB: null, played: false, sources: ["sf1", "sf2"] },
    ],
  };
}

let state = buildTournament();
let champion = null;

const ROUND_LABELS = ["Quarter Finals", "Semi Finals", "Final"];

// -- Card creation -------------------------------------------------------------
// Each match is a direct child of the <canvas> element. With the canvas's
// `layoutsubtree` attribute, the browser lays them out (and hit-tests them)
// while keeping them visually invisible until drawElementImage() draws them.

const cards = new Map(); // id -> HTMLElement

function buildCard(match) {
  const el = document.createElement("div");
  el.className = "match";
  el.dataset.matchId = match.id;
  el.tabIndex = 0;
  el.innerHTML = `
    <div class="match-header">
      <span class="round-label">${ROUND_LABELS[match.round]}</span>
      <span class="match-status">Pending</span>
    </div>
    <div class="team team-a tbd">
      <span class="seed">—</span>
      <span class="emoji">·</span>
      <span class="name">TBD</span>
      <span class="score empty">—</span>
    </div>
    <div class="team team-b tbd">
      <span class="seed">—</span>
      <span class="emoji">·</span>
      <span class="name">TBD</span>
      <span class="score empty">—</span>
    </div>
  `;
  el.addEventListener("click", () => onMatchClick(match.id));
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onMatchClick(match.id);
    }
  });
  return el;
}

function syncCard(match) {
  const el = cards.get(match.id);
  if (!el) return;

  el.classList.toggle("played", match.played);
  el.classList.toggle("ready", isMatchReady(match) && !match.played);
  el.classList.toggle("champion", match.id === "f" && match.played);

  const status = el.querySelector(".match-status");
  status.textContent = match.played ? "Final" : (isMatchReady(match) ? "Ready" : "Pending");

  const aRow = el.querySelector(".team-a");
  const bRow = el.querySelector(".team-b");
  fillTeamRow(aRow, match.teamA, match.scoreA, match.played, match.scoreA > match.scoreB);
  fillTeamRow(bRow, match.teamB, match.scoreB, match.played, match.scoreB > match.scoreA);
}

function fillTeamRow(row, team, score, played, isWinner) {
  row.classList.toggle("tbd", !team);
  row.classList.toggle("winner", !!team && played && isWinner);
  row.classList.toggle("loser",  !!team && played && !isWinner);
  if (team) {
    row.querySelector(".seed").textContent = team.seed;
    row.querySelector(".emoji").textContent = team.emoji;
    row.querySelector(".name").textContent = team.name;
  } else {
    row.querySelector(".seed").textContent = "—";
    row.querySelector(".emoji").textContent = "·";
    row.querySelector(".name").textContent = "TBD";
  }
  const scoreEl = row.querySelector(".score");
  if (played && score != null) {
    scoreEl.textContent = score;
    scoreEl.classList.remove("empty");
  } else {
    scoreEl.textContent = "—";
    scoreEl.classList.add("empty");
  }
}

function buildAllCards() {
  cards.clear();
  // Cards must be direct children of <canvas> — that's how the browser
  // links them to drawElementImage().
  canvas.innerHTML = "";
  for (const m of state.matches) {
    const el = buildCard(m);
    canvas.appendChild(el);
    cards.set(m.id, el);
    syncCard(m);
  }
}

// -- Layout --------------------------------------------------------------------
// Card width/height stays fixed; round columns are spread across the canvas.

const CARD_W = 320;
const CARD_H = 116;

function getLayout() {
  const { width, height } = displaySize();
  const padX = 60;
  const usableW = width - padX * 2 - CARD_W;
  const colX = [
    padX,
    padX + usableW * 0.5,
    padX + usableW * 1.0,
  ];
  const padY = 40;
  const usableH = height - padY * 2;
  const qfYs = [0, 1, 2, 3].map((i) => padY + (usableH - CARD_H) * (i / 3));
  const sfYs = [0, 1].map((i) => (qfYs[i * 2] + qfYs[i * 2 + 1]) / 2);
  const fY = (sfYs[0] + sfYs[1]) / 2;

  const positions = {};
  positions["qf1"] = { x: colX[0], y: qfYs[0] };
  positions["qf2"] = { x: colX[0], y: qfYs[1] };
  positions["qf3"] = { x: colX[0], y: qfYs[2] };
  positions["qf4"] = { x: colX[0], y: qfYs[3] };
  positions["sf1"] = { x: colX[1], y: sfYs[0] };
  positions["sf2"] = { x: colX[1], y: sfYs[1] };
  positions["f"]   = { x: colX[2], y: fY };
  return positions;
}

// -- Match logic ---------------------------------------------------------------

function getMatch(id) {
  return state.matches.find((m) => m.id === id);
}

function isMatchReady(match) {
  if (match.round === 0) return true;
  return match.sources.every((sid) => getMatch(sid).played);
}

function playMatch(id) {
  const match = getMatch(id);
  if (!match || match.played || !isMatchReady(match)) return;

  // Resolve teams from upstream winners if needed
  if (match.sources) {
    const [s1, s2] = match.sources.map(getMatch);
    match.teamA = winnerOf(s1);
    match.teamB = winnerOf(s2);
  }

  // Random plausible scores. Higher seed has slight edge.
  const baseA = 1 + Math.floor(Math.random() * 4);
  const baseB = 1 + Math.floor(Math.random() * 4);
  const seedBiasA = match.teamA.seed < match.teamB.seed ? 1 : 0;
  const seedBiasB = match.teamB.seed < match.teamA.seed ? 1 : 0;
  let a = baseA + seedBiasA;
  let b = baseB + seedBiasB;
  if (a === b) {
    if (Math.random() < 0.5) a++; else b++;
  }
  match.scoreA = a;
  match.scoreB = b;
  match.played = true;

  // Burst particles at this match's position
  const pos = getLayout()[id];
  burstAt(pos.x + CARD_W / 2, pos.y + CARD_H / 2, winnerOf(match).color);

  // If final, crown champion + start confetti
  if (id === "f") {
    champion = winnerOf(match);
    confettiActive = true;
    confettiStart = performance.now();
  }

  // Refresh downstream "ready" state too
  for (const m of state.matches) syncCard(m);
}

function winnerOf(match) {
  if (!match.played) return null;
  return match.scoreA > match.scoreB ? match.teamA : match.teamB;
}

function onMatchClick(id) {
  const match = getMatch(id);
  if (match.played) return;
  if (!isMatchReady(match)) return;
  playMatch(id);
}

// -- Animations ----------------------------------------------------------------

const particles = []; // { x, y, vx, vy, life, color, size }
let confettiActive = false;
let confettiStart = 0;
const confetti = []; // persistent for champion celebration

function burstAt(x, y, color) {
  for (let i = 0; i < 36; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 4;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

function spawnConfetti(width) {
  const colors = ["#fbbf24", "#f59e0b", "#10b981", "#60a5fa", "#a855f7", "#ec4899"];
  for (let i = 0; i < 4; i++) {
    confetti.push({
      x: Math.random() * width,
      y: -20,
      vx: (Math.random() - 0.5) * 2,
      vy: 1.5 + Math.random() * 2.5,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.2,
      size: 4 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
    });
  }
}

// -- Modes ---------------------------------------------------------------------

let mode = "default";
const modeButtons = document.querySelectorAll(".mode-btn");
modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    mode = btn.dataset.mode;
    modeButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

// Mouse tracking for hover tilt + fisheye
const mouse = { x: -9999, y: -9999, inside: false };
canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
  mouse.inside = true;
});
canvas.addEventListener("pointerleave", () => {
  mouse.inside = false;
  mouse.x = -9999;
  mouse.y = -9999;
});

// -- Drawing -------------------------------------------------------------------

function displaySize() {
  // We size the canvas bitmap 1:1 with CSS pixels (no DPR multiplier).
  // Reason: `layoutsubtree` uses canvas.width as the layout viewport for
  // children — DPR-scaling would double the layout width and break things.
  return { width: canvas.width, height: canvas.height };
}

// Keep the bitmap sized 1:1 with CSS pixels via ResizeObserver and trigger
// a paint whenever it changes.
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  canvas.requestPaint?.();
}).observe(canvas);

function drawConnections(positions, t) {
  for (const m of state.matches) {
    if (!m.sources) continue;
    const target = positions[m.id];
    for (const sid of m.sources) {
      const src = positions[sid];
      const srcMatch = getMatch(sid);
      const x1 = src.x + CARD_W;
      const y1 = src.y + CARD_H / 2;
      const x2 = target.x;
      const y2 = target.y + CARD_H / 2;
      const cx1 = x1 + 70;
      const cx2 = x2 - 70;

      ctx.save();
      if (srcMatch.played) {
        // Active flow line — animated dash and gradient glow
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        const winColor = winnerOf(srcMatch).color;
        grad.addColorStop(0, winColor);
        grad.addColorStop(1, "#10b981");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([10, 6]);
        ctx.lineDashOffset = -t / 40;
        ctx.shadowColor = winColor;
        ctx.shadowBlur = 8;
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 5]);
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.bezierCurveTo(cx1, y1, cx2, y2, x2, y2);
      ctx.stroke();
      ctx.restore();

      // Arrowhead
      ctx.save();
      ctx.fillStyle = srcMatch.played ? "#10b981" : "rgba(148, 163, 184, 0.4)";
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 8, y2 - 5);
      ctx.lineTo(x2 - 8, y2 + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawColumnHeaders(positions) {
  ctx.save();
  ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
  const labels = [
    { x: positions["qf1"].x, text: "QUARTER FINALS" },
    { x: positions["sf1"].x, text: "SEMI FINALS" },
    { x: positions["f"].x,   text: "FINAL" },
  ];
  for (const l of labels) {
    ctx.fillText(l.text, l.x, 22);
  }
  ctx.restore();
}

// Compute per-card transform based on the active mode.
// All transforms happen in canvas-space, around each card's center.
function applyCardTransform(pos, t) {
  const cx = pos.x + CARD_W / 2;
  const cy = pos.y + CARD_H / 2;

  ctx.translate(cx, cy);

  if (mode === "warp") {
    // Sine wave horizontally + gentle rotation
    const wave = Math.sin(t / 600 + cx / 220) * 18;
    const rot = Math.sin(t / 900 + cy / 180) * 0.08;
    ctx.translate(0, wave);
    ctx.rotate(rot);
  } else if (mode === "fisheye" && mouse.inside) {
    // Cards near cursor scale up; far cards scale down slightly
    const dx = cx - mouse.x;
    const dy = cy - mouse.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const radius = 320;
    const falloff = Math.max(0, 1 - dist / radius);
    const scale = 1 + falloff * 0.35;
    // Slight pull toward cursor for a magnifying-glass feel
    const pull = falloff * 0.18;
    ctx.translate(-dx * pull, -dy * pull);
    ctx.scale(scale, scale);
  } else if (mode === "dream") {
    // Floating + breathing
    const float = Math.sin(t / 700 + cx / 100) * 6;
    const breath = 1 + Math.sin(t / 800 + cy / 80) * 0.03;
    ctx.translate(0, float);
    ctx.scale(breath, breath);
  }

  // Hover tilt — works in every mode, on top of mode transform.
  // We use canvas skew to fake a 3D tilt while the HTML stays interactive.
  if (mouse.inside) {
    const dx = mouse.x - cx;
    const dy = mouse.y - cy;
    const within =
      Math.abs(dx) < CARD_W * 0.6 && Math.abs(dy) < CARD_H * 0.7;
    if (within) {
      const sx = Math.max(-0.18, Math.min(0.18, -dy / CARD_H * 0.35));
      const sy = Math.max(-0.18, Math.min(0.18,  dx / CARD_W * 0.35));
      ctx.transform(1, sy, sx, 1, 0, 0);
      const lift = 1.04;
      ctx.scale(lift, lift);
    }
  }

  ctx.translate(-cx, -cy);
}

function drawDreamGlow(pos, t) {
  // Soft moving glow underneath each card in dream mode
  const cx = pos.x + CARD_W / 2;
  const cy = pos.y + CARD_H / 2;
  const r = 180 + Math.sin(t / 500 + cx) * 20;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, "rgba(168, 85, 247, 0.25)");
  grad.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = grad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}

function drawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.08;
    p.life -= 0.02;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawConfetti(width, height) {
  spawnConfetti(width);
  ctx.save();
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i];
    c.x += c.vx;
    c.y += c.vy;
    c.angle += c.spin;
    c.vy += 0.04;
    if (c.y > height + 30) {
      confetti.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
  ctx.restore();
}

function drawChampionBanner(width, t) {
  if (!champion) return;
  ctx.save();
  ctx.font = "700 28px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#fbbf24";
  ctx.shadowColor = "rgba(251, 191, 36, 0.6)";
  ctx.shadowBlur = 18 + Math.sin(t / 200) * 6;
  ctx.fillText(`${champion.emoji}  ${champion.name} — Champion!`, width / 2, 36);
  ctx.restore();
}

// -- Main loop -----------------------------------------------------------------
//
// All canvas drawing — including drawElementImage — must happen inside
// `canvas.onpaint`. The rAF loop just bumps a clock and asks the canvas to
// repaint via `requestPaint()`.

let animTime = 0;

canvas.onpaint = () => {
  const { width, height } = displaySize();
  ctx.reset();

  const positions = getLayout();

  // Subtle moving glow under each card in dream mode
  if (mode === "dream") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(30, 41, 59, 0.4)";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    for (const m of state.matches) drawDreamGlow(positions[m.id], animTime);
  }

  drawColumnHeaders(positions);
  drawConnections(positions, animTime);

  // Render each match card through the canvas with its computed transform.
  // Each call returns a DOMMatrix that we sync back to the element so its
  // DOM hit-area follows the drawn pixels.
  if (drawElementInto) {
    for (const m of state.matches) {
      const el = cards.get(m.id);
      if (!el) continue;
      const pos = positions[m.id];

      ctx.save();
      applyCardTransform(pos, animTime);
      const t = drawElementInto(el, pos.x, pos.y);
      ctx.restore();
      if (t) el.style.transform = t.toString();
    }
  }

  drawParticles();
  if (confettiActive) drawConfetti(width, height);
  drawChampionBanner(width, animTime);
};

function loop(now) {
  animTime = now;
  if (typeof canvas.requestPaint === "function") {
    canvas.requestPaint();
  } else {
    // Older builds without requestPaint: invoke the paint callback directly.
    canvas.onpaint();
  }
  requestAnimationFrame(loop);
}

// -- Controls ------------------------------------------------------------------

document.getElementById("resetBtn").addEventListener("click", () => {
  state = buildTournament();
  champion = null;
  confettiActive = false;
  confetti.length = 0;
  particles.length = 0;
  buildAllCards();
});

let autoPlaying = false;
document.getElementById("autoBtn").addEventListener("click", async (e) => {
  if (autoPlaying) return;
  autoPlaying = true;
  e.target.disabled = true;
  for (const m of state.matches) {
    if (m.played) continue;
    await wait(700);
    playMatch(m.id);
  }
  autoPlaying = false;
  e.target.disabled = false;
});

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// -- Boot ----------------------------------------------------------------------

// Initialize bitmap to current CSS size before first paint.
{
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width);
  canvas.height = Math.round(rect.height);
}
buildAllCards();
requestAnimationFrame(loop);
