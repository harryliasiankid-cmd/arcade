(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const bestScoreEl = document.getElementById('bestScore');
  const machineRecordEl = document.getElementById('machineRecord');
  const balanceEl = document.getElementById('tokenBalance');
  const startOverlay = document.getElementById('startOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const finalScoreEl = document.getElementById('finalScore');
  const lossMessageEl = document.getElementById('lossMessage');
  const recordMessageEl = document.getElementById('recordMessage');
  const tokenRewardEl = document.getElementById('tokenReward');
  const toast = document.getElementById('toast');

  const GAME_DEFS = {
    neon: {
      name: 'NEON HOP',
      top: 'NEON',
      title: 'HOP!',
      tagline: 'STAY ALIVE. STACK POINTS.',
      symbol: '◆',
      challenge: 'DODGE<br>EVERYTHING.',
      instructions: 'Move left and right. Thread the gaps. The longer you last, the faster it gets.',
      controls: 'ARROW KEYS / A + D / TAP EITHER SIDE',
      canvasLabel: 'Neon Hop game area. Use left and right arrow keys or tap either side.',
      bestKey: 'afterdark_neonhop_best',
      machine: 247,
      rivals: [['RAY', 247], ['HEX', 198], ['JUN', 142], ['MIA', 96]],
      losses: ['THAT WAS<br>EMBARRASSING.', 'THE GAP WAS<br>RIGHT THERE.', 'YOU PANICKED.<br>WE SAW IT.']
    },
    whack: {
      name: 'WHACK-A-GLOW',
      top: 'WHACK-A',
      title: 'GLOW!',
      tagline: 'SEE IT. HIT IT. REPEAT.',
      symbol: '●',
      challenge: 'WHACK<br>THE GLOW.',
      instructions: 'Press any key or tap anywhere when the striped target appears. Misses do not remove points.',
      controls: 'ANY KEY / ANY SCREEN TAP',
      canvasLabel: 'Whack-a-Glow game area. Press any key or tap anywhere when the striped target appears.',
      bestKey: 'afterdark_whack_best',
      machine: 125,
      rivals: [['BOO', 125], ['KIT', 110], ['ACE', 95], ['MIA', 80]],
      losses: ['TIME RAN OUT.<br>YOUR REFLEXES DID TOO.', 'THE MOLES<br>FEEL SAFE NOW.', 'YOU MISSED<br>THE LOUD ONE.']
    },
    power: {
      name: 'POWER STOP',
      top: 'POWER',
      title: 'STOP!',
      tagline: 'FIVE SHOTS. HIT THE CENTER.',
      symbol: '▲',
      challenge: 'STOP<br>THE POWER.',
      instructions: 'Stop the moving marker inside the striped center. You get five attempts and clear position cues.',
      controls: 'SPACE / ENTER / ANY SCREEN TAP',
      canvasLabel: 'Power Stop game area. Press Space or Enter, or tap, to stop the moving marker near the center.',
      bestKey: 'afterdark_power_best',
      machine: 98,
      rivals: [['MAX', 98], ['LUX', 92], ['JUN', 84], ['BOO', 73]],
      losses: ['FIVE SHOTS.<br>THAT WAS YOUR BEST?', 'THE CENTER<br>DID NOT MOVE.', 'ALL POWER.<br>NO TIMING.']
    }
  };

  const STORAGE = {
    tokens: 'afterdark_tokens',
    selected: 'afterdark_selected_game'
  };

  const safeNumber = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  };

  let tokens = safeNumber(localStorage.getItem(STORAGE.tokens), 0);
  let currentGame = GAME_DEFS[localStorage.getItem(STORAGE.selected)] ? localStorage.getItem(STORAGE.selected) : 'neon';
  const bestScores = Object.fromEntries(Object.entries(GAME_DEFS).map(([id, game]) => [id, safeNumber(localStorage.getItem(game.bestKey), 0)]));

  let state = 'idle';
  let score = 0;
  let lastTime = 0;
  let animationId = null;
  let toastTimer = null;
  let particles = [];
  let stars = [];

  // Neon Hop state
  const lanes = 5;
  const laneWidth = canvas.width / lanes;
  const neonBlockHeight = 38;
  const neonSpawnY = -52;
  const neonVerticalGap = 132; // Three times the 44px player diamond height.
  const player = { lane: 2, x: 0, y: 438, width: 44, height: 44, targetX: 0 };
  let obstacles = [];
  let bonusDots = [];
  let spawnTimer = 0;
  let bonusTimer = 0;
  let waveCounter = 0;
  let passedWaves = new Set();

  // Whack-a-Glow state
  let whackTime = 20;
  let moleIndex = -1;
  let previousMole = -1;
  let moleTimer = .35;

  // Power Stop state
  let powerPosition = 0;
  let powerDirection = 1;
  let powerRound = 1;
  let powerStopped = false;
  let powerPause = 0;
  let powerLastPoints = null;

  function saveProgress() {
    localStorage.setItem(STORAGE.tokens, String(tokens));
    localStorage.setItem(STORAGE.selected, currentGame);
    Object.entries(GAME_DEFS).forEach(([id, game]) => localStorage.setItem(game.bestKey, String(bestScores[id])));
  }

  function pad(value) {
    return String(Math.max(0, Math.floor(value))).padStart(4, '0');
  }

  function rewardForScore(points) {
    if (points >= 150) return 3;
    if (points >= 75) return 2;
    if (points >= 25) return 1;
    return 0;
  }

  function updateUI() {
    const game = GAME_DEFS[currentGame];
    const best = bestScores[currentGame];
    balanceEl.textContent = tokens;
    bestScoreEl.textContent = pad(best);
    machineRecordEl.textContent = pad(Math.max(best, game.machine));
    document.getElementById('boardGameName').textContent = game.name;
    renderLeaderboard();
  }

  function renderLeaderboard() {
    const game = GAME_DEFS[currentGame];
    const entries = game.rivals.map(([name, rivalScore]) => ({ name, score: rivalScore }));
    if (bestScores[currentGame] > 0) entries.push({ name: 'YOU', score: bestScores[currentGame], yours: true });
    const top = entries.sort((a, b) => b.score - a.score).slice(0, 5);
    if (bestScores[currentGame] === 0) top.push({ name: 'YOU?', score: null });
    document.getElementById('leaderboard').innerHTML = top.slice(0, 5).map((entry, index) => `
      <li class="${entry.yours ? 'is-you' : ''}">
        <span>${String(index + 1).padStart(2, '0')}</span>
        <b>${entry.name}</b>
        <strong>${entry.score === null ? '----' : pad(entry.score)}</strong>
      </li>`).join('');
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  function makeStars() {
    stars = Array.from({ length: 55 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      size: Math.random() > .8 ? 2 : 1,
      speed: 8 + Math.random() * 25,
      alpha: .15 + Math.random() * .5
    }));
  }

  function setGame(gameId, announce = true) {
    if (!GAME_DEFS[gameId]) return;
    if (state === 'playing') {
      showToast('FINISH THIS RUN BEFORE SWITCHING GAMES.');
      return;
    }

    currentGame = gameId;
    const game = GAME_DEFS[currentGame];
    localStorage.setItem(STORAGE.selected, currentGame);
    document.querySelectorAll('.game-tab').forEach(tab => {
      const active = tab.dataset.game === currentGame;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('marqueeTop').textContent = game.top;
    document.getElementById('marqueeTitle').textContent = game.title;
    document.getElementById('marqueeTagline').textContent = game.tagline;
    document.getElementById('gameSymbol').textContent = game.symbol;
    document.getElementById('challengeTitle').innerHTML = game.challenge;
    document.getElementById('gameInstructions').textContent = game.instructions;
    document.getElementById('controlHint').textContent = game.controls;
    canvas.setAttribute('aria-label', game.canvasLabel);
    startOverlay.classList.add('is-visible');
    gameOverOverlay.classList.remove('is-visible');
    state = 'idle';
    resetGame();
    updateUI();
    draw();
    if (announce) showToast(`${game.name} LOADED — RUNS ARE FREE.`);
  }

  function resetGame() {
    score = 0;
    scoreEl.textContent = '0000';
    particles = [];
    lastTime = performance.now();

    player.lane = 2;
    player.x = player.targetX = player.lane * laneWidth + (laneWidth - player.width) / 2;
    obstacles = [];
    bonusDots = [];
    spawnTimer = 0;
    bonusTimer = 0;
    waveCounter = 0;
    passedWaves = new Set();

    whackTime = 20;
    moleIndex = -1;
    previousMole = -1;
    moleTimer = .35;

    powerPosition = 0;
    powerDirection = 1;
    powerRound = 1;
    powerStopped = false;
    powerPause = 0;
    powerLastPoints = null;
  }

  function startGame() {
    if (state === 'playing') return;
    cancelAnimationFrame(animationId);
    startOverlay.classList.remove('is-visible');
    gameOverOverlay.classList.remove('is-visible');
    resetGame();
    state = 'playing';
    canvas.focus({ preventScroll: true });
    animationId = requestAnimationFrame(loop);
  }

  function move(direction) {
    if (state !== 'playing' || currentGame !== 'neon') return;
    player.lane = Math.max(0, Math.min(lanes - 1, player.lane + direction));
    player.targetX = player.lane * laneWidth + (laneWidth - player.width) / 2;
  }

  function spawnWave() {
    const openLane = Math.floor(Math.random() * lanes);
    const offerSecondGap = score < 90 ? Math.random() > .2 : Math.random() > .65;
    const secondGap = offerSecondGap ? (openLane + 1 + Math.floor(Math.random() * (lanes - 1))) % lanes : -1;
    waveCounter += 1;
    for (let lane = 0; lane < lanes; lane += 1) {
      if (lane === openLane || lane === secondGap) continue;
      obstacles.push({
        wave: waveCounter,
        x: lane * laneWidth + 8,
        y: neonSpawnY,
        width: laneWidth - 16,
        height: neonBlockHeight,
        hue: Math.random() > .5 ? '#ff3d8d' : '#ff6b23'
      });
    }
  }

  function spawnBonusDot() {
    const lane = Math.floor(Math.random() * lanes);
    bonusDots.push({ x: lane * laneWidth + laneWidth / 2, y: -20, radius: 10, rotation: 0, collected: false });
  }

  function burst(x, y, color, amount = 12) {
    for (let i = 0; i < amount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 120;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color, size: 2 + Math.random() * 3 });
    }
  }

  function intersects(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  function endGame() {
    if (state !== 'playing') return;
    state = 'over';
    const game = GAME_DEFS[currentGame];
    const oldBest = bestScores[currentGame];
    const reward = rewardForScore(score);
    tokens += reward;
    if (score > oldBest) bestScores[currentGame] = score;
    saveProgress();
    updateUI();

    finalScoreEl.textContent = pad(score);
    tokenRewardEl.textContent = `+${reward}`;
    lossMessageEl.innerHTML = game.losses[Math.floor(Math.random() * game.losses.length)];
    if (score > oldBest && score > 0) {
      recordMessageEl.textContent = `New ${game.name} best. The machine remembers.`;
    } else if (score === 0) {
      recordMessageEl.textContent = 'Zero points. Zero tokens. Painfully fair.';
    } else if (reward === 0) {
      recordMessageEl.textContent = `${25 - score} more point${25 - score === 1 ? '' : 's'} would earn one token.`;
    } else {
      recordMessageEl.textContent = `${reward} token${reward === 1 ? '' : 's'} earned from this score. Maximum is three.`;
    }
    setTimeout(() => gameOverOverlay.classList.add('is-visible'), 300);
  }

  function updateNeon(dt) {
    const speed = 95 + Math.min(score * 1.1, 120);
    spawnTimer += dt;
    bonusTimer += dt;
    player.x += (player.targetX - player.x) * Math.min(1, dt * 24);

    const newestWaveTop = obstacles.length ? Math.min(...obstacles.map(obstacle => obstacle.y)) : Infinity;
    const playerSizedGapReady = newestWaveTop >= neonSpawnY + neonBlockHeight + neonVerticalGap;
    if (spawnTimer >= .35 && playerSizedGapReady) {
      spawnWave();
      spawnTimer = 0;
    }
    if (bonusTimer >= 3.1) {
      spawnBonusDot();
      bonusTimer = 0;
    }

    obstacles.forEach(obstacle => {
      obstacle.y += speed * dt;
      if (obstacle.y > player.y + player.height && !passedWaves.has(obstacle.wave)) {
        passedWaves.add(obstacle.wave);
        score += 1;
        scoreEl.textContent = pad(score);
      }
    });

    bonusDots.forEach(dot => {
      dot.y += speed * .82 * dt;
      dot.rotation += dt * 5;
      const box = { x: dot.x - dot.radius, y: dot.y - dot.radius, width: dot.radius * 2, height: dot.radius * 2 };
      if (!dot.collected && intersects(player, box)) {
        dot.collected = true;
        score += 5;
        scoreEl.textContent = pad(score);
        burst(dot.x, dot.y, '#f8e329', 18);
      }
    });

    obstacles = obstacles.filter(obstacle => obstacle.y < canvas.height + 70);
    bonusDots = bonusDots.filter(dot => dot.y < canvas.height + 30 && !dot.collected);

    for (const obstacle of obstacles) {
      if (intersects(player, obstacle)) {
        burst(player.x + player.width / 2, player.y + player.height / 2, '#ff3d8d', 35);
        endGame();
        return;
      }
    }
  }

  function chooseMole() {
    let next = Math.floor(Math.random() * 9);
    if (next === previousMole) next = (next + 1 + Math.floor(Math.random() * 8)) % 9;
    previousMole = next;
    moleIndex = next;
    moleTimer = .68 + Math.random() * .34;
  }

  function updateWhack(dt) {
    whackTime -= dt;
    moleTimer -= dt;
    if (whackTime <= 0) {
      endGame();
      return;
    }
    if (moleTimer <= 0) {
      if (moleIndex >= 0) {
        moleIndex = -1;
        moleTimer = .16;
      } else {
        chooseMole();
      }
    }
  }

  function hitMole() {
    if (moleIndex < 0) return;
    const column = moleIndex % 3;
    const row = Math.floor(moleIndex / 3);
    const x = 90 + column * 120;
    const y = 170 + row * 105;
    score += 5;
    scoreEl.textContent = pad(score);
    burst(x, y, '#f8e329', 18);
    moleIndex = -1;
    moleTimer = .13;
  }

  function stopPower() {
    if (powerStopped) return;
    powerStopped = true;
    const accuracy = Math.abs(powerPosition - .5);
    powerLastPoints = Math.max(0, Math.round(20 - accuracy * 40));
    score += powerLastPoints;
    scoreEl.textContent = pad(score);
    powerPause = .72;
    burst(40 + powerPosition * 340, 255, powerLastPoints >= 16 ? '#f8e329' : '#ff3d8d', 18);
  }

  function updatePower(dt) {
    if (powerStopped) {
      powerPause -= dt;
      if (powerPause <= 0) {
        if (powerRound >= 5) {
          endGame();
          return;
        }
        powerRound += 1;
        powerStopped = false;
        powerLastPoints = null;
        powerPosition = powerRound % 2 === 0 ? 1 : 0;
        powerDirection = powerRound % 2 === 0 ? -1 : 1;
      }
      return;
    }
    const roundSpeed = .82 + (powerRound - 1) * .28;
    powerPosition += powerDirection * dt * roundSpeed;
    if (powerPosition >= 1) { powerPosition = 1; powerDirection = -1; }
    if (powerPosition <= 0) { powerPosition = 0; powerDirection = 1; }
  }

  function updateEffects(dt) {
    particles.forEach(particle => {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 90 * dt;
      particle.life -= dt * 1.9;
    });
    particles = particles.filter(particle => particle.life > 0);
    stars.forEach(star => {
      star.y += star.speed * dt;
      if (star.y > canvas.height) { star.y = 0; star.x = Math.random() * canvas.width; }
    });
  }

  function update(delta) {
    const dt = Math.min(delta, .035);
    if (currentGame === 'neon') updateNeon(dt);
    if (currentGame === 'whack') updateWhack(dt);
    if (currentGame === 'power') updatePower(dt);
    updateEffects(dt);
  }

  function drawBackground(showLanes = false) {
    ctx.fillStyle = '#080910';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    stars.forEach(star => {
      ctx.globalAlpha = star.alpha;
      ctx.fillStyle = '#fff';
      ctx.fillRect(star.x, star.y, star.size, star.size);
    });
    ctx.globalAlpha = 1;

    if (showLanes) {
      ctx.strokeStyle = 'rgba(44,217,255,.1)';
      ctx.lineWidth = 1;
      for (let i = 1; i < lanes; i += 1) {
        ctx.setLineDash([4, 9]);
        ctx.beginPath();
        ctx.moveTo(i * laneWidth, 0);
        ctx.lineTo(i * laneWidth, canvas.height);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }

  function drawNeon() {
    drawBackground(true);
    bonusDots.forEach(dot => {
      ctx.save();
      ctx.translate(dot.x, dot.y);
      ctx.scale(Math.abs(Math.cos(dot.rotation)) * .7 + .3, 1);
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#f8e329';
      ctx.fillStyle = '#f8e329';
      ctx.beginPath();
      ctx.arc(0, 0, dot.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    obstacles.forEach(obstacle => {
      ctx.save();
      ctx.shadowBlur = 13;
      ctx.shadowColor = obstacle.hue;
      ctx.fillStyle = obstacle.hue;
      ctx.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
      ctx.fillStyle = '#080910';
      ctx.fillRect(obstacle.x + 9, obstacle.y + 9, obstacle.width - 18, obstacle.height - 18);
      ctx.fillStyle = obstacle.hue;
      ctx.fillRect(obstacle.x + obstacle.width / 2 - 5, obstacle.y + 9, 10, obstacle.height - 18);
      ctx.restore();
    });

    if (state !== 'over' || particles.length) {
      const centerX = player.x + player.width / 2;
      const centerY = player.y + player.height / 2;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(Math.PI / 4);
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#2cd9ff';
      ctx.strokeStyle = '#2cd9ff';
      ctx.lineWidth = 5;
      ctx.strokeRect(-17, -17, 34, 34);
      ctx.fillStyle = '#f8e329';
      ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }
  }

  function drawWhack() {
    drawBackground();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a5a4ad';
    ctx.font = 'bold 12px Courier New';
    ctx.fillText(`TIME ${Math.max(0, whackTime).toFixed(1)}s`, canvas.width / 2, 62);
    ctx.fillStyle = '#5d5c66';
    ctx.font = 'bold 9px Courier New';
    ctx.fillText('PRESS WHEN THE STRIPED TARGET APPEARS', canvas.width / 2, 84);

    for (let index = 0; index < 9; index += 1) {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 90 + column * 120;
      const y = 170 + row * 105;
      ctx.fillStyle = '#181821';
      ctx.beginPath();
      ctx.arc(x, y, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#33323c';
      ctx.lineWidth = 3;
      ctx.stroke();

      if (index === moleIndex) {
        ctx.save();
        ctx.shadowBlur = 22;
        ctx.shadowColor = '#ff3d8d';
        ctx.fillStyle = '#ff3d8d';
        ctx.beginPath();
        ctx.arc(x, y, 29, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8e329';
        ctx.lineWidth = 4;
        for (let stripe = -18; stripe <= 18; stripe += 12) {
          ctx.beginPath();
          ctx.moveTo(x + stripe - 10, y - 15);
          ctx.lineTo(x + stripe + 10, y + 15);
          ctx.stroke();
        }
        ctx.fillStyle = '#080910';
        ctx.font = 'bold 9px Courier New';
        ctx.fillText('HIT', x, y + 4);
        ctx.restore();
      }
    }
    ctx.textAlign = 'start';
  }

  function drawPower() {
    drawBackground();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a5a4ad';
    ctx.font = 'bold 12px Courier New';
    ctx.fillText(`SHOT ${powerRound} / 5`, canvas.width / 2, 75);
    ctx.fillStyle = '#62616b';
    ctx.font = 'bold 9px Courier New';
    ctx.fillText('STOP THE MARKER IN THE STRIPED CENTER', canvas.width / 2, 98);

    const meterX = 40;
    const meterY = 220;
    const meterWidth = 340;
    ctx.fillStyle = '#17171f';
    ctx.fillRect(meterX, meterY, meterWidth, 70);
    ctx.strokeStyle = '#393842';
    ctx.lineWidth = 3;
    ctx.strokeRect(meterX, meterY, meterWidth, 70);

    ctx.fillStyle = '#f8e329';
    ctx.fillRect(180, meterY + 3, 60, 64);
    ctx.fillStyle = '#080910';
    for (let stripe = 184; stripe < 240; stripe += 12) ctx.fillRect(stripe, meterY + 3, 5, 64);

    const markerX = meterX + powerPosition * meterWidth;
    ctx.save();
    ctx.shadowBlur = 18;
    ctx.shadowColor = powerStopped ? '#ff3d8d' : '#2cd9ff';
    ctx.fillStyle = powerStopped ? '#ff3d8d' : '#2cd9ff';
    ctx.beginPath();
    ctx.moveTo(markerX, meterY - 20);
    ctx.lineTo(markerX - 13, meterY - 42);
    ctx.lineTo(markerX + 13, meterY - 42);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(markerX - 3, meterY - 18, 6, 106);
    ctx.restore();

    ctx.fillStyle = '#74737d';
    ctx.font = 'bold 9px Courier New';
    ctx.fillText('EARLY', 60, 318);
    ctx.fillText('PERFECT', 210, 318);
    ctx.fillText('LATE', 360, 318);
    if (powerLastPoints !== null) {
      ctx.fillStyle = powerLastPoints >= 16 ? '#f8e329' : '#ff3d8d';
      ctx.font = 'bold 42px Impact';
      ctx.fillText(`+${powerLastPoints}`, canvas.width / 2, 400);
      ctx.fillStyle = '#8b8a93';
      ctx.font = 'bold 9px Courier New';
      ctx.fillText(powerLastPoints >= 16 ? 'SOLID HIT' : 'THE CENTER WAS RIGHT THERE', canvas.width / 2, 426);
    }
    ctx.textAlign = 'start';
  }

  function drawParticles() {
    particles.forEach(particle => {
      ctx.globalAlpha = Math.max(0, particle.life);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (currentGame === 'neon') drawNeon();
    if (currentGame === 'whack') drawWhack();
    if (currentGame === 'power') drawPower();
    drawParticles();
  }

  function loop(time) {
    const delta = (time - lastTime) / 1000;
    lastTime = time;
    if (state === 'playing') update(delta);
    else if (particles.length) updateEffects(Math.min(delta, .035));
    draw();
    if (state === 'playing' || particles.length) animationId = requestAnimationFrame(loop);
  }

  function primaryAction() {
    if (state !== 'playing') return;
    if (currentGame === 'whack') hitMole();
    if (currentGame === 'power') stopPower();
  }

  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'a', 'd', ' ', 'enter'].includes(key)) event.preventDefault();
    if (event.repeat) return;

    if (state !== 'playing' && (key === ' ' || key === 'enter')) {
      startGame();
      return;
    }
    if (currentGame === 'neon') {
      if (key === 'arrowleft' || key === 'a') move(-1);
      if (key === 'arrowright' || key === 'd') move(1);
    } else if (currentGame === 'whack') {
      const navigationKeys = ['tab', 'shift', 'control', 'alt', 'meta', 'escape'];
      if (!navigationKeys.includes(key)) primaryAction();
    } else if (currentGame === 'power' && (key === ' ' || key === 'enter')) {
      primaryAction();
    }
  });

  canvas.addEventListener('pointerdown', event => {
    if (state !== 'playing') return;
    if (currentGame === 'neon') {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width * canvas.width;
      move(x < canvas.width / 2 ? -1 : 1);
    } else {
      primaryAction();
    }
  });

  document.getElementById('startButton').addEventListener('click', startGame);
  document.getElementById('retryButton').addEventListener('click', startGame);
  document.getElementById('closeGameOver').addEventListener('click', () => {
    gameOverOverlay.classList.remove('is-visible');
    startOverlay.classList.add('is-visible');
    state = 'idle';
  });

  document.querySelectorAll('.game-tab').forEach(tab => {
    tab.addEventListener('click', () => setGame(tab.dataset.game));
  });

  document.querySelectorAll('[data-select-game]').forEach(button => {
    button.addEventListener('click', () => {
      setGame(button.dataset.selectGame);
      document.getElementById('games').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  ['heroPlay', 'recordsPlay', 'finalPlay'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
      document.getElementById('games').scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(startGame, 500);
    });
  });

  document.getElementById('walletButton').addEventListener('click', () => {
    document.getElementById('tokens').scrollIntoView({ behavior: 'smooth' });
  });

  makeStars();
  setGame(currentGame, false);
})();
