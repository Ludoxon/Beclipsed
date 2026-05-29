(function() {
  'use strict';

  // ==================== CONFIG ====================
  var GRID = 8;
  var CELL = 64;
  var GEM_R = 26;
  var ORIGIN_X = 44;
  var ORIGIN_Y = 52;
  var SWAP_MS = 250;
  var CLEAR_MS = 350;
  var FALL_MS = 120;
  var CASCADE_PAUSE_MS = 150;
  var HINT_DELAY = 5000;
  var NONE = 0, FLAME = 1, STAR = 2, HYPER = 3;

  var COLORS = [
    { hex: '#E0115F', hi: '#FF4488', lo: '#A00040' },
    { hex: '#FF6600', hi: '#FF9944', lo: '#CC4400' },
    { hex: '#FFD700', hi: '#FFEE66', lo: '#CCA800' },
    { hex: '#50C878', hi: '#80EEA8', lo: '#308858' },
    { hex: '#0F52BA', hi: '#4488EE', lo: '#0A3880' },
    { hex: '#CC8844', hi: '#FFAA66', lo: '#996630' },
    { hex: '#AAAAAA', hi: '#CCCCCC', lo: '#777777' }
  ];

  var MATCH_PTS = [0, 0, 0, 10, 20, 30, 50, 50, 50, 50];
  var CASCADE_BONUS = [0, 0, 10, 20, 30, 50, 70, 90, 110];

  // ==================== STATE ====================
  var game = {
    currentScreen: 'title-screen',
    boardState: 'IDLE',
    grid: [],
    cursor: { r: 3, c: 3 },
    selected: null,
    score: 0,
    level: 1,
    levelProgress: 0,
    matchesThisLevel: 0,
    cascadeDepth: 0,
    maxCascade: 0,
    comboText: '',
    comboTimer: 0,
    hintTimer: 0,
    hintMove: null,
    swapAnim: null,
    clearAnims: [],
    fallAnims: [],
    particles: [],
    running: false,
    paused: false,
    lastTime: 0,
    cascadePauseTimer: 0,
    swappedR1: -1, swappedC1: -1,
    swappedR2: -1, swappedC2: -1,
    highScore: 0,
    highLevel: 0,
    bestCascade: 0
  };

  var screens = {};
  var ctx = null;
  var animFrameId = null;
  var audioCtx = null, sfxGain = null;
  var isMuted = false;
  var musicEl = null, musicMuted = false;

  // ==================== SCREENS ====================
  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function navigateTo(id) {
    Object.values(screens).forEach(function(s) { s.classList.add('hidden'); });
    if (screens[id]) {
      screens[id].classList.remove('hidden');
      game.currentScreen = id;
      onScreenEnter(id);
    }
  }

  function onScreenEnter(id) {
    if (id === 'title-screen') {
      stopGameLoop();
      loadHighScores();
      updateTitleHighScore();
      loadMutePreference();
      loadMusicMutePreference();
      stopMusic();
      var startBtn = document.getElementById('start-btn');
      if (startBtn) startBtn.focus();
    } else if (id === 'game-screen') {
      resetGame();
      startGameLoop();
      initMusic();
      startMusic();
    } else if (id === 'gameover-screen') {
      stopGameLoop();
      stopMusic();
      showGameOver();
    }
  }

  // ==================== AUDIO ====================
  function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    sfxGain = audioCtx.createGain();
    sfxGain.gain.value = isMuted ? 0 : 0.25;
    sfxGain.connect(audioCtx.destination);
  }

  function loadMutePreference() {
    try { isMuted = localStorage.getItem('mdg_beclipsed_sfx_mute') === '1'; } catch (e) { /* ignore */ }
    var btn = document.getElementById('mute-btn');
    if (btn) btn.textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
  }

  function toggleMute() {
    isMuted = !isMuted;
    if (sfxGain) sfxGain.gain.value = isMuted ? 0 : 0.25;
    var btn = document.getElementById('mute-btn');
    if (btn) btn.textContent = isMuted ? 'SFX: OFF' : 'SFX: ON';
    try { localStorage.setItem('mdg_beclipsed_sfx_mute', isMuted ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  function initMusic() {
    if (musicEl) return;
    musicEl = new Audio('screen-saver.mp3');
    musicEl.loop = true;
    musicEl.volume = musicMuted ? 0 : 0.15;
    musicEl.preload = 'auto';
  }

  function startMusic() {
    if (!musicEl) initMusic();
    if (!musicMuted && musicEl) { musicEl.currentTime = 0; musicEl.play().catch(function(){}); }
  }
  function stopMusic() {
    if (musicEl) { musicEl.pause(); musicEl.currentTime = 0; }
  }
  function loadMusicMutePreference() {
    try { musicMuted = localStorage.getItem('mdg_beclipsed_music_mute') === '1'; } catch(e) {}
    var btn = document.getElementById('music-btn');
    if (btn) btn.textContent = musicMuted ? 'Music: OFF' : 'Music: ON';
  }
  function toggleMusicMute() {
    musicMuted = !musicMuted;
    if (musicEl) musicEl.volume = musicMuted ? 0 : 0.15;
    var btn = document.getElementById('music-btn');
    if (btn) btn.textContent = musicMuted ? 'Music: OFF' : 'Music: ON';
    try { localStorage.setItem('mdg_beclipsed_music_mute', musicMuted ? '1' : '0'); } catch(e) {}
  }

  function playSound(name, extra) {
    if (!audioCtx || audioCtx.state === 'suspended') return;
    var t = audioCtx.currentTime;
    var osc, gain;
    switch (name) {
      case 'nav':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'sine'; osc.frequency.value = 800;
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.04);
        break;
      case 'select':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, t);
        osc.frequency.exponentialRampToValueAtTime(900, t + 0.1);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.12);
        break;
      case 'swap':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(400, t);
        osc.frequency.exponentialRampToValueAtTime(600, t + 0.15);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.18);
        break;
      case 'match':
        var baseFreq = 440 * Math.pow(2, ((extra || 0) * 2) / 12);
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'triangle'; osc.frequency.value = baseFreq;
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.2);
        break;
      case 'error':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'square'; osc.frequency.value = 100;
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.2);
        break;
      case 'levelup':
        [262, 330, 392, 523].forEach(function(f, i) {
          var o = audioCtx.createOscillator(); var g = audioCtx.createGain();
          o.type = 'sine'; o.frequency.value = f;
          var s = t + i * 0.12;
          g.gain.setValueAtTime(0, s);
          g.gain.linearRampToValueAtTime(0.2, s + 0.05);
          g.gain.exponentialRampToValueAtTime(0.001, s + 0.4);
          o.connect(g); g.connect(sfxGain);
          o.start(s); o.stop(s + 0.4);
        });
        break;
      case 'gameover':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(400, t);
        osc.frequency.exponentialRampToValueAtTime(50, t + 0.5);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.6);
        break;
      case 'special':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, t);
        osc.frequency.exponentialRampToValueAtTime(800, t + 0.3);
        osc.frequency.exponentialRampToValueAtTime(200, t + 0.6);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.7);
        break;
      case 'explosion':
        osc = audioCtx.createOscillator(); gain = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(300, t);
        osc.frequency.exponentialRampToValueAtTime(40, t + 0.4);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(gain); gain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.45);
        break;
    }
  }

  // ==================== HIGH SCORES ====================
  function loadHighScores() {
    try {
      var d = JSON.parse(localStorage.getItem('mdg_beclipsed') || '{}');
      game.highScore = d.highScore || 0;
      game.highLevel = d.highLevel || 0;
      game.bestCascade = d.bestCascade || 0;
    } catch (e) { /* ignore */ }
  }

  function saveHighScores() {
    try {
      var isNew = false;
      if (game.score > game.highScore) { game.highScore = game.score; isNew = true; }
      if (game.level > game.highLevel) { game.highLevel = game.level; isNew = true; }
      if (game.maxCascade > game.bestCascade) { game.bestCascade = game.maxCascade; isNew = true; }
      if (isNew) {
        localStorage.setItem('mdg_beclipsed', JSON.stringify({
          highScore: game.highScore, highLevel: game.highLevel, bestCascade: game.bestCascade
        }));
      }
      return isNew;
    } catch (e) { return false; }
  }

  function updateTitleHighScore() {
    var el = document.getElementById('title-highscore');
    if (el) el.textContent = game.highScore > 0 ? 'High Score: ' + game.highScore.toLocaleString() : '';
  }

  // ==================== BOARD GENERATION ====================
  function generateBoard() {
    game.grid = [];
    for (var r = 0; r < GRID; r++) {
      game.grid[r] = [];
      for (var c = 0; c < GRID; c++) {
        var avoid = [];
        if (c >= 2 && game.grid[r][c - 1].color === game.grid[r][c - 2].color)
          avoid.push(game.grid[r][c - 1].color);
        if (r >= 2 && game.grid[r - 1][c].color === game.grid[r - 2][c].color)
          avoid.push(game.grid[r - 1][c].color);
        var color;
        do { color = Math.floor(Math.random() * 7); } while (avoid.indexOf(color) !== -1);
        game.grid[r][c] = { color: color, special: NONE };
      }
    }
    if (!findValidMove()) generateBoard();
  }

  // ==================== MATCH DETECTION ====================
  function findMatches() {
    var groups = [];

    for (var r = 0; r < GRID; r++) {
      var start = 0;
      for (var c = 1; c <= GRID; c++) {
        if (c < GRID && game.grid[r][c] && game.grid[r][start] &&
            game.grid[r][c].color === game.grid[r][start].color &&
            game.grid[r][c].color >= 0) continue;
        var len = c - start;
        if (len >= 3 && game.grid[r][start] && game.grid[r][start].color >= 0) {
          var cells = [];
          for (var k = start; k < c; k++) cells.push({ r: r, c: k });
          groups.push({ cells: cells, dir: 'h', color: game.grid[r][start].color });
        }
        start = c;
      }
    }

    for (var c = 0; c < GRID; c++) {
      var start = 0;
      for (var r = 1; r <= GRID; r++) {
        if (r < GRID && game.grid[r][c] && game.grid[start][c] &&
            game.grid[r][c].color === game.grid[start][c].color &&
            game.grid[r][c].color >= 0) continue;
        var len = r - start;
        if (len >= 3 && game.grid[start][c] && game.grid[start][c].color >= 0) {
          var cells = [];
          for (var k = start; k < r; k++) cells.push({ r: k, c: c });
          groups.push({ cells: cells, dir: 'v', color: game.grid[start][c].color });
        }
        start = r;
      }
    }

    return groups;
  }

  // ==================== SPECIAL GEM CREATION ====================
  function determineSpecials(groups) {
    var cellGroupCount = {};
    for (var i = 0; i < groups.length; i++) {
      for (var j = 0; j < groups[i].cells.length; j++) {
        var key = groups[i].cells[j].r + ',' + groups[i].cells[j].c;
        cellGroupCount[key] = (cellGroupCount[key] || 0) + 1;
      }
    }

    var specials = [];
    var usedPositions = {};

    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var len = g.cells.length;

      var intersection = null;
      for (var j = 0; j < g.cells.length; j++) {
        var key = g.cells[j].r + ',' + g.cells[j].c;
        if (cellGroupCount[key] > 1) { intersection = g.cells[j]; break; }
      }

      if (intersection) {
        var ikey = intersection.r + ',' + intersection.c;
        if (!usedPositions[ikey]) {
          specials.push({ r: intersection.r, c: intersection.c, color: g.color, type: STAR });
          usedPositions[ikey] = true;
        }
      } else if (len >= 5) {
        var pos = getSpecialPos(g);
        specials.push({ r: pos.r, c: pos.c, color: g.color, type: HYPER });
        usedPositions[pos.r + ',' + pos.c] = true;
      } else if (len === 4) {
        var pos = getSpecialPos(g);
        specials.push({ r: pos.r, c: pos.c, color: g.color, type: FLAME });
        usedPositions[pos.r + ',' + pos.c] = true;
      }
    }

    return specials;
  }

  function getSpecialPos(group) {
    for (var i = 0; i < group.cells.length; i++) {
      var cell = group.cells[i];
      if ((cell.r === game.swappedR1 && cell.c === game.swappedC1) ||
          (cell.r === game.swappedR2 && cell.c === game.swappedC2)) {
        return cell;
      }
    }
    return group.cells[Math.floor(group.cells.length / 2)];
  }

  // ==================== SPECIAL GEM ACTIVATION ====================
  function collectClearSet(groups, specials) {
    var toClear = {};

    var allCells = [];
    for (var i = 0; i < groups.length; i++) {
      for (var j = 0; j < groups[i].cells.length; j++) {
        allCells.push(groups[i].cells[j]);
      }
    }

    for (var i = 0; i < allCells.length; i++) {
      var r = allCells[i].r, c = allCells[i].c;
      var gem = game.grid[r][c];
      if (!gem) continue;

      if (gem.special === FLAME) {
        for (var dr = -1; dr <= 1; dr++) {
          for (var dc = -1; dc <= 1; dc++) {
            var nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) toClear[nr + ',' + nc] = true;
          }
        }
        playSound('explosion');
      } else if (gem.special === STAR) {
        for (var k = 0; k < GRID; k++) {
          toClear[r + ',' + k] = true;
          toClear[k + ',' + c] = true;
        }
        playSound('explosion');
      }
    }

    for (var i = 0; i < allCells.length; i++) {
      toClear[allCells[i].r + ',' + allCells[i].c] = true;
    }

    return toClear;
  }

  // ==================== SPECIAL COMBOS ====================
  function handleSpecialCombo(r1, c1, r2, c2) {
    var g1 = game.grid[r1][c1], g2 = game.grid[r2][c2];
    if (!g1 || !g2) return null;
    var s1 = g1.special, s2 = g2.special;
    if (s1 === NONE && s2 === NONE) return null;

    var toClear = {};

    if (s1 === HYPER && s2 === HYPER) {
      for (var r = 0; r < GRID; r++)
        for (var c = 0; c < GRID; c++) toClear[r + ',' + c] = true;
      playSound('special');
      return toClear;
    }

    if (s1 === HYPER || s2 === HYPER) {
      var hyperR = s1 === HYPER ? r1 : r2, hyperC = s1 === HYPER ? c1 : c2;
      var otherR = s1 === HYPER ? r2 : r1, otherC = s1 === HYPER ? c2 : c1;
      var otherGem = game.grid[otherR][otherC];
      var targetColor = otherGem.color;
      var otherSpecial = otherGem.special;

      toClear[hyperR + ',' + hyperC] = true;
      toClear[otherR + ',' + otherC] = true;

      if (otherSpecial === FLAME) {
        for (var r = 0; r < GRID; r++) {
          for (var c = 0; c < GRID; c++) {
            if (game.grid[r][c] && game.grid[r][c].color === targetColor) {
              for (var dr = -1; dr <= 1; dr++) {
                for (var dc = -1; dc <= 1; dc++) {
                  var nr = r + dr, nc = c + dc;
                  if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) toClear[nr + ',' + nc] = true;
                }
              }
            }
          }
        }
      } else if (otherSpecial === STAR) {
        for (var r = 0; r < GRID; r++) {
          for (var c = 0; c < GRID; c++) {
            if (game.grid[r][c] && game.grid[r][c].color === targetColor) {
              for (var k = 0; k < GRID; k++) {
                toClear[r + ',' + k] = true;
                toClear[k + ',' + c] = true;
              }
            }
          }
        }
      } else {
        for (var r = 0; r < GRID; r++) {
          for (var c = 0; c < GRID; c++) {
            if (game.grid[r][c] && game.grid[r][c].color === targetColor)
              toClear[r + ',' + c] = true;
          }
        }
      }
      playSound('special');
      return toClear;
    }

    if (s1 === FLAME && s2 === FLAME) {
      for (var dr = -2; dr <= 2; dr++) {
        for (var dc = -2; dc <= 2; dc++) {
          var nr = r1 + dr, nc = c1 + dc;
          if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) toClear[nr + ',' + nc] = true;
        }
      }
      playSound('explosion');
      return toClear;
    }

    if (s1 === STAR && s2 === STAR) {
      for (var k = 0; k < GRID; k++) {
        toClear[r1 + ',' + k] = true;
        toClear[r2 + ',' + k] = true;
        toClear[k + ',' + c1] = true;
        toClear[k + ',' + c2] = true;
      }
      playSound('explosion');
      return toClear;
    }

    if ((s1 === FLAME && s2 === STAR) || (s1 === STAR && s2 === FLAME)) {
      var centerR = s1 === STAR ? r1 : r2;
      var centerC = s1 === STAR ? c1 : c2;
      for (var dr = -1; dr <= 1; dr++) {
        var row = centerR + dr;
        if (row >= 0 && row < GRID) {
          for (var k = 0; k < GRID; k++) toClear[row + ',' + k] = true;
        }
      }
      for (var dc = -1; dc <= 1; dc++) {
        var col = centerC + dc;
        if (col >= 0 && col < GRID) {
          for (var k = 0; k < GRID; k++) toClear[k + ',' + col] = true;
        }
      }
      playSound('explosion');
      return toClear;
    }

    return null;
  }

  // ==================== GRAVITY & FILL ====================
  function applyGravity() {
    game.fallAnims = [];
    for (var c = 0; c < GRID; c++) {
      var writeR = GRID - 1;
      for (var r = GRID - 1; r >= 0; r--) {
        if (game.grid[r][c]) {
          if (r !== writeR) {
            game.grid[writeR][c] = game.grid[r][c];
            game.grid[r][c] = null;
            game.fallAnims.push({
              col: c, fromR: r, toR: writeR,
              gem: game.grid[writeR][c],
              t: 0, duration: (writeR - r) * FALL_MS
            });
          }
          writeR--;
        }
      }
      var emptyCount = writeR + 1;
      for (var i = writeR; i >= 0; i--) {
        var color = Math.floor(Math.random() * 7);
        game.grid[i][c] = { color: color, special: NONE };
        game.fallAnims.push({
          col: c, fromR: i - emptyCount, toR: i,
          gem: game.grid[i][c],
          t: 0, duration: emptyCount * FALL_MS
        });
      }
    }
  }

  // ==================== VALID MOVE DETECTION ====================
  function findValidMove() {
    for (var r = 0; r < GRID; r++) {
      for (var c = 0; c < GRID; c++) {
        if (!game.grid[r][c]) continue;

        if (game.grid[r][c].special === HYPER) {
          if (c < GRID - 1 && game.grid[r][c + 1]) return { r1: r, c1: c, r2: r, c2: c + 1 };
          if (r < GRID - 1 && game.grid[r + 1][c]) return { r1: r, c1: c, r2: r + 1, c2: c };
          if (c > 0 && game.grid[r][c - 1]) return { r1: r, c1: c, r2: r, c2: c - 1 };
          if (r > 0 && game.grid[r - 1][c]) return { r1: r, c1: c, r2: r - 1, c2: c };
        }

        if (game.grid[r][c].special !== NONE) {
          if (c < GRID - 1 && game.grid[r][c + 1] && game.grid[r][c + 1].special !== NONE)
            return { r1: r, c1: c, r2: r, c2: c + 1 };
          if (r < GRID - 1 && game.grid[r + 1][c] && game.grid[r + 1][c].special !== NONE)
            return { r1: r, c1: c, r2: r + 1, c2: c };
        }

        if (c < GRID - 1) {
          gridSwap(r, c, r, c + 1);
          if (hasMatchAt(r, c) || hasMatchAt(r, c + 1)) {
            gridSwap(r, c, r, c + 1);
            return { r1: r, c1: c, r2: r, c2: c + 1 };
          }
          gridSwap(r, c, r, c + 1);
        }
        if (r < GRID - 1) {
          gridSwap(r, c, r + 1, c);
          if (hasMatchAt(r, c) || hasMatchAt(r + 1, c)) {
            gridSwap(r, c, r + 1, c);
            return { r1: r, c1: c, r2: r + 1, c2: c };
          }
          gridSwap(r, c, r + 1, c);
        }
      }
    }
    return null;
  }

  function gridSwap(r1, c1, r2, c2) {
    var tmp = game.grid[r1][c1];
    game.grid[r1][c1] = game.grid[r2][c2];
    game.grid[r2][c2] = tmp;
  }

  function hasMatchAt(r, c) {
    if (!game.grid[r][c]) return false;
    var color = game.grid[r][c].color;
    if (color < 0) return false;

    var left = c, right = c;
    while (left > 0 && game.grid[r][left - 1] && game.grid[r][left - 1].color === color) left--;
    while (right < GRID - 1 && game.grid[r][right + 1] && game.grid[r][right + 1].color === color) right++;
    if (right - left + 1 >= 3) return true;

    var top = r, bottom = r;
    while (top > 0 && game.grid[top - 1][c] && game.grid[top - 1][c].color === color) top--;
    while (bottom < GRID - 1 && game.grid[bottom + 1][c] && game.grid[bottom + 1][c].color === color) bottom++;
    if (bottom - top + 1 >= 3) return true;

    return false;
  }

  // ==================== GAME LOGIC ====================
  function resetGame() {
    game.score = 0;
    game.level = 1;
    game.levelProgress = 0;
    game.matchesThisLevel = 0;
    game.cascadeDepth = 0;
    game.maxCascade = 0;
    game.boardState = 'IDLE';
    game.selected = null;
    game.cursor = { r: 3, c: 3 };
    game.swapAnim = null;
    game.clearAnims = [];
    game.fallAnims = [];
    game.particles = [];
    game.hintTimer = 0;
    game.hintMove = null;
    game.comboText = '';
    game.comboTimer = 0;
    game.cascadePauseTimer = 0;
    game.swappedR1 = -1; game.swappedC1 = -1;
    game.swappedR2 = -1; game.swappedC2 = -1;
    game.paused = false;
    document.getElementById('pause-overlay').classList.add('hidden');
    generateBoard();
    updateHUD();
  }

  function startSwap(r1, c1, r2, c2) {
    game.swappedR1 = r1; game.swappedC1 = c1;
    game.swappedR2 = r2; game.swappedC2 = c2;

    var g1 = game.grid[r1][c1], g2 = game.grid[r2][c2];
    var comboResult = null;
    if (g1 && g2 && (g1.special !== NONE || g2.special !== NONE)) {
      comboResult = handleSpecialCombo(r1, c1, r2, c2);
    }

    game.boardState = 'SWAPPING';
    game.swapAnim = {
      r1: r1, c1: c1, r2: r2, c2: c2,
      t: 0, duration: SWAP_MS,
      isBack: false, combo: comboResult
    };
    playSound('swap');
  }

  function onSwapComplete() {
    var sa = game.swapAnim;
    game.swapAnim = null;

    if (sa.combo) {
      sa.combo[sa.r1 + ',' + sa.c1] = true;
      sa.combo[sa.r2 + ',' + sa.c2] = true;
      game.cascadeDepth = 0;
      clearCells(sa.combo);
      return;
    }

    gridSwap(sa.r1, sa.c1, sa.r2, sa.c2);

    var groups = findMatches();
    if (groups.length > 0) {
      game.cascadeDepth = 0;
      processMatches(groups);
    } else {
      game.boardState = 'SWAP_BACK';
      game.swapAnim = {
        r1: sa.r1, c1: sa.c1, r2: sa.r2, c2: sa.c2,
        t: 0, duration: SWAP_MS,
        isBack: true, combo: null
      };
      playSound('error');
    }
  }

  function onSwapBackComplete() {
    var sa = game.swapAnim;
    gridSwap(sa.r1, sa.c1, sa.r2, sa.c2);
    game.swapAnim = null;
    game.boardState = 'IDLE';
    game.hintTimer = 0;
  }

  function processMatches(groups) {
    var specials = determineSpecials(groups);
    var toClear = collectClearSet(groups, specials);

    var totalGems = Object.keys(toClear).length;
    addScore(totalGems, groups.length);

    var specialPositions = {};
    for (var i = 0; i < specials.length; i++) {
      var sp = specials[i];
      var key = sp.r + ',' + sp.c;
      specialPositions[key] = true;
      game.grid[sp.r][sp.c] = { color: sp.type === HYPER ? -1 : sp.color, special: sp.type };
    }

    var keys = Object.keys(toClear);
    for (var i = 0; i < keys.length; i++) {
      if (specialPositions[keys[i]]) delete toClear[keys[i]];
    }

    clearCells(toClear);
  }

  function clearCells(toClearObj) {
    game.boardState = 'CLEARING';
    game.clearAnims = [];

    var keys = Object.keys(toClearObj);
    for (var i = 0; i < keys.length; i++) {
      var parts = keys[i].split(',');
      var r = parseInt(parts[0]), c = parseInt(parts[1]);
      if (r >= 0 && r < GRID && c >= 0 && c < GRID && game.grid[r][c]) {
        var gem = game.grid[r][c];
        spawnParticles(r, c, gem.color);
        game.clearAnims.push({
          r: r, c: c, t: 0, duration: CLEAR_MS,
          color: gem.color, special: gem.special
        });
        game.grid[r][c] = null;
      }
    }

    if (game.clearAnims.length === 0) {
      onClearComplete();
      return;
    }

    playSound('match', game.cascadeDepth);

    if (game.cascadeDepth > 0) {
      game.comboText = 'x' + (game.cascadeDepth + 1) + ' CASCADE';
      game.comboTimer = 1500;
      updateHUD();
    }
  }

  function onClearComplete() {
    game.clearAnims = [];
    applyGravity();
    if (game.fallAnims.length > 0) {
      game.boardState = 'FALLING';
    } else {
      onFallComplete();
    }
  }

  function onFallComplete() {
    game.fallAnims = [];
    game.boardState = 'CASCADE_PAUSE';
    game.cascadePauseTimer = 0;
  }

  function onCascadePauseComplete() {
    var groups = findMatches();
    if (groups.length > 0) {
      game.cascadeDepth++;
      if (game.cascadeDepth > game.maxCascade) game.maxCascade = game.cascadeDepth;
      processMatches(groups);
    } else {
      game.cascadeDepth = 0;
      game.swappedR1 = -1; game.swappedC1 = -1;
      game.swappedR2 = -1; game.swappedC2 = -1;

      if (findValidMove()) {
        game.boardState = 'IDLE';
        game.hintTimer = 0;
        game.hintMove = null;
      } else {
        game.boardState = 'IDLE';
        playSound('gameover');
        setTimeout(function() {
          saveHighScores();
          navigateTo('gameover-screen');
        }, 800);
      }
    }
  }

  // ==================== SCORING ====================
  function addScore(totalGems, matchCount) {
    var base = MATCH_PTS[Math.min(totalGems, MATCH_PTS.length - 1)] || 50;
    var cascadeBonus = CASCADE_BONUS[Math.min(game.cascadeDepth, CASCADE_BONUS.length - 1)] || 110;
    if (game.cascadeDepth === 0) cascadeBonus = 0;
    var multiplier = 0.5 * game.level + 0.5;
    var points = Math.floor((base + cascadeBonus) * multiplier);
    game.score += points;

    game.matchesThisLevel += matchCount;
    var needed = 10 + game.level * 5;
    game.levelProgress = Math.min(game.matchesThisLevel / needed, 1);

    if (game.levelProgress >= 1) {
      game.level++;
      game.matchesThisLevel = 0;
      game.levelProgress = 0;
      playSound('levelup');
    }

    updateHUD();
  }

  // ==================== PARTICLES ====================
  function spawnParticles(r, c, colorIdx) {
    var cx = ORIGIN_X + c * CELL + CELL / 2;
    var cy = ORIGIN_Y + r * CELL + CELL / 2;
    var color = colorIdx >= 0 && colorIdx < COLORS.length ? COLORS[colorIdx].hex : '#FFFFFF';
    for (var i = 0; i < 6; i++) {
      var angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.5;
      var speed = 1.5 + Math.random() * 2;
      game.particles.push({
        x: cx, y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0, maxLife: 400,
        color: color, size: 3 + Math.random() * 3
      });
    }
  }

  // ==================== GAME LOOP ====================
  function startGameLoop() {
    game.running = true;
    game.lastTime = performance.now();
    animFrameId = requestAnimationFrame(tick);
  }

  function stopGameLoop() {
    game.running = false;
    if (animFrameId) { cancelAnimationFrame(animFrameId); animFrameId = null; }
  }

  function tick(now) {
    if (!game.running) return;
    var dt = Math.min(now - game.lastTime, 33.33);
    game.lastTime = now;
    if (!game.paused) update(dt);
    render();
    animFrameId = requestAnimationFrame(tick);
  }

  function update(dt) {
    if (game.swapAnim) {
      game.swapAnim.t += dt;
      if (game.swapAnim.t >= game.swapAnim.duration) {
        if (game.boardState === 'SWAP_BACK') onSwapBackComplete();
        else onSwapComplete();
      }
    }

    if (game.boardState === 'CLEARING') {
      var allDone = true;
      for (var i = 0; i < game.clearAnims.length; i++) {
        game.clearAnims[i].t += dt;
        if (game.clearAnims[i].t < game.clearAnims[i].duration) allDone = false;
      }
      if (allDone && game.clearAnims.length > 0) onClearComplete();
    }

    if (game.boardState === 'FALLING') {
      var allDone = true;
      for (var i = 0; i < game.fallAnims.length; i++) {
        game.fallAnims[i].t += dt;
        if (game.fallAnims[i].t < game.fallAnims[i].duration) allDone = false;
      }
      if (allDone && game.fallAnims.length > 0) onFallComplete();
    }

    if (game.boardState === 'CASCADE_PAUSE') {
      game.cascadePauseTimer += dt;
      if (game.cascadePauseTimer >= CASCADE_PAUSE_MS) onCascadePauseComplete();
    }

    for (var i = game.particles.length - 1; i >= 0; i--) {
      var p = game.particles[i];
      p.life += dt;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      if (p.life >= p.maxLife) game.particles.splice(i, 1);
    }

    if (game.boardState === 'IDLE' || game.boardState === 'SELECTED') {
      game.hintTimer += dt;
      if (game.hintTimer >= HINT_DELAY && !game.hintMove) {
        game.hintMove = findValidMove();
      }
    }

    if (game.comboTimer > 0) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) {
        game.comboText = '';
        game.comboTimer = 0;
        updateHUD();
      }
    }
  }

  // ==================== RENDER ====================
  function render() {
    ctx.clearRect(0, 0, 600, 600);
    drawBoard();
    drawGems();
    drawClearAnims();
    drawCursor();
    drawParticles();
  }

  function drawBoard() {
    ctx.fillStyle = '#08081a';
    ctx.fillRect(ORIGIN_X - 2, ORIGIN_Y - 2, GRID * CELL + 4, GRID * CELL + 4);

    ctx.strokeStyle = '#181830';
    ctx.lineWidth = 1;
    for (var i = 0; i <= GRID; i++) {
      ctx.beginPath();
      ctx.moveTo(ORIGIN_X + i * CELL, ORIGIN_Y);
      ctx.lineTo(ORIGIN_X + i * CELL, ORIGIN_Y + GRID * CELL);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ORIGIN_X, ORIGIN_Y + i * CELL);
      ctx.lineTo(ORIGIN_X + GRID * CELL, ORIGIN_Y + i * CELL);
      ctx.stroke();
    }
  }

  function drawGems() {
    for (var r = 0; r < GRID; r++) {
      for (var c = 0; c < GRID; c++) {
        var gem = game.grid[r][c];
        if (!gem) continue;

        var cx = ORIGIN_X + c * CELL + CELL / 2;
        var cy = ORIGIN_Y + r * CELL + CELL / 2;
        var scale = 1;
        var alpha = 1;

        if (game.swapAnim) {
          var sa = game.swapAnim;
          var progress = Math.min(sa.t / sa.duration, 1);
          var ease = easeInOut(progress);

          if (r === sa.r1 && c === sa.c1) {
            var tx = ORIGIN_X + sa.c2 * CELL + CELL / 2;
            var ty = ORIGIN_Y + sa.r2 * CELL + CELL / 2;
            cx += (tx - cx) * ease;
            cy += (ty - cy) * ease;
          } else if (r === sa.r2 && c === sa.c2) {
            var tx = ORIGIN_X + sa.c1 * CELL + CELL / 2;
            var ty = ORIGIN_Y + sa.r1 * CELL + CELL / 2;
            cx += (tx - cx) * ease;
            cy += (ty - cy) * ease;
          }
        }

        for (var f = 0; f < game.fallAnims.length; f++) {
          var fa = game.fallAnims[f];
          if (fa.gem === gem) {
            var progress = Math.min(fa.t / fa.duration, 1);
            var ease = easeIn(progress);
            var fromY = ORIGIN_Y + fa.fromR * CELL + CELL / 2;
            var toY = ORIGIN_Y + fa.toR * CELL + CELL / 2;
            cy = fromY + (toY - fromY) * ease;
            break;
          }
        }

        drawGem(cx, cy, gem.color, gem.special, scale, alpha);
      }
    }
  }

  function drawClearAnims() {
    for (var i = 0; i < game.clearAnims.length; i++) {
      var ca = game.clearAnims[i];
      var progress = Math.min(ca.t / ca.duration, 1);
      var cx = ORIGIN_X + ca.c * CELL + CELL / 2;
      var cy = ORIGIN_Y + ca.r * CELL + CELL / 2;
      var scale = 1 - progress * 0.8;
      var alpha = 1 - progress;
      drawGem(cx, cy, ca.color, ca.special, scale, alpha);
    }
  }

  function drawGem(cx, cy, colorIdx, special, scale, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    if(special === FLAME && colorIdx !== -1 && special !== HYPER) {
      var glowPulse = 0.3 + 0.2 * Math.sin(performance.now() / 300);
      ctx.fillStyle = 'rgba(255,100,0,' + glowPulse + ')';
      ctx.beginPath(); ctx.arc(0, 0, GEM_R + 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,50,0,' + (glowPulse * 0.5) + ')';
      ctx.beginPath(); ctx.arc(0, 0, GEM_R + 14, 0, Math.PI * 2); ctx.fill();
    }
    if(special === STAR && colorIdx !== -1 && special !== HYPER) {
      var glowPulse = 0.25 + 0.2 * Math.sin(performance.now() / 350);
      ctx.fillStyle = 'rgba(0,200,255,' + glowPulse + ')';
      ctx.beginPath(); ctx.arc(0, 0, GEM_R + 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,' + (glowPulse * 0.4) + ')';
      ctx.beginPath(); ctx.arc(0, 0, GEM_R + 14, 0, Math.PI * 2); ctx.fill();
    }

    if (colorIdx === -1 || special === HYPER) {
      var hue = (performance.now() / 15) % 360;
      ctx.fillStyle = 'hsl(' + hue + ', 80%, 60%)';
      ctx.beginPath();
      ctx.arc(0, 0, GEM_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -GEM_R * 0.6);
      ctx.lineTo(GEM_R * 0.6, 0);
      ctx.lineTo(0, GEM_R * 0.6);
      ctx.lineTo(-GEM_R * 0.6, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
      return;
    }

    switch(colorIdx) {
      case 0: // Mars
        ctx.fillStyle = '#CC4422';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#993322'; ctx.beginPath(); ctx.arc(-6, 4, 8, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#AA3318'; ctx.beginPath(); ctx.arc(8, -6, 5, 0, Math.PI*2); ctx.fill();
        // highlight
        ctx.fillStyle = 'rgba(255,200,150,0.3)'; ctx.beginPath(); ctx.arc(-8, -8, 10, 0, Math.PI*2); ctx.fill();
        break;
      case 1: // Sun
        ctx.fillStyle = '#FF8800';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#FFCC00';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R*0.7, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#FFEE88';
        ctx.beginPath(); ctx.arc(-4, -4, GEM_R*0.3, 0, Math.PI*2); ctx.fill();
        // corona rays
        ctx.strokeStyle = 'rgba(255,200,0,0.4)'; ctx.lineWidth = 2;
        for(var i=0;i<8;i++){var a=i*Math.PI/4;ctx.beginPath();ctx.moveTo(Math.cos(a)*GEM_R,Math.sin(a)*GEM_R);ctx.lineTo(Math.cos(a)*(GEM_R+6),Math.sin(a)*(GEM_R+6));ctx.stroke();}
        break;
      case 2: // Saturn
        ctx.fillStyle = '#DAA520';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R*0.75, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#C89418';
        ctx.beginPath(); ctx.arc(3, 2, GEM_R*0.55, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(255,230,150,0.3)'; ctx.beginPath(); ctx.arc(-5, -5, 8, 0, Math.PI*2); ctx.fill();
        // ring
        ctx.strokeStyle = '#EEDD88'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, 0, GEM_R+2, GEM_R*0.3, -0.3, 0, Math.PI*2); ctx.stroke();
        ctx.strokeStyle = 'rgba(200,180,100,0.5)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, 0, GEM_R+5, GEM_R*0.35, -0.3, 0, Math.PI*2); ctx.stroke();
        break;
      case 3: // Earth (green planet)
        ctx.fillStyle = '#33AA55';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#226633';
        ctx.beginPath(); ctx.arc(-4, -2, 10, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#2D7A2D';
        ctx.beginPath(); ctx.arc(8, 5, 7, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(3, -8, 6, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(200,255,220,0.25)'; ctx.beginPath(); ctx.arc(-8, -8, 10, 0, Math.PI*2); ctx.fill();
        break;
      case 4: // Neptune
        ctx.fillStyle = '#1144AA';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#2266CC';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R*0.85, 0, Math.PI*2); ctx.fill();
        // bands
        ctx.strokeStyle = 'rgba(100,180,255,0.4)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 3, GEM_R*0.8, -0.5, Math.PI+0.5); ctx.stroke();
        ctx.fillStyle = 'rgba(150,200,255,0.2)'; ctx.beginPath(); ctx.arc(-6, -6, 9, 0, Math.PI*2); ctx.fill();
        break;
      case 5: // Jupiter
        ctx.fillStyle = '#CC8844';
        ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(0, 0, GEM_R, 0, Math.PI*2); ctx.clip();
        ctx.fillStyle = '#AA6633';
        ctx.fillRect(-GEM_R, -GEM_R+4, GEM_R*2, 6);
        ctx.fillRect(-GEM_R, -2, GEM_R*2, 8);
        ctx.fillRect(-GEM_R, GEM_R-12, GEM_R*2, 5);
        ctx.fillStyle = '#DDAA66';
        ctx.fillRect(-GEM_R, -GEM_R+12, GEM_R*2, 5);
        ctx.fillRect(-GEM_R, 8, GEM_R*2, 6);
        ctx.fillStyle = '#CC5533';
        ctx.beginPath(); ctx.ellipse(8, 4, 6, 4, 0.2, 0, Math.PI*2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(255,220,180,0.25)'; ctx.beginPath(); ctx.arc(-8, -8, 10, 0, Math.PI*2); ctx.fill();
        break;
      case 6: // Pluto (smaller)
        var plutoR = GEM_R * 0.65;
        ctx.fillStyle = '#AAAAAA';
        ctx.beginPath(); ctx.arc(0, 0, plutoR, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#888888';
        ctx.beginPath(); ctx.arc(-4, -3, 5, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#999999';
        ctx.beginPath(); ctx.arc(5, 2, 3, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#7a7a7a';
        ctx.beginPath(); ctx.arc(1, 6, 4, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(200,200,200,0.3)'; ctx.beginPath(); ctx.arc(-5, -5, 7, 0, Math.PI*2); ctx.fill();
        break;
    }

    if(special === STAR) {
      var orbitAngle = performance.now() / 500;
      var moonX = Math.cos(orbitAngle) * (GEM_R + 6);
      var moonY = Math.sin(orbitAngle) * (GEM_R * 0.4);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(moonX, moonY, 6, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(moonX, moonY, 9, 0, Math.PI*2); ctx.fill();
    }

    ctx.restore();
  }

  function drawCursor() {
    if (game.boardState !== 'IDLE' && game.boardState !== 'SELECTED') return;

    var cx = ORIGIN_X + game.cursor.c * CELL;
    var cy = ORIGIN_Y + game.cursor.r * CELL;

    ctx.strokeStyle = '#00d4ff';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx + 2, cy + 2, CELL - 4, CELL - 4);

    if (game.selected) {
      var sx = ORIGIN_X + game.selected.c * CELL;
      var sy = ORIGIN_Y + game.selected.r * CELL;
      var pulse = 0.4 + 0.3 * Math.sin(performance.now() / 200);
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 212, 255, ' + pulse + ')';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#00d4ff';
      ctx.shadowBlur = 15;
      ctx.strokeRect(sx + 1, sy + 1, CELL - 2, CELL - 2);
      ctx.restore();
    }

    if (game.hintMove && !game.selected) {
      var pulse = 0.15 + 0.2 * Math.sin(performance.now() / 400);
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 255, 136, ' + pulse + ')';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#00ff88';
      ctx.shadowBlur = 10;
      var h = game.hintMove;
      ctx.strokeRect(ORIGIN_X + h.c1 * CELL + 2, ORIGIN_Y + h.r1 * CELL + 2, CELL - 4, CELL - 4);
      ctx.strokeRect(ORIGIN_X + h.c2 * CELL + 2, ORIGIN_Y + h.r2 * CELL + 2, CELL - 4, CELL - 4);
      ctx.restore();
    }
  }

  function drawParticles() {
    for (var i = 0; i < game.particles.length; i++) {
      var p = game.particles[i];
      var alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - p.life / p.maxLife * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ==================== EASING ====================
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeIn(t) { return t * t; }

  // ==================== HUD ====================
  function updateHUD() {
    var scoreEl = document.getElementById('score-value');
    var levelEl = document.getElementById('level-value');
    var progressEl = document.getElementById('progress-fill');
    var comboEl = document.getElementById('combo-display');
    if (scoreEl) scoreEl.textContent = game.score.toLocaleString();
    if (levelEl) levelEl.textContent = game.level;
    if (progressEl) progressEl.style.width = (game.levelProgress * 100) + '%';
    if (comboEl) comboEl.textContent = game.comboText;
  }

  // ==================== GAME OVER ====================
  function showGameOver() {
    var isNew = saveHighScores();
    document.getElementById('result-score').textContent = game.score.toLocaleString();
    document.getElementById('result-level').textContent = game.level;
    document.getElementById('result-cascade').textContent = game.maxCascade;
    var newHigh = document.getElementById('new-highscore');
    if (newHigh) newHigh.classList.toggle('hidden', !isNew);
  }

  // ==================== INPUT ====================
  function setupEvents() {
    document.addEventListener('keydown', function(e) {
      switch (game.currentScreen) {
        case 'title-screen':
          initAudio();
          if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
          handleTitleInput(e);
          e.preventDefault();
          break;
        case 'game-screen':
          if (game.paused) handlePauseInput(e);
          else handleGameInput(e);
          e.preventDefault();
          break;
        case 'gameover-screen':
          if (e.key === 'Enter') {
            playSound('select');
            navigateTo('game-screen');
          }
          e.preventDefault();
          break;
      }
    });

    document.addEventListener('click', function(e) {
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) handleAction(actionEl.dataset.action);
    });

    document.addEventListener('visibilitychange', function() {
      if (document.hidden && game.running && !game.paused && game.currentScreen === 'game-screen') {
        togglePause();
      }
    });
  }

  function handleTitleInput(e) {
    var btns = document.querySelectorAll('#title-screen .title-btn');
    var focused = document.activeElement;
    var idx = Array.from(btns).indexOf(focused);
    switch (e.key) {
      case 'ArrowUp': case 'ArrowLeft':
        if (idx <= 0) idx = btns.length - 1; else idx--;
        btns[idx].focus(); playSound('nav'); break;
      case 'ArrowDown': case 'ArrowRight':
        if (idx >= btns.length - 1) idx = 0; else idx++;
        btns[idx].focus(); playSound('nav'); break;
      case 'Enter':
        if (focused && focused.dataset.title === 'mute') { toggleMute(); }
        else if (focused && focused.dataset.title === 'music') { toggleMusicMute(); }
        else { playSound('select'); navigateTo('game-screen'); }
        break;
    }
  }

  function handleAction(action) {
    switch (action) {
      case 'resume': togglePause(); break;
      case 'quit': togglePause(); navigateTo('title-screen'); break;
    }
  }

  function handleGameInput(e) {
    if (game.boardState !== 'IDLE' && game.boardState !== 'SELECTED') return;

    switch (e.key) {
      case 'ArrowUp':    moveCursor(-1, 0); break;
      case 'ArrowDown':  moveCursor(1, 0); break;
      case 'ArrowLeft':  moveCursor(0, -1); break;
      case 'ArrowRight': moveCursor(0, 1); break;
      case 'Enter':      handleSelect(); break;
      case 'Escape':     handleEscape(); break;
    }
  }

  function moveCursor(dr, dc) {
    game.hintTimer = 0;
    game.hintMove = null;

    if (game.boardState === 'SELECTED') {
      var sel = game.selected;
      var nr = sel.r + dr, nc = sel.c + dc;
      if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
        game.selected = null;
        game.boardState = 'IDLE';
        startSwap(sel.r, sel.c, nr, nc);
      } else {
        playSound('error');
      }
    } else {
      game.cursor.r = Math.max(0, Math.min(GRID - 1, game.cursor.r + dr));
      game.cursor.c = Math.max(0, Math.min(GRID - 1, game.cursor.c + dc));
      playSound('nav');
    }
  }

  function handleSelect() {
    game.hintTimer = 0;
    game.hintMove = null;

    if (game.boardState === 'SELECTED') {
      game.selected = null;
      game.boardState = 'IDLE';
      playSound('nav');
    } else {
      game.selected = { r: game.cursor.r, c: game.cursor.c };
      game.boardState = 'SELECTED';
      playSound('select');
    }
  }

  function handleEscape() {
    if (game.boardState === 'SELECTED') {
      game.selected = null;
      game.boardState = 'IDLE';
      playSound('nav');
    } else {
      togglePause();
    }
  }

  function togglePause() {
    game.paused = !game.paused;
    var overlay = document.getElementById('pause-overlay');
    overlay.classList.toggle('hidden', !game.paused);
    if (game.paused) {
      var btn = overlay.querySelector('.focusable');
      if (btn) btn.focus();
    }
  }

  function handlePauseInput(e) {
    var btns = Array.from(document.querySelectorAll('#pause-overlay .focusable'));
    var focused = document.activeElement;
    var idx = btns.indexOf(focused);

    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowLeft':
        if (idx > 0) btns[idx - 1].focus();
        else btns[btns.length - 1].focus();
        playSound('nav');
        break;
      case 'ArrowDown':
      case 'ArrowRight':
        if (idx < btns.length - 1) btns[idx + 1].focus();
        else btns[0].focus();
        playSound('nav');
        break;
      case 'Enter':
        if (focused && focused.dataset.action) handleAction(focused.dataset.action);
        break;
      case 'Escape':
        togglePause();
        break;
    }
  }

  // ==================== INIT ====================
  function init() {
    collectScreens();
    ctx = document.getElementById('game-canvas').getContext('2d');
    setupEvents();
    loadHighScores();
    updateTitleHighScore();
    loadMutePreference();
    navigateTo('title-screen');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
