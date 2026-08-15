/* ============================================================
   Fútbol en Vivo — Resultados y Penales
   Vanilla JS only. Works on GitHub Pages / any static host.

   Sections:
   1. Live scores (TheSportsDB API, no key required)
   2. Penalty shootout mini-game (canvas, no libraries)
   ============================================================ */

'use strict';

/* ------------------------------------------------------------
   SECTION 1 — LIVE SCORES
   ------------------------------------------------------------ */

const API_BASE = 'https://www.thesportsdb.com/api/v1/json/3/';
const REFRESH_INTERVAL_MS = 60000; // 60 seconds

// DOM refs for the scores section.
const matchesContainer = document.getElementById('matches-container');
const leagueFilter = document.getElementById('league-filter');
const refreshBtn = document.getElementById('refresh-btn');
const lastUpdateEl = document.getElementById('last-update');
const warningBar = document.getElementById('warning-bar');

// Latest combined list of matches (live + today) and the active filter.
let allMatches = [];
let selectedLeague = 'all';
let isLoadingFirst = true;

/**
 * Local date as YYYY-MM-DD (used for the "events today" endpoint).
 */
function todayDateString() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Normalize a badge image URL, returning null when unusable.
 */
function validBadgeUrl(url) {
  return typeof url === 'string' && url.trim() !== '' ? url.trim() : null;
}

/**
 * Fetch both live matches and today's matches in parallel.
 * Returns { live: [], today: [] } with empty arrays on error.
 */
async function fetchMatches() {
  const today = todayDateString();
  const [liveRes, eventsRes] = await Promise.all([
    fetch(`${API_BASE}livescore.php?s=Soccer`),
    fetch(`${API_BASE}eventsday.php?d=${today}&s=Soccer`),
  ]);

  if (!liveRes.ok) throw new Error('livescore request failed');
  if (!eventsRes.ok) throw new Error('eventsday request failed');

  const liveJson = await liveRes.json();
  const eventsJson = await eventsRes.json();

  return {
    live: Array.isArray(liveJson.livescore) ? liveJson.livescore : [],
    today: Array.isArray(eventsJson.events) ? eventsJson.events : [],
  };
}

/**
 * Map a raw livescore entry into the internal match shape.
 */
function normalizeLive(raw) {
  return {
    source: 'live',
    league: raw.strLeague || 'Sin liga',
    idLeague: raw.idLeague || '',
    home: raw.strHomeTeam || 'Local',
    away: raw.strAwayTeam || 'Visitante',
    homeBadge: validBadgeUrl(raw.strHomeTeamBadge),
    awayBadge: validBadgeUrl(raw.strAwayTeamBadge),
    homeScore: Number.isFinite(Number(raw.intHomeScore))
      ? Number(raw.intHomeScore)
      : null,
    awayScore: Number.isFinite(Number(raw.intAwayScore))
      ? Number(raw.intAwayScore)
      : null,
    status: 'live',
    minute: raw.strProgress || '?',
  };
}

/**
 * Map a raw eventday entry into the internal match shape.
 */
function normalizeEvent(raw) {
  const status = (raw.strStatus || '').toLowerCase();

  // Try to parse an ISO timestamp; fall back to the plain time string.
  let startLabel = '';
  const ts = raw.strTimestamp;
  if (typeof ts === 'string' && ts.trim() !== '') {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      startLabel = d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  }
  if (!startLabel && typeof raw.strTime === 'string' && raw.strTime.trim()) {
    startLabel = raw.strTime.trim();
  }

  let statusType = 'soon';
  if (status.includes('finished') || status === 'ft') {
    statusType = 'done';
  }

  return {
    source: 'event',
    league: raw.strLeague || 'Sin liga',
    idLeague: raw.idLeague || '',
    home: raw.strHomeTeam || 'Local',
    away: raw.strAwayTeam || 'Visitante',
    homeBadge: validBadgeUrl(raw.strHomeTeamBadge),
    awayBadge: validBadgeUrl(raw.strAwayTeamBadge),
    homeScore: Number.isFinite(Number(raw.intHomeScore))
      ? Number(raw.intHomeScore)
      : null,
    awayScore: Number.isFinite(Number(raw.intAwayScore))
      ? Number(raw.intAwayScore)
      : null,
    status: statusType,
    startLabel,
  };
}

/**
 * Build the league filter options from a combined match list.
 * Keeps the current selection when still available, else resets to "all".
 */
function populateLeagueFilter(matches) {
  const leagues = new Map();
  for (const m of matches) {
    if (!leagues.has(m.league)) leagues.set(m.league, true);
  }

  const keep = selectedLeague !== 'all' && leagues.has(selectedLeague);
  leagueFilter.innerHTML = '';

  const allOption = document.createElement('option');
  allOption.value = 'all';
  allOption.textContent = 'Todos';
  leagueFilter.appendChild(allOption);

  for (const name of leagues.keys()) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    leagueFilter.appendChild(opt);
  }

  leagueFilter.value = keep ? selectedLeague : 'all';
  selectedLeague = leagueFilter.value;
}

/**
 * Build the status badge element for a match.
 */
function buildStatusBadge(match) {
  const badge = document.createElement('span');
  badge.className = 'status-badge';

  if (match.source === 'live') {
    badge.classList.add('status-badge--live');
    badge.textContent = `En vivo · ${match.minute}'`;
  } else if (match.status === 'done') {
    badge.classList.add('status-badge--done');
    badge.textContent = 'Finalizado';
  } else {
    badge.classList.add('status-badge--soon');
    badge.textContent = match.startLabel ? `${match.startLabel}` : 'Próximo';
  }
  return badge;
}

/**
 * Build the badge image (or a fallback circle with the first letter).
 */
function buildBadge(badgeUrl, teamName) {
  if (badgeUrl) {
    const img = document.createElement('img');
    img.className = 'badge';
    img.alt = '';
    img.loading = 'lazy';
    img.src = badgeUrl;
    img.onerror = () => {
      // Replace the broken image with a letter circle.
      const letter = document.createElement('span');
      letter.className = 'badge-fallback';
      letter.textContent = (teamName || '?').charAt(0).toUpperCase();
      img.replaceWith(letter);
    };
    return img;
  }

  const letter = document.createElement('span');
  letter.className = 'badge-fallback';
  letter.textContent = (teamName || '?').charAt(0).toUpperCase();
  return letter;
}

/**
 * Build a single match card element.
 */
function buildMatchCard(match) {
  const card = document.createElement('article');
  card.className = 'match-card';

  const homeEl = document.createElement('div');
  homeEl.className = 'match-team';
  homeEl.appendChild(buildBadge(match.homeBadge, match.home));
  const homeName = document.createElement('span');
  homeName.className = 'team-name';
  homeName.textContent = match.home;
  homeEl.appendChild(homeName);

  const scoreEl = document.createElement('div');
  scoreEl.className = 'match-score';
  const hasScore =
    match.homeScore !== null && match.awayScore !== null;
  const scoreText = hasScore ? `${match.homeScore} - ${match.awayScore}` : 'vs';
  if (hasScore) {
    const [h, a] = scoreText.split(' - ');
    scoreEl.appendChild(document.createTextNode(`${h} `));
    const dash = document.createElement('span');
    dash.className = 'dash';
    dash.textContent = '-';
    scoreEl.appendChild(dash);
    scoreEl.appendChild(document.createTextNode(` ${a}`));
  } else {
    scoreEl.textContent = scoreText;
  }

  const awayEl = document.createElement('div');
  awayEl.className = 'match-team match-team--away';
  const awayName = document.createElement('span');
  awayName.className = 'team-name';
  awayName.textContent = match.away;
  awayEl.appendChild(awayName);
  awayEl.appendChild(buildBadge(match.awayBadge, match.away));

  card.appendChild(homeEl);
  card.appendChild(scoreEl);
  card.appendChild(awayEl);

  const meta = document.createElement('div');
  meta.className = 'match-meta';

  const leagueSpan = document.createElement('span');
  leagueSpan.textContent = match.league;
  meta.appendChild(leagueSpan);

  meta.appendChild(buildStatusBadge(match));

  // Finished events may have scores not shown by default; expose them here.
  if (!hasScore && match.status === 'done') {
    const scoreInfo = document.createElement('span');
    scoreInfo.textContent = match.homeScore !== null ? '—' : '';
    meta.appendChild(scoreInfo);
  }

  card.appendChild(meta);
  return card;
}

/**
 * Render the filtered match list into the container.
 */
function renderMatches() {
  matchesContainer.innerHTML = '';

  if (isLoadingFirst) {
    const loading = document.createElement('div');
    loading.className = 'loading-state';
    loading.textContent = 'Cargando…';
    matchesContainer.appendChild(loading);
    return;
  }

  const filtered = allMatches.filter(
    (m) => selectedLeague === 'all' || m.league === selectedLeague
  );

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent =
      'No hay partidos en vivo ni programados hoy. ¡Vuelve más tarde!';
    matchesContainer.appendChild(empty);
    return;
  }

  // Live matches first (sorted by league), then today's events.
  const live = filtered
    .filter((m) => m.source === 'live')
    .sort((a, b) => a.league.localeCompare(b.league));
  const events = filtered.filter((m) => m.source === 'event');

  const fragment = document.createDocumentFragment();
  for (const m of [...live, ...events]) {
    fragment.appendChild(buildMatchCard(m));
  }
  matchesContainer.appendChild(fragment);
}

/**
 * Show/hide the fetch-failure warning bar.
 */
function setWarning(visible) {
  warningBar.hidden = !visible;
  warningBar.textContent = visible
    ? 'No se pudo actualizar. Reintentando en 60 s…'
    : '';
}

/**
 * Main refresh flow: fetch, normalize, filter, render.
 * On failure keeps previous content and shows the warning bar.
 */
async function refreshScores() {
  refreshBtn.disabled = true;

  try {
    const { live, today } = await fetchMatches();
    allMatches = [...live.map(normalizeLive), ...today.map(normalizeEvent)];
    populateLeagueFilter(allMatches);
    setWarning(false);

    const now = new Date();
    lastUpdateEl.textContent = now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch (err) {
    console.warn('Scores refresh failed:', err);
    setWarning(true);
    // Keep previously rendered content if any.
    if (allMatches.length === 0 && !isLoadingFirst) {
      renderMatches();
    }
  } finally {
    isLoadingFirst = false;
    refreshBtn.disabled = false;
    renderMatches();
  }
}

/* ------------------------------------------------------------
   SECTION 2 — PENALTY SHOOTOUT MINI-GAME
   ------------------------------------------------------------ */

const canvas = document.getElementById('penalty-canvas');
const ctx = canvas.getContext('2d');
const roundLabel = document.getElementById('round-label');
const scoreLabel = document.getElementById('score-label');
const gameMessage = document.getElementById('game-message');
const resetGameBtn = document.getElementById('reset-game-btn');

// Logical scene size; the canvas element is fixed at 900x520 and
// scaled down by CSS while staying responsive.
const W = 900;
const H = 520;

// Goal frame geometry (drawn from top-down perspective).
const GOAL_Y = 130; // goal line y
const POST_HALF = 95; // half the goal width (left/center/right thirds)
const POST_RADIUS = 6;
const CROSSBAR_Y = 80;
const NET_ROWS = 5;
const NET_COLS = 8;

// Penalty spot near the bottom-center.
const SPOT = { x: 450, y: 470 };

// Keeper geometry.
const KEEPER = {
  x: 450,
  y: GOAL_Y - 14,
  width: 20,
  height: 30,
  headR: 8,
};

// Ball (rendered at logical scale).
const BALL_R = 10;

// Game state machine.
const PHASES = {
  IDLE: 'idle', // waiting for the player to shoot
  PLAYER: 'player', // player shot animating
  RIVAL: 'rival', // rival shot animating
  END: 'end', // final result shown
};

const state = {
  phase: PHASES.IDLE,
  round: 1,
  playerScore: 0,
  rivalScore: 0,
  maxRounds: 5,
  // Active shot animation.
  shot: null, // { from, to, t0, duration, outcome, type, zone }
  // Keeper dive animation state.
  keeper: { dive: null, zone: 'center', saved: false },
  // Aim crosshair position.
  aim: { x: 450, y: GOAL_Y - 20 },
  // Big feedback text shown mid-animation.
  feedback: { text: '', t0: 0, duration: 0 },
};

// Keeper dive zones: third of the goal width.
const ZONES = ['left', 'center', 'right'];

function zoneOf(x) {
  const left = KEEPER.x - POST_HALF + POST_RADIUS / 2;
  const third = (POST_HALF * 2 - POST_RADIUS) / 3;
  const idx = Math.min(2, Math.max(0, Math.floor((x - left) / third)));
  return ZONES[idx];
}

function randomZone() {
  const r = Math.random();
  if (r < 0.35) return 'left';
  if (r < 0.65) return 'center';
  return 'right';
}

function zoneCenterX(zone) {
  const half = POST_HALF - POST_RADIUS / 2;
  if (zone === 'left') return KEEPER.x - half + half / 3;
  if (zone === 'right') return KEEPER.x + half - half / 3;
  return KEEPER.x;
}

/**
 * Reset all game state and re-render.
 */
function resetGame() {
  state.phase = PHASES.IDLE;
  state.round = 1;
  state.playerScore = 0;
  state.rivalScore = 0;
  state.shot = null;
  state.keeper.dive = null;
  state.keeper.zone = 'center';
  state.keeper.saved = false;
  state.aim = { x: 450, y: GOAL_Y - 20 };
  state.feedback = { text: '', t0: 0, duration: 0 };
  updateScoreboard();
  setMessage('Haz clic sobre el arco para patear.');
  draw();
}

/**
 * Determine the outcome of a shot landing at (x, y) given a dive zone.
 * Returns 'goal' | 'save' | 'miss'.
 */
function shotOutcome(x, y, diveZone) {
  const goalLeft = KEEPER.x - POST_HALF;
  const goalRight = KEEPER.x + POST_HALF;

  // Outside the goal frame horizontally -> wide.
  if (x < goalLeft || x > goalRight) return 'miss';
  // Above the crossbar -> over the bar.
  if (y < CROSSBAR_Y) return 'miss';
  // Below the goal line -> would be on the ground past the keeper.
  if (y > GOAL_Y) return 'miss';

  // Inside the frame: compare aim third vs dive third.
  if (zoneOf(x) === diveZone) return 'save';
  return 'goal';
}

/**
 * Start a shot animation. `type` is 'player' or 'rival'.
 * For rival shots the aim point is chosen by the AI.
 */
function startShot(type) {
  const from = { x: SPOT.x, y: SPOT.y };
  const duration = 450;

  let to;
  let outcome;
  let diveZone;

  if (type === 'player') {
    to = { x: state.aim.x, y: state.aim.y };
    diveZone = randomZone();
    outcome = shotOutcome(to.x, to.y, diveZone);
  } else {
    // AI: ~70% goal probability.
    const scored = Math.random() < 0.7;
    if (scored) {
      diveZone = randomZone();
      const left = zoneCenterX(diveZone === 'left' ? 'right' : 'left');
      const right = zoneCenterX(diveZone === 'right' ? 'left' : 'right');
      const candidates =
        diveZone === 'center' ? ['left', 'right'] : [left, right];
      // Pick a zone different from the dive, inside the goal.
      const targetZone =
        candidates.length === 2
          ? candidates[Math.floor(Math.random() * 2)]
          : candidates[0];
      const tx =
        typeof targetZone === 'string'
          ? zoneCenterX(targetZone)
          : targetZone;
      to = { x: tx, y: GOAL_Y - 25 + Math.random() * 20 };
      outcome = 'goal';
    } else {
      diveZone = randomZone();
      // Aim in the dive zone -> saved, or outside the frame -> missed.
      if (Math.random() < 0.5) {
        to = { x: zoneCenterX(diveZone), y: GOAL_Y - 20 };
        outcome = 'save';
      } else {
        const outside = Math.random() < 0.5 ? -1 : 1;
        to = {
          x: KEEPER.x + outside * (POST_HALF + 40 + Math.random() * 60),
          y: CROSSBAR_Y - 20 - Math.random() * 40,
        };
        outcome = 'miss';
      }
    }
  }

  state.shot = {
    from,
    to,
    t0: performance.now(),
    duration,
    outcome,
    type,
    zone: zoneOf(to.x),
    diveZone,
  };
  state.keeper.dive = {
    zone: diveZone,
    t0: performance.now(),
    duration,
  };
  state.keeper.zone = diveZone;
  state.phase = type === 'player' ? PHASES.PLAYER : PHASES.RIVAL;

  // Trigger a subtle beep at the end of the animation.
  scheduleFeedback(outcome, duration);
  setTimeout(() => {
    resolveShot();
  }, duration + 150);
}

/**
 * Apply the outcome of a finished shot to the scoreboard.
 */
function resolveShot() {
  const shot = state.shot;
  if (!shot) return;

  if (shot.type === 'player') {
    if (shot.outcome === 'goal') state.playerScore += 1;
    state.round += 1;
  } else {
    if (shot.outcome === 'goal') state.rivalScore += 1;
  }

  state.shot = null;
  state.keeper.dive = null;
  updateScoreboard();

  const earlyEnd = checkEarlyEnd();

  if (shot.type === 'player') {
    // Player shot finished; rival shoots next (both sides always take 5
    // kicks unless a side can no longer catch up).
    if (earlyEnd) {
      finishGame();
    } else {
      startShot('rival');
    }
  } else {
    // Rival shot finished; the round only ends after the rival's kick.
    if (earlyEnd || state.round > state.maxRounds) {
      finishGame();
    } else {
      state.phase = PHASES.IDLE;
      setMessage('Click para patear');
      draw();
    }
  }
}

/**
 * End the shootout early when the trailing side cannot catch up.
 */
function checkEarlyEnd() {
  const roundsLeft = state.maxRounds - Math.min(state.round, state.maxRounds);
  if (roundsLeft <= 0) return false;
  return (
    state.playerScore > state.rivalScore + roundsLeft ||
    state.rivalScore > state.playerScore + roundsLeft
  );
}

/**
 * Show the final result message and switch to the end phase.
 */
function finishGame() {
  state.phase = PHASES.END;
  if (state.playerScore > state.rivalScore) {
    setMessage('¡GANASTE! 🏆  — Jugar de nuevo');
  } else if (state.playerScore === state.rivalScore) {
    setMessage('¡EMPATE!  — Jugar de nuevo');
  } else {
    setMessage('Perdiste… ¡venganza!  — Jugar de nuevo');
  }
  draw();
}

function updateScoreboard() {
  roundLabel.textContent = `Ronda ${Math.min(state.round, state.maxRounds)} de ${state.maxRounds}`;
  scoreLabel.textContent = `Tú ${state.playerScore} - ${state.rivalScore} Rival`;
}

function setMessage(text) {
  gameMessage.textContent = text;
  gameMessage.classList.toggle('game-message--big', text.includes('¡') || text.includes('🏆'));
}

/**
 * WebAudio beep (no audio files). Goal: higher note, save: lower note.
 */
let audioCtx = null;
function beep(goal) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.value = goal ? 880 : 220;
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.25);
  } catch (err) {
    // Audio is optional polish; ignore failures silently.
  }
}

/**
 * Schedule the big canvas feedback text.
 */
function scheduleFeedback(outcome, delay) {
  const texts = { goal: '¡GOL!', save: '¡ATAJÓ!', miss: '¡AFUERA!' };
  state.feedback = {
    text: texts[outcome],
    t0: performance.now() + delay - 250,
    duration: 1100,
  };
}

/* ---------- Drawing helpers ---------- */

function drawPitch() {
  // Vertical gradient grass.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#14532d');
  grad.addColorStop(0.55, '#166534');
  grad.addColorStop(1, '#14532d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle mowing stripes.
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let i = 0; i < 8; i++) {
    if (i % 2 === 0) ctx.fillRect(i * 112.5, 0, 112.5, H);
  }
}

function drawGoal() {
  // Goal area (net backdrop) slightly darker.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(KEEPER.x - POST_HALF, CROSSBAR_Y, POST_HALF * 2, GOAL_Y - CROSSBAR_Y);

  // Net grid.
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  const netW = POST_HALF * 2;
  const netH = GOAL_Y - CROSSBAR_Y;
  for (let r = 1; r < NET_ROWS; r++) {
    const y = CROSSBAR_Y + (netH / NET_ROWS) * r;
    ctx.beginPath();
    ctx.moveTo(KEEPER.x - POST_HALF, y);
    ctx.lineTo(KEEPER.x + POST_HALF, y);
    ctx.stroke();
  }
  for (let c = 1; c < NET_COLS; c++) {
    const x = KEEPER.x - POST_HALF + (netW / NET_COLS) * c;
    ctx.beginPath();
    ctx.moveTo(x, CROSSBAR_Y);
    ctx.lineTo(x, GOAL_Y);
    ctx.stroke();
  }

  // Posts and crossbar.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = POST_RADIUS * 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(KEEPER.x - POST_HALF, CROSSBAR_Y);
  ctx.lineTo(KEEPER.x - POST_HALF, GOAL_Y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(KEEPER.x + POST_HALF, CROSSBAR_Y);
  ctx.lineTo(KEEPER.x + POST_HALF, GOAL_Y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(KEEPER.x - POST_HALF, CROSSBAR_Y);
  ctx.lineTo(KEEPER.x + POST_HALF, CROSSBAR_Y);
  ctx.stroke();
}

function drawBall(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  // Slight scale-in as the ball travels for a "growing" motion.
  const s = 0.7 + 0.3 * Math.min(1, t * 3);
  ctx.scale(s, s);

  ctx.beginPath();
  ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#334155';
  ctx.stroke();

  // Simple pentagon patch for texture.
  ctx.beginPath();
  ctx.arc(-2, -2, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  ctx.restore();
}

function drawKeeper(t) {
  const { zone, saved } = state.keeper;
  const dive = state.keeper.dive;

  // Interpolated dive offset toward the target zone.
  let dx = 0;
  let rotate = 0;
  if (dive) {
    const k = Math.min(1, (t - dive.t0) / dive.duration);
    const ease = 1 - Math.pow(1 - k, 3); // easeOutCubic
    const targetX = zoneCenterX(zone);
    dx = (targetX - KEEPER.x) * ease;
    rotate = (zone === 'left' ? -1 : zone === 'right' ? 1 : 0) * ease * 0.9;
  } else if (saved) {
    const targetX = zoneCenterX(zone);
    dx = targetX - KEEPER.x;
  }

  ctx.save();
  ctx.translate(KEEPER.x + dx, KEEPER.y);
  ctx.rotate(rotate);

  // Jersey.
  ctx.fillStyle = '#fbbf24'; // keeper jersey (amber)
  ctx.fillRect(-KEEPER.width / 2, -KEEPER.height, KEEPER.width, KEEPER.height);
  // Arms.
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-KEEPER.width / 2, -KEEPER.height + 6);
  ctx.lineTo(-KEEPER.width / 2 - 8, -KEEPER.height - 4);
  ctx.moveTo(KEEPER.width / 2, -KEEPER.height + 6);
  ctx.lineTo(KEEPER.width / 2 + 8, -KEEPER.height - 4);
  ctx.stroke();
  // Legs.
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-KEEPER.width / 4, 0);
  ctx.lineTo(-KEEPER.width / 4, 10);
  ctx.moveTo(KEEPER.width / 4, 0);
  ctx.lineTo(KEEPER.width / 4, 10);
  ctx.stroke();
  // Head.
  ctx.beginPath();
  ctx.arc(0, -KEEPER.height - KEEPER.headR + 2, KEEPER.headR, 0, Math.PI * 2);
  ctx.fillStyle = '#c084fc';
  ctx.fill();

  ctx.restore();
}

function drawAim() {
  const { x, y } = state.aim;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 24, y);
  ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 10, y);
  ctx.lineTo(x + 24, y);
  ctx.moveTo(x, y - 24);
  ctx.lineTo(x, y - 10);
  ctx.moveTo(x, y + 10);
  ctx.lineTo(x, y + 24);
  ctx.stroke();
  ctx.restore();
}

function drawFeedback(t) {
  const f = state.feedback;
  if (!f.text) return;
  const elapsed = t - f.t0;
  if (elapsed < 0 || elapsed > f.duration) {
    if (elapsed > f.duration) state.feedback = { text: '', t0: 0, duration: 0 };
    return;
  }
  // Pop-in + fade-out.
  const appear = Math.min(1, elapsed / 120);
  const fade = 1 - Math.max(0, (elapsed - (f.duration - 200)) / 200);
  const scale = 0.6 + 0.4 * appear;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, appear * fade));
  ctx.translate(W / 2, H / 2 - 40);
  ctx.scale(scale, scale);
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const colors = { '¡GOL!': '#22c55e', '¡ATAJÓ!': '#fbbf24', '¡AFUERA!': '#f43f5e' };
  ctx.fillStyle = colors[f.text] || '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 6;
  ctx.strokeText(f.text, 0, 0);
  ctx.fillText(f.text, 0, 0);
  ctx.restore();
}

/**
 * Main render loop: draw everything based on the current frame time.
 */
function draw(t) {
  const time = t !== undefined ? t : performance.now();

  ctx.clearRect(0, 0, W, H);
  drawPitch();
  drawGoal();

  // Penalty spot marking.
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.arc(SPOT.x, SPOT.y, 4, 0, Math.PI * 2);
  ctx.fill();

  drawKeeper(time);

  // Ball: idle on the spot, or animating along an arc toward the target.
  if (state.shot) {
    const s = state.shot;
    const k = Math.min(1, (time - s.t0) / s.duration);
    const ease = 1 - Math.pow(1 - k, 3);
    const x = s.from.x + (s.to.x - s.from.x) * ease;
    const y = s.from.y + (s.to.y - s.from.y) * ease;
    // Parabolic arc peak in the middle of the flight.
    const arc = Math.sin(Math.PI * k) * 70;
    drawBall(x, y - arc, k);
  } else if (state.phase !== PHASES.END) {
    drawBall(SPOT.x, SPOT.y, 1);
  }

  if (state.phase === PHASES.IDLE) {
    drawAim();
  }

  drawFeedback(time);

  requestAnimationFrame(draw);
}

/* ---------- Canvas interactions ---------- */

/**
 * Map a pointer event to logical canvas coordinates.
 */
function toCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = W / rect.width;
  const scaleY = H / rect.height;
  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

function onPointerMove(e) {
  if (state.phase !== PHASES.IDLE) return;
  const p = toCanvasCoords(e);
  state.aim.x = Math.max(0, Math.min(W, p.x));
  state.aim.y = Math.max(0, Math.min(H, p.y));
}

function onPointerDown(e) {
  if (state.phase !== PHASES.IDLE) return;
  e.preventDefault();
  const p = toCanvasCoords(e);
  state.aim.x = Math.max(0, Math.min(W, p.x));
  state.aim.y = Math.max(0, Math.min(H, p.y));
  startShot('player');
}

canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerdown', onPointerDown);

resetGameBtn.addEventListener('click', () => {
  resetGame();
  beep(false);
});

/* ------------------------------------------------------------
   INIT
   ------------------------------------------------------------ */

leagueFilter.addEventListener('change', () => {
  selectedLeague = leagueFilter.value;
  renderMatches();
});

refreshBtn.addEventListener('click', refreshScores);

// First load: show skeleton, kick off the fetch, then poll.
renderMatches();
refreshScores();
setInterval(refreshScores, REFRESH_INTERVAL_MS);

// Boot the canvas animation loop.
resetGame();
requestAnimationFrame(draw);