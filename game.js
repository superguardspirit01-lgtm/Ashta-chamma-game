(() => {
  'use strict';

  // Single feature flag: keep Online multiplayer hidden in the public static production build
  const ONLINE_MULTIPLAYER_ENABLED = false;

  // Exact counter-clockwise spiral path from the uploaded 5x5 board image
  // Player 0 (Red / South) starts at (4, 2) and ends at center (2, 2)
  const BASE_PATH = [
    [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [1, 4], [0, 4], [0, 3],
    [0, 2], [0, 1], [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1],
    [3, 1], [2, 1], [1, 1], [1, 2], [1, 3], [2, 3], [3, 3], [3, 2],
    [2, 2]
  ];

  const FINAL_STEP = 24;
  const SAFE_COORDS = new Set(['4,2', '2,4', '0,2', '2,0', '2,2']);
  const START_COORDS = {
    '4,2': 0,
    '2,4': 1,
    '0,2': 2,
    '2,0': 3
  };

  const SEAT_META = [
    { id: 0, name: 'Red',    seat: 'South', color: '#dc3545', team: 0, teamName: 'Team Red & Green' },
    { id: 1, name: 'Blue',   seat: 'East',  color: '#2563eb', team: 1, teamName: 'Team Blue & Yellow' },
    { id: 2, name: 'Green',  seat: 'North', color: '#16a34a', team: 0, teamName: 'Team Red & Green' },
    { id: 3, name: 'Yellow', seat: 'West',  color: '#d9970a', team: 1, teamName: 'Team Blue & Yellow' }
  ];

  function rotateCCW([r, c]) {
    return [4 - c, r];
  }

  function buildPlayerPath(playerId) {
    let path = BASE_PATH.map(([r, c]) => [r, c]);
    for (let i = 0; i < playerId; i++) {
      path = path.map(rotateCCW);
    }
    return path;
  }

  const PLAYER_PATHS = [0, 1, 2, 3].map(buildPlayerPath);

  function coordKey([r, c]) {
    return `${r},${c}`;
  }

  function isSafeCoord(coord) {
    return SAFE_COORDS.has(coordKey(coord));
  }

  function isPieceCaptured(piece) {
    return piece && piece.capturedBy !== null && piece.capturedBy !== undefined;
  }

  function getPieceCoord(piece) {
    if (isPieceCaptured(piece) && PLAYER_PATHS[piece.capturedBy]) {
      return PLAYER_PATHS[piece.capturedBy][0];
    }
    return PLAYER_PATHS[piece.owner][piece.step];
  }

  function getMoveSteps(piece, diceValue) {
    if (piece.type === 'parent') {
      if (diceValue % 2 !== 0) return 0; // Parent cannot move on odd rolls
      return diceValue / 2;
    }
    return diceValue;
  }

  function mapWhiteCountToRoll(whiteCount) {
    const blackCount = 5 - whiteCount;
    if (whiteCount === 5 || whiteCount === 0) {
      return { whiteCount, blackCount, value: 8, label: 'ASHTA!', isSpecial: true };
    }
    if (whiteCount === 4) {
      return { whiteCount, blackCount, value: 4, label: 'CHAMMA!', isSpecial: true };
    }
    return {
      whiteCount,
      blackCount,
      value: whiteCount,
      label: whiteCount === 1 ? '1 Move' : `${whiteCount} Moves`,
      isSpecial: false
    };
  }

  // ---- Game State ----
  const state = {
    playScope: 'offline', // 'offline' | 'online'
    mode: 'ffa', // 'ffa' | 'team'
    matchSeq: 0, // generation token to cancel stale AI timers/animations
    players: [],
    turnOrder: [],
    turnIndex: 0,
    phase: 'setup', // 'setup' | 'await_roll' | 'rolling' | 'await_move' | 'animating' | 'gameover'
    currentRoll: null,
    rollQueue: [], // collected rolls e.g. [{ id, value, label, isSpecial }]
    selectedRollId: null,
    pendingBonusRolls: 0,
    validMoves: [],
    showPath: false,
    showMoves: true,
    autoMove: false,
    reducedMotion: false,
    hapticsEnabled: true,
    colorblindMode: false,
    botDifficulty: 'tactical',
    matchStats: { startedAt: 0, totalRolls: 0, specialRolls: 0, captures: 0 },
    nextRollUid: 1,
    hoveredPieceId: null,
    aiTimer: null
  };

  // Event-specific moving piece entities (4 unique entities per active event theme!)
  const EVENT_PIECE_TYPES = {
    xmas: [
      { id: 'xmas-gift',    label: '🎁 Gift',    icon: '🎁' },
      { id: 'xmas-bell',    label: '🔔 Bell',    icon: '🔔' },
      { id: 'xmas-tree',    label: '🎄 Tree',    icon: '🎄' },
      { id: 'xmas-snowman', label: '⛄ Snowman', icon: '⛄' }
    ],
    diwali: [
      { id: 'diwali-diya',     label: '🪔 Diya',     icon: '🪔' },
      { id: 'diwali-sparkler', label: '✨ Sparkler', icon: '✨' },
      { id: 'diwali-lantern',  label: '🏮 Lantern',  icon: '🏮' },
      { id: 'diwali-lotus',    label: '🪷 Lotus',    icon: '🪷' }
    ],
    halloween: [
      { id: 'hw-pumpkin', label: '🎃 Pumpkin', icon: '🎃' },
      { id: 'hw-ghost',   label: '👻 Ghost',   icon: '👻' },
      { id: 'hw-bat',     label: '🦇 Bat',     icon: '🦇' },
      { id: 'hw-skull',   label: '💀 Skull',   icon: '💀' }
    ],
    galaxy: [
      { id: 'gx-planet', label: '🪐 Planet', icon: '🪐' },
      { id: 'gx-rocket', label: '🚀 Rocket', icon: '🚀' },
      { id: 'gx-star',   label: '⭐ Star',   icon: '⭐' },
      { id: 'gx-ufo',    label: '🛸 UFO',    icon: '🛸' }
    ],
    royal: [
      { id: 'ry-crown',   label: '👑 Crown',   icon: '👑' },
      { id: 'ry-diamond', label: '💎 Diamond', icon: '💎' },
      { id: 'ry-trophy',  label: '🏆 Trophy',  icon: '🏆' },
      { id: 'ry-shield',  label: '🛡️ Shield',  icon: '🛡️' }
    ],
    classic: [
      { id: 'classic-coin',    label: '● Classic',  icon: '' },
      { id: 'classic-star',    label: '★ Star',     icon: '★' },
      { id: 'classic-diamond', label: '◆ Gem',      icon: '◆' },
      { id: 'classic-crown',   label: '♛ King',     icon: '♛' }
    ]
  };

  function getPieceTypesForCurrentEvent() {
    const theme = typeof getActiveEventTheme === 'function' ? getActiveEventTheme() : 'classic';
    return EVENT_PIECE_TYPES[theme] || EVENT_PIECE_TYPES.classic;
  }

  function findPieceEntity(id) {
    for (const list of Object.values(EVENT_PIECE_TYPES)) {
      const hit = list.find(item => item.id === id);
      if (hit) return hit;
    }
    return { id: 'classic-coin', label: '● Classic', icon: '' };
  }

  const lastSidesByPlayer = {};

  // Setup config defaults
  const setupConfig = {
    playScope: 'offline', // 'offline' | 'online'
    mode: 'ffa',          // 'ffa' | 'team'
    playerCount: 4,       // 2 | 3 | 4 (Individual only)
    seats: ['human', 'ai', 'ai', 'ai'],
    names: ['Red', 'Blue', 'Green', 'Yellow'],
    pieceTypes: ['gift', 'diya', 'crown', 'plasma']
  };

  function getActiveSeatsForCount(count) {
    if (count === 2) return [0, 2]; // Opposite seats: Red (South) & Green (North)
    if (count === 3) return [0, 1, 2]; // Red, Blue, Green
    return [0, 1, 2, 3]; // All 4 seats
  }

  // ---- Account & Lobby State (persisted locally via localStorage) ----
  const STORAGE_KEY = 'ashta_chamma_user_v1';
  const DEFAULT_FRIENDS = [
    { name: 'Arjun', status: 'online', wins: 12 },
    { name: 'Priya', status: 'online', wins: 9 },
    { name: 'Karthik', status: 'offline', wins: 6 }
  ];
  let currentUser = null;

  function loadUser() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function saveUser() {
    if (!currentUser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentUser));
    } catch (_) {
      // Storage full or restricted — keep running cleanly in memory
    }
  }

  // ---- Screen / Modal References ----
  const authScreen = document.getElementById('auth-screen');
  const lobbyScreen = document.getElementById('lobby-screen');
  const gameScreen = document.getElementById('game-screen');
  const profileModal = document.getElementById('profile-modal');
  const settingsModal = document.getElementById('settings-modal');
  const mailModal = document.getElementById('mail-modal');
  const AVATARS = ['👑', '🦁', '🐯', '🦅', '🎮', '🔥', '🌟', '💎'];
  const DEFAULT_OWNED_SKINS = ['board-classic', 'coins-classic', 'tokens-classic', 'drop-hand'];
  const DEFAULT_EQUIPPED = { board: 'board-classic', coins: 'coins-classic', tokens: 'tokens-classic', drop: 'drop-hand' };
  const EVENT_PACKS = {
    xmas:      { name: 'Christmas Pack',   board: 'board-xmas',      coins: 'coins-xmas',      tokens: 'tokens-xmas',      drop: 'drop-santa' },
    diwali:    { name: 'Diwali Pack',      board: 'board-diwali',    coins: 'coins-diwali',    tokens: 'tokens-diwali',    drop: 'drop-hand' },
    halloween: { name: 'Halloween Pack',   board: 'board-halloween', coins: 'coins-halloween', tokens: 'tokens-halloween', drop: 'drop-hand' },
    galaxy:    { name: 'Galaxy Neon Pack', board: 'board-galaxy',    coins: 'coins-galaxy',    tokens: 'tokens-galaxy',    drop: 'drop-hand' },
    royal:     { name: 'Royal Palace Pack',board: 'board-royal',     coins: 'coins-royal',     tokens: 'tokens-classic',   drop: 'drop-hand' }
  };

  const CHRISTMAS_BUNDLE = {
    id: 'bundle-xmas',
    event: 'xmas',
    icon: '🎅',
    name: 'Christmas Bundle',
    itemIds: ['board-xmas', 'coins-xmas', 'tokens-xmas', 'drop-santa'],
    bundlePrice: 2000
  };
  const EVENT_BUNDLES = [
    CHRISTMAS_BUNDLE,
    {
      id: 'bundle-diwali',
      event: 'diwali',
      icon: '🪔',
      name: 'Diwali Bundle',
      itemIds: ['board-diwali', 'coins-diwali', 'tokens-diwali'],
      bundlePrice: 1500
    },
    {
      id: 'bundle-halloween',
      event: 'halloween',
      icon: '🎃',
      name: 'Halloween Bundle',
      itemIds: ['board-halloween', 'coins-halloween', 'tokens-halloween'],
      bundlePrice: 1500
    },
    {
      id: 'bundle-galaxy',
      event: 'galaxy',
      icon: '🌌',
      name: 'Galaxy Neon Bundle',
      itemIds: ['board-galaxy', 'coins-galaxy', 'tokens-galaxy'],
      bundlePrice: 1850
    },
    {
      id: 'bundle-royal',
      event: 'royal',
      icon: '👑',
      name: 'Royal Palace Bundle',
      itemIds: ['board-royal', 'coins-royal'],
      bundlePrice: 1200
    }
  ];
  let storeEventFilter = 'all';
  let storeOwnedFilter = 'all';
  let storeSortMode = 'default';
  let storeSearchQuery = '';
  let storeToastTimer = null;

  function showStoreToast(msg, isError = false) {
    const el = document.getElementById('store-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('error', isError);
    el.hidden = false;
    if (storeToastTimer) clearTimeout(storeToastTimer);
    storeToastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function getBundlePricing(bundle, user) {
    const items = bundle.itemIds.map(id => SKIN_CATALOG.find(s => s.id === id)).filter(Boolean);
    const fullRetailTotal = items.reduce((sum, s) => sum + s.cost, 0);
    const ownedItems = items.filter(s => user && user.ownedSkins.includes(s.id));
    const missingItems = items.filter(s => !user || !user.ownedSkins.includes(s.id));
    const missingRetailTotal = missingItems.reduce((sum, s) => sum + s.cost, 0);
    const finalPrice = missingItems.length === 0 || fullRetailTotal === 0
      ? 0
      : Math.round((bundle.bundlePrice * missingRetailTotal) / fullRetailTotal);
    const savings = Math.max(0, missingRetailTotal - finalPrice);
    const allEquipped = items.length > 0 && items.every(s => user && user.equipped && user.equipped[s.category] === s.id);
    return { items, ownedItems, missingItems, fullRetailTotal, missingRetailTotal, finalPrice, savings, allEquipped };
  }

  function getChristmasBundlePricing(user) {
    return getBundlePricing(CHRISTMAS_BUNDLE, user);
  }

  function equipBundleItems(bundle) {
    if (!currentUser || !bundle) return;
    ensureUserDefaults(currentUser);
    bundle.itemIds.forEach(id => {
      const skin = SKIN_CATALOG.find(s => s.id === id);
      if (skin && currentUser.ownedSkins.includes(skin.id)) {
        currentUser.equipped[skin.category] = skin.id;
      }
    });
  }

  function getSkinEventKey(skinId) {
    if (!skinId) return null;
    for (const key of Object.keys(EVENT_PACKS)) {
      if (skinId.endsWith(`-${key}`) || (key === 'xmas' && skinId === 'drop-santa')) return key;
    }
    return null;
  }
  const SKIN_CATALOG = [
    // Boards
    { id: 'board-xmas',      category: 'board',  icon: '🎄', name: 'Christmas Board',   desc: 'Candy-cane & snowy pine',  cost: 800,  currency: 'coins', badge: 'XMAS' },
    { id: 'board-diwali',    category: 'board',  icon: '🪔', name: 'Diwali Rangoli',    desc: 'Marigold & royal purple',  cost: 900,  currency: 'coins', badge: 'DIWALI' },
    { id: 'board-halloween', category: 'board',  icon: '🎃', name: 'Halloween Haunted', desc: 'Twilight & pumpkin glow',  cost: 900,  currency: 'coins', badge: 'SPOOKY' },
    { id: 'board-galaxy',    category: 'board',  icon: '🌌', name: 'Galaxy Neon',       desc: 'Cosmic nebula & cyan grid',cost: 1200, currency: 'coins', badge: 'SPACE' },
    { id: 'board-royal',     category: 'board',  icon: '👑', name: 'Royal Palace',      desc: 'Emerald marble & gold',    cost: 1000, currency: 'coins', badge: 'ROYAL' },
    { id: 'board-classic',   category: 'board',  icon: '🪵', name: 'Classic Wood',      desc: 'Traditional wooden board', cost: 0,    currency: 'coins' },
    // Coins
    { id: 'coins-xmas',      category: 'coins',  icon: '❄️', name: 'Christmas Coins',   desc: 'Frosted glow & snowflakes',cost: 600,  currency: 'coins', badge: 'XMAS' },
    { id: 'coins-diwali',    category: 'coins',  icon: '✨', name: 'Diwali Diya Coins', desc: 'Radiant golden rims',      cost: 650,  currency: 'coins', badge: 'DIWALI' },
    { id: 'coins-halloween', category: 'coins',  icon: '🕸️', name: 'Pumpkin Coins',     desc: 'Glowing amber rims',       cost: 650,  currency: 'coins', badge: 'SPOOKY' },
    { id: 'coins-galaxy',    category: 'coins',  icon: '🛸', name: 'Plasma Coins',      desc: 'Neon cyan energy rings',   cost: 800,  currency: 'coins', badge: 'SPACE' },
    { id: 'coins-royal',     category: 'coins',  icon: '💎', name: 'Royal Crown Coins', desc: 'Antique gold sheen',       cost: 700,  currency: 'coins', badge: 'ROYAL' },
    { id: 'coins-classic',   category: 'coins',  icon: '🟡', name: 'Royal Gloss',       desc: 'Classic shiny coins',      cost: 0,    currency: 'coins' },
    // Tokens
    { id: 'tokens-xmas',     category: 'tokens', icon: '🎁', name: 'Christmas Tokens',  desc: 'Snowflake & holly stars',  cost: 500,  currency: 'coins', badge: 'XMAS' },
    { id: 'tokens-diwali',   category: 'tokens', icon: '🎇', name: 'Diwali Spark',      desc: 'Gold & purple tokens',     cost: 550,  currency: 'coins', badge: 'DIWALI' },
    { id: 'tokens-halloween',category: 'tokens', icon: '🦇', name: 'Spooky Tokens',     desc: 'Pumpkin & midnight',       cost: 550,  currency: 'coins', badge: 'SPOOKY' },
    { id: 'tokens-galaxy',   category: 'tokens', icon: '☄️', name: 'Star Core Tokens',  desc: 'Ice-blue & violet nebula', cost: 650,  currency: 'coins', badge: 'SPACE' },
    { id: 'tokens-classic',  category: 'tokens', icon: '⚪', name: 'Ivory & Ebony',     desc: 'Classic black/white',      cost: 0,    currency: 'coins' },
    // Drop Animations
    { id: 'drop-santa',      category: 'drop',   icon: '🎅', name: 'Santa Sleigh Drop', desc: 'Santa drops your 5 tokens',cost: 1000, currency: 'coins', badge: 'EVENT' },
    { id: 'drop-hand',       category: 'drop',   icon: '✋', name: 'Hand Throw',        desc: 'Realistic hand toss',      cost: 0,    currency: 'coins' }
  ];
  let activeSkinFilter = 'board';
  let selectedProfileAvatar = '👑';
  let pendingProfilePhoto = null;
  let snowEnabled = true;
  const onlineRoomBox = document.getElementById('online-room-box');
  const onlineRoomCodeEl = document.getElementById('online-room-code');
  const setupTitleEl = document.getElementById('setup-title');
  const setupSubtitleEl = document.getElementById('setup-subtitle');
  const matchSubtitleEl = document.getElementById('match-subtitle');

  // ---- DOM References ----
  const boardEl = document.getElementById('board');
  const piecesLayerEl = document.getElementById('pieces-layer');
  const baseArrowsOverlayEl = document.getElementById('base-arrows-overlay');
  const pathOverlayEl = document.getElementById('path-overlay');
  const rollQueueWrapEl = document.getElementById('roll-queue-wrap');
  const rollQueueEl = document.getElementById('roll-queue');
  const rollQueueHintEl = document.getElementById('roll-queue-hint');
  const turnDotEl = document.getElementById('turn-dot');
  const turnTextEl = document.getElementById('turn-text');
  const toastEl = document.getElementById('toast');
  const rollPodsLayerEl = document.getElementById('roll-pods-layer');
  const throwLayerEl = document.getElementById('throw-layer');
  const tokensEls = Array.from(document.querySelectorAll('#tokens-tray .token'));
  const whiteCountEl = document.getElementById('white-count');
  const blackCountEl = document.getElementById('black-count');
  const rollValueEl = document.getElementById('roll-value');
  const rollLabelEl = document.getElementById('roll-label');
  const rollBadgeEl = document.getElementById('roll-badge');
  const moveHintEl = document.getElementById('move-hint');
  const gameLogEl = document.getElementById('game-log');
  const teamSummaryEl = document.getElementById('team-summary');

  const setupModal = document.getElementById('setup-modal');
  const rulesModal = document.getElementById('rules-modal');
  const winModal = document.getElementById('win-modal');
  const seatsConfigEl = document.getElementById('seats-config');
  const modeNoteEl = document.getElementById('mode-note');

  // ---- Build Static 5x5 Board Grid ----
  const cellEls = {}; // key -> element
  function buildBoardCells() {
    // Remove only old .cell elements, keep svg & pieces layer
    boardEl.querySelectorAll('.cell').forEach(el => el.remove());

    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.coord = key;
        if ((r + c) % 2 === 1) cell.classList.add('alt');

        if (SAFE_COORDS.has(key)) {
          cell.classList.add('safe');
        }
        if (key === '2,2') {
          cell.classList.add('goal');
          const tag = document.createElement('span');
          tag.className = 'cell-tag';
          tag.textContent = 'HOME';
          cell.appendChild(tag);
        } else if (START_COORDS[key] !== undefined) {
          const pId = START_COORDS[key];
          cell.classList.add(`start-${pId}`);
          const tag = document.createElement('span');
          tag.className = 'cell-tag';
          tag.textContent = SEAT_META[pId].seat;
          cell.appendChild(tag);
        }

        boardEl.insertBefore(cell, pathOverlayEl);
        cellEls[key] = cell;
      }
    }
  }

  // ---- Utility Helpers ----
  function clearAiTimer() {
    if (state.aiTimer) {
      clearTimeout(state.aiTimer);
      state.aiTimer = null;
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addLog(msg, color = '#e5b34f') {
    const li = document.createElement('li');
    li.style.setProperty('--log-color', color);
    // Safe plain-text rendering to eliminate HTML/script injection risk
    const plain = String(msg ?? '').replace(/<[^>]*>/g, '');
    li.textContent = plain;
    gameLogEl.prepend(li);
    while (gameLogEl.children.length > 35) {
      gameLogEl.lastElementChild.remove();
    }
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function getActivePlayer() {
    if (!state.turnOrder.length) return null;
    return state.players[state.turnOrder[state.turnIndex]];
  }

  function getTeammate(playerId) {
    if (state.mode !== 'team') return null;
    const mateId = (playerId + 2) % 4;
    return state.players[mateId] || null;
  }

  // Returns the player whose pieces the active player is controlling this turn
  // In Team Up mode, if the active player has finished all 4 pieces, they control their teammate's pieces!
  function getControlledPlayer(activePlayer) {
    if (!activePlayer) return null;
    if (activePlayer.allFinished() && state.mode === 'team') {
      const mate = getTeammate(activePlayer.id);
      if (mate && !mate.allFinished()) return mate;
    }
    return activePlayer;
  }

  function areAllies(playerAId, playerBId) {
    if (playerAId === playerBId) return true;
    if (state.mode === 'team') {
      return SEAT_META[playerAId].team === SEAT_META[playerBId].team;
    }
    return false;
  }

  function getAllPieces() {
    const list = [];
    state.players.forEach(p => {
      if (p) list.push(...p.pieces);
    });
    return list;
  }

  function getCapturableEnemies(piece, targetCoord) {
    if (isSafeCoord(targetCoord)) return [];
    const targetKey = coordKey(targetCoord);
    return getAllPieces().filter(other => {
      if (other.finished || isPieceCaptured(other)) return false;
      if (areAllies(piece.owner, other.owner)) return false;
      if (other.type !== piece.type) return false; // Parent kills Parent, Child kills Child only!
      return coordKey(getPieceCoord(other)) === targetKey;
    });
  }

  function getOccupants(coord) {
    const key = coordKey(coord);
    return getAllPieces().filter(other => !other.finished && !isPieceCaptured(other) && coordKey(getPieceCoord(other)) === key);
  }

  function isBlockedNonSafeSquare(piece, targetCoord) {
    if (isSafeCoord(targetCoord)) return false;
    const occupants = getOccupants(targetCoord);
    if (occupants.length === 0) return false;
    // Rule: No two pieces in the same non-X box.
    // Allowed ONLY if every occupant is a capturable enemy of matching type (which will be sent back to start).
    return occupants.some(other => areAllies(piece.owner, other.owner) || other.type !== piece.type);
  }

  function findEvenComboPartner(rollQueue, excludeRollId) {
    if (!Array.isArray(rollQueue)) return null;
    const candidates = rollQueue.filter(r => r.id !== excludeRollId && r.value % 2 === 0);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.value - b.value);
    return candidates[0];
  }

  function computeValidMoves(controlledPlayer, diceValue, rollQueue = state.rollQueue, currentRollId = state.selectedRollId) {
    if (!controlledPlayer || !controlledPlayer.hasOpened) return [];
    const moves = [];
    for (const piece of controlledPlayer.pieces) {
      if (piece.finished) continue;

      // Captured piece held at killer's start box:
      // - Child can be drawn back ONLY with Chamma (4).
      // - Parent can be claimed back ONLY with Ashta (8) + an even roll combo.
      if (isPieceCaptured(piece)) {
        if (piece.type === 'child' && diceValue === 4) {
          moves.push({
            piece,
            isRescue: true,
            requiresEvenCombo: false,
            steps: 0,
            targetStep: 0,
            targetCoord: PLAYER_PATHS[piece.owner][0],
            captures: [],
            reachesGoal: false
          });
        } else if (piece.type === 'parent' && diceValue === 8) {
          const evenPartner = findEvenComboPartner(rollQueue, currentRollId);
          if (evenPartner) {
            moves.push({
              piece,
              isRescue: true,
              requiresEvenCombo: true,
              comboRollId: evenPartner.id,
              comboRollValue: evenPartner.value,
              steps: 0,
              targetStep: 0,
              targetCoord: PLAYER_PATHS[piece.owner][0],
              captures: [],
              reachesGoal: false
            });
          }
        }
        continue;
      }

      const steps = getMoveSteps(piece, diceValue);
      if (steps <= 0) continue;
      const targetStep = piece.step + steps;
      if (targetStep > FINAL_STEP) continue; // Exact entry into center required
      const targetCoord = PLAYER_PATHS[piece.owner][targetStep];
      // Rule: No two pieces in the same box except X boxes
      if (isBlockedNonSafeSquare(piece, targetCoord)) continue;
      const captures = getCapturableEnemies(piece, targetCoord);
      moves.push({
        piece,
        steps,
        targetStep,
        targetCoord,
        captures,
        reachesGoal: targetStep === FINAL_STEP
      });
    }
    return moves;
  }

  function checkWinner() {
    if (state.mode === 'team') {
      for (const teamId of [0, 1]) {
        const members = state.players.filter(p => p && p.team === teamId);
        if (members.length === 2 && members.every(m => m.allFinished())) {
          return {
            type: 'team',
            teamId,
            title: `${teamId === 0 ? 'Red & Green' : 'Blue & Yellow'} Win!`,
            subtitle: 'Team Up victory — all 8 pieces reached the center X box!'
          };
        }
      }
      return null;
    }

    for (const p of state.players) {
      if (p && p.allFinished()) {
        return {
          type: 'player',
          player: p,
          title: `${p.name} Wins!`,
          subtitle: `${p.name} (${p.seat}) brought all 4 pieces (3 Child + 1 Parent) home!`
        };
      }
    }
    return null;
  }

  // Enforce unique piece shapes in Individual, and shared-per-team (unique across teams) in Team Up
  // ALWAYS restricted to the currently equipped event theme's own entities!
  function normalizePieceTypes() {
    const eventPieces = getPieceTypesForCurrentEvent();
    const validIds = new Set(eventPieces.map(p => p.id));

    if (setupConfig.mode === 'team') {
      let teamAPiece = validIds.has(setupConfig.pieceTypes[0]) ? setupConfig.pieceTypes[0] : eventPieces[0].id;
      let teamBPiece = validIds.has(setupConfig.pieceTypes[1]) ? setupConfig.pieceTypes[1] : eventPieces[1].id;
      if (teamBPiece === teamAPiece) {
        const alt = eventPieces.find(p => p.id !== teamAPiece);
        teamBPiece = alt ? alt.id : eventPieces[0].id;
      }
      setupConfig.pieceTypes[0] = teamAPiece;
      setupConfig.pieceTypes[2] = teamAPiece;
      setupConfig.pieceTypes[1] = teamBPiece;
      setupConfig.pieceTypes[3] = teamBPiece;
    } else {
      const used = new Set();
      for (let i = 0; i < 4; i++) {
        if (setupConfig.seats[i] === 'off') continue;
        let cur = validIds.has(setupConfig.pieceTypes[i]) ? setupConfig.pieceTypes[i] : eventPieces[i % eventPieces.length].id;
        if (used.has(cur)) {
          const alt = eventPieces.find(p => !used.has(p.id));
          if (alt) cur = alt.id;
        }
        setupConfig.pieceTypes[i] = cur;
        used.add(cur);
      }
    }
  }

  // ---- Setup Modal Logic ----
  function renderSetupSeats() {
    const isOnline = setupConfig.playScope === 'online';
    const isTeam = setupConfig.mode === 'team';
    const countSection = document.getElementById('player-count-section');
    const seatsSection = document.getElementById('seats-section');
    const seatsLabel = document.getElementById('seats-section-label');

    // Sync active seat states based on 2P/3P/4P in Individual mode or all 4 in Team Up
    const activeIds = isTeam ? [0, 1, 2, 3] : getActiveSeatsForCount(setupConfig.playerCount);
    for (let i = 0; i < 4; i++) {
      if (!activeIds.includes(i)) {
        setupConfig.seats[i] = 'off';
      } else if (setupConfig.seats[i] === 'off') {
        setupConfig.seats[i] = (i === 0 || isOnline) ? 'human' : 'ai';
      }
      if (isOnline && activeIds.includes(i)) {
        setupConfig.seats[i] = 'human'; // NO bots in Online mode!
      }
    }

    // Update 2P / 3P / 4P row visibility & active button
    if (countSection) countSection.hidden = isTeam;
    document.querySelectorAll('#player-count-selector .pc-btn').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.count) === setupConfig.playerCount);
    });

    normalizePieceTypes();
    seatsConfigEl.innerHTML = '';

    // 1. ONLINE + INDIVIDUAL: Show ONLY the 2P/3P/4P row (usernames come from accounts, no seat menu!)
    if (isOnline && !isTeam) {
      if (seatsSection) seatsSection.hidden = true;
      modeNoteEl.textContent = `Online ${setupConfig.playerCount}P Match — Human players only (usernames shown automatically).`;
      return;
    }

    if (seatsSection) seatsSection.hidden = false;

    // 2. TEAM UP (2 vs 2): Show visual TEAM A vs TEAM B pairing layout (matching reference image!)
    if (isTeam) {
      if (seatsLabel) seatsLabel.textContent = 'Teams (Opposite seats pair together)';
      const vsWrap = document.createElement('div');
      vsWrap.className = 'team-vs-board';

      function buildTeamBand(teamId, badgeClass, title, seatIds) {
        const band = document.createElement('div');
        band.className = 'team-band';

        const badgeCol = document.createElement('div');
        badgeCol.className = 'team-badge-col';
        const circle = document.createElement('div');
        circle.className = `team-circle-badge ${badgeClass}`;
        circle.innerHTML = `<span>TEAM<strong>${title}</strong></span>`;

        // Shared team piece selector
        const pieceSel = document.createElement('select');
        pieceSel.className = 'seat-piece-select';
        pieceSel.title = `Team ${title} piece style`;
        const otherTeamPiece = setupConfig.pieceTypes[teamId === 0 ? 1 : 0];
        getPieceTypesForCurrentEvent().forEach(pt => {
          const opt = document.createElement('option');
          opt.value = pt.id;
          const isTaken = pt.id === otherTeamPiece;
          opt.textContent = isTaken ? `${pt.label} (taken)` : pt.label;
          opt.disabled = isTaken;
          if (setupConfig.pieceTypes[seatIds[0]] === pt.id) opt.selected = true;
          pieceSel.appendChild(opt);
        });
        pieceSel.addEventListener('change', () => {
          seatIds.forEach(id => { setupConfig.pieceTypes[id] = pieceSel.value; });
          renderSetupSeats();
        });
        badgeCol.append(circle, pieceSel);

        const membersCol = document.createElement('div');
        membersCol.className = 'team-members-col';
        seatIds.forEach(seatId => {
          const meta = SEAT_META[seatId];
          const pill = document.createElement('div');
          pill.className = 'team-member-pill';

          const dot = document.createElement('span');
          dot.className = 'tm-dot';
          dot.style.background = meta.color;

          if (isOnline) {
            const ro = document.createElement('span');
            ro.className = 'tm-name-ro';
            ro.textContent = seatId === 0 && currentUser ? currentUser.name : `${meta.name} (Online Player)`;
            const tag = document.createElement('span');
            tag.style.fontSize = '10.5px';
            tag.style.fontWeight = '700';
            tag.style.color = '#475569';
            tag.textContent = meta.seat;
            pill.append(dot, ro, tag);
          } else {
            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.maxLength = 16;
            nameInput.value = setupConfig.names[seatId] || meta.name;
            nameInput.placeholder = `${meta.name} (${meta.seat})`;
            nameInput.addEventListener('input', () => {
              setupConfig.names[seatId] = nameInput.value.trim() || meta.name;
            });

            const roleSel = document.createElement('select');
            roleSel.className = 'seat-select';
            [['human', 'Human'], ['ai', 'Bot']].forEach(([val, lbl]) => {
              const opt = document.createElement('option');
              opt.value = val;
              opt.textContent = lbl;
              if (setupConfig.seats[seatId] === val) opt.selected = true;
              roleSel.appendChild(opt);
            });
            roleSel.addEventListener('change', () => {
              setupConfig.seats[seatId] = roleSel.value;
            });

            pill.append(dot, nameInput, roleSel);
          }
          membersCol.appendChild(pill);
        });

        band.append(badgeCol, membersCol);
        return band;
      }

      const divider = document.createElement('div');
      divider.className = 'team-vs-divider';
      divider.innerHTML = '<span class="vs-orb">VS</span>';

      vsWrap.append(
        buildTeamBand(0, 'team-a', 'A', [0, 2]),
        divider,
        buildTeamBand(1, 'team-b', 'B', [1, 3])
      );
      seatsConfigEl.appendChild(vsWrap);

      modeNoteEl.textContent = isOnline
        ? 'Online Team Up (2 vs 2): Human players only. Teammates share the same piece style in their own color!'
        : 'Team Up (2 vs 2): Edit player names below. Red + Green (Team A) vs Blue + Yellow (Team B)!';
      return;
    }

    // 3. OFFLINE + INDIVIDUAL: Show editable seat menu ONLY for the selected 2P / 3P / 4P players
    if (seatsLabel) seatsLabel.textContent = `Players (${setupConfig.playerCount}P) — Customize Name, Piece & Role`;
    activeIds.forEach(idx => {
      const meta = SEAT_META[idx];
      const row = document.createElement('div');
      row.className = 'seat-row';

      const dot = document.createElement('span');
      dot.className = 'seat-dot';
      dot.style.background = meta.color;

      const info = document.createElement('div');
      info.className = 'seat-info';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'seat-name-input';
      nameInput.maxLength = 16;
      nameInput.value = setupConfig.names[idx] || meta.name;
      nameInput.placeholder = `${meta.name} (${meta.seat})`;
      nameInput.addEventListener('input', () => {
        setupConfig.names[idx] = nameInput.value.trim() || meta.name;
      });
      const sub = document.createElement('span');
      sub.textContent = `${meta.seat} • 3 Child + 1 Parent`;
      info.append(nameInput, sub);

      const controls = document.createElement('div');
      controls.className = 'seat-controls';

      const pieceSelect = document.createElement('select');
      pieceSelect.className = 'seat-piece-select';
      pieceSelect.title = 'Choose unique moving piece type';
      const takenByOthers = new Set();
      activeIds.forEach(j => {
        if (j !== idx) takenByOthers.add(setupConfig.pieceTypes[j]);
      });

      getPieceTypesForCurrentEvent().forEach(pt => {
        const opt = document.createElement('option');
        opt.value = pt.id;
        const isTaken = takenByOthers.has(pt.id);
        opt.textContent = isTaken ? `${pt.label} (taken)` : pt.label;
        opt.disabled = isTaken;
        if (setupConfig.pieceTypes[idx] === pt.id) opt.selected = true;
        pieceSelect.appendChild(opt);
      });

      pieceSelect.addEventListener('change', () => {
        setupConfig.pieceTypes[idx] = pieceSelect.value;
        renderSetupSeats();
      });

      const select = document.createElement('select');
      select.className = 'seat-select';
      [['human', 'Human'], ['ai', 'Bot (AI)']].forEach(([val, label]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (setupConfig.seats[idx] === val) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener('change', () => {
        setupConfig.seats[idx] = select.value;
      });

      controls.append(pieceSelect, select);
      row.append(dot, info, controls);
      seatsConfigEl.appendChild(row);
    });

    modeNoteEl.textContent = `Offline ${setupConfig.playerCount}P Match: Give each player a name and a unique piece style!`;
  }

  // 2P / 3P / 4P row button wiring
  document.querySelectorAll('#player-count-selector .pc-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setupConfig.playerCount = Number(btn.dataset.count);
      renderSetupSeats();
    });
  });

  document.querySelectorAll('#mode-selector .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mode-selector .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.mode = btn.dataset.mode;
      renderSetupSeats();
    });
  });

  document.getElementById('btn-start-match').addEventListener('click', () => {
    const activeCount = setupConfig.seats.filter(s => s !== 'off').length;
    if (setupConfig.mode === 'team' && activeCount !== 4) {
      setupConfig.seats = setupConfig.seats.map(s => (s === 'off' ? 'ai' : s));
    } else if (activeCount < 2) {
      alert('Please enable at least 2 players to start the game.');
      return;
    }
    // Enforce minimum 1 human player so matches aren't all bots!
    const humanCount = setupConfig.seats.filter(s => s === 'human').length;
    if (humanCount < 1) {
      alert('At least 1 human player is required to start the game.');
      return;
    }
    setupModal.hidden = true;
    showScreen('game');
    matchSubtitleEl.textContent = `${setupConfig.playScope === 'online' ? 'Online' : 'Offline'} • ${setupConfig.mode === 'team' ? 'Team Up (2v2)' : 'Individual'}`;
    startNewMatch();
  });

  // ---- Start Match ----
  function startNewMatch() {
    clearAiTimer();
    state.matchSeq += 1;
    state.playScope = setupConfig.playScope || 'offline';
    state.mode = setupConfig.mode;
    syncLobbyButtonForScope();
    state.players = [null, null, null, null];
    state.turnOrder = [];
    state.turnIndex = 0;
    state.currentRoll = null;
    state.rollQueue = [];
    state.selectedRollId = null;
    state.pendingBonusRolls = 0;
    state.validMoves = [];
    state.hoveredPieceId = null;
    state.botDifficulty = setupConfig.botDifficulty || 'tactical';
    state.matchStats = { startedAt: Date.now(), totalRolls: 0, specialRolls: 0, captures: 0 };
    Object.keys(lastSidesByPlayer).forEach(k => delete lastSidesByPlayer[k]);
    gameLogEl.innerHTML = '';

    SEAT_META.forEach((meta, idx) => {
      const seatType = setupConfig.seats[idx];
      if (seatType === 'off') return;

      const customName = setupConfig.playScope === 'online'
        ? (idx === 0 && currentUser ? currentUser.name : meta.name)
        : (setupConfig.names[idx] || meta.name);

      const player = {
        ...meta,
        name: customName,
        isAI: setupConfig.playScope === 'online' ? false : seatType === 'ai',
        pieceType: setupConfig.pieceTypes[idx] || 'classic',
        hasOpened: false,
        pieces: [
          { id: `p${idx}-parent`, owner: idx, type: 'parent', label: '★', step: 0, finished: false, capturedBy: null },
          { id: `p${idx}-c1`,     owner: idx, type: 'child',  label: '1', step: 0, finished: false, capturedBy: null },
          { id: `p${idx}-c2`,     owner: idx, type: 'child',  label: '2', step: 0, finished: false, capturedBy: null },
          { id: `p${idx}-c3`,     owner: idx, type: 'child',  label: '3', step: 0, finished: false, capturedBy: null }
        ],
        finishedCount() {
          return this.pieces.filter(pc => pc.finished).length;
        },
        allFinished() {
          return this.finishedCount() === 4;
        }
      };

      state.players[idx] = player;
      state.turnOrder.push(idx);
    });

    // Reset roller display
    whiteCountEl.textContent = '-';
    blackCountEl.textContent = '-';
    rollValueEl.textContent = '—';
    rollLabelEl.textContent = 'Press Roll';
    rollBadgeEl.textContent = 'Ready';
    rollBadgeEl.classList.remove('special');
    tokensEls.forEach(t => {
      t.classList.remove('rolling', 'is-black');
    });

    state.phase = 'await_roll';
    addLog(
      state.mode === 'team'
        ? 'Team Up match started! <strong>Red &amp; Green</strong> vs <strong>Blue &amp; Yellow</strong>.'
        : 'Match started! Roll <strong>Chamma (4)</strong> or <strong>Ashta (8)</strong> to open.',
      '#e5b34f'
    );

    renderAll();
    beginTurn();
  }

  // ---- Turn Management ----
  function beginTurn() {
    clearAiTimer();
    const active = getActivePlayer();
    if (!active) return;

    const winner = checkWinner();
    if (winner) {
      finishMatch(winner);
      return;
    }

    const controlled = getControlledPlayer(active);
    state.phase = 'await_roll';
    state.currentRoll = null;
    state.rollQueue = [];
    state.selectedRollId = null;
    state.pendingBonusRolls = 0;
    state.validMoves = [];
    state.hoveredPieceId = null;

    const controllingMate = controlled && controlled.id !== active.id;
    const openerNote = !controlled.hasOpened
      ? ' — needs Chamma (4) or Ashta (8) to open'
      : '';

    if (controllingMate) {
      showToast(`${active.name} rolls for teammate ${controlled.name}${openerNote}`);
    } else {
      showToast(`${active.name}'s turn to roll${openerNote}`);
    }

    rollBadgeEl.textContent = active.isAI ? 'Bot Turn' : 'Your Turn';
    rollBadgeEl.classList.remove('special');
    renderAll();

    if (active.isAI) {
      const mySeq = state.matchSeq;
      state.aiTimer = setTimeout(() => {
        if (state.matchSeq === mySeq && state.phase === 'await_roll') handleRoll();
      }, 1350);
    }
  }

  function advanceTurn(keepTurn = false) {
    const winner = checkWinner();
    if (winner) {
      finishMatch(winner);
      return;
    }

    if (!keepTurn) {
      state.turnIndex = (state.turnIndex + 1) % state.turnOrder.length;
    }
    beginTurn();
  }

  function haptic(pattern = 18) {
    if (!state.hapticsEnabled || typeof navigator === 'undefined' || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (_) {}
  }

  const DAILY_MISSION_TEMPLATES = [
    { id: 'win_1',     title: 'Win 1 Match',        goal: 1, reward: 120, field: 'wins' },
    { id: 'capture_2', title: 'Capture 2 Pieces',   goal: 2, reward: 100, field: 'captures' },
    { id: 'roll_48',   title: 'Roll Chamma/Ashta',  goal: 2, reward: 90,  field: 'specials' }
  ];

  const ACHIEVEMENTS = [
    { id: 'first_match', label: 'First Match',     check: u => (u.matches || 0) >= 1 },
    { id: 'first_win',   label: 'First Victory',   check: u => (u.wins || 0) >= 1 },
    { id: 'wins_5',      label: '5 Wins Champion', check: u => (u.wins || 0) >= 5 },
    { id: 'collector',   label: 'Skin Collector',  check: u => (u.ownedSkins || []).length >= 6 },
    { id: 'level_3',     label: 'Level 3 Royal',   check: u => (u.level || 1) >= 3 }
  ];

  function getLevelTitle(level) {
    if (level >= 10) return 'Chamma Legend';
    if (level >= 6)  return 'Royal Strategist';
    if (level >= 4)  return 'Spiral Master';
    if (level >= 2)  return 'Rising Player';
    return 'Novice';
  }

  function ensureDailyMissions(user) {
    const today = todayDateKey();
    if (!user.dailyMissions || user.dailyMissions.date !== today) {
      user.dailyMissions = {
        date: today,
        progress: { wins: 0, captures: 0, specials: 0 },
        claimed: {}
      };
    }
  }


  let victoryFxTimer = null;
  function clearVictoryFX() {
    if (victoryFxTimer) { clearTimeout(victoryFxTimer); victoryFxTimer = null; }
    const layer = document.getElementById('victory-fx-layer');
    if (layer) { layer.innerHTML = ''; layer.hidden = true; }
  }

  function triggerVictoryFX() {
    const layer = document.getElementById('victory-fx-layer');
    if (!layer || state.reducedMotion) return;
    clearVictoryFX();
    layer.hidden = false;
    const theme = getActiveEventTheme();

    if (theme === 'xmas') {
      const arc = document.createElement('div');
      arc.className = 'xmas-rainbow-arc';
      layer.appendChild(arc);
    }

    const glyphMap = {
      xmas: ['✨', '❄️', '⭐', '🎄'],
      diwali: ['🎆', '✨', '💥', '🪔'],
      halloween: ['🎃', '✨', '🦇', '🍂'],
      galaxy: ['⭐', '✨', '🪐', '✦'],
      royal: ['👑', '💎', '✨', '⭐'],
      classic: ['✨', '🎉', '⭐']
    };
    const glyphs = glyphMap[theme] || glyphMap.classic;
    for (let i = 0; i < 24; i++) {
      const sp = document.createElement('span');
      sp.className = 'victory-spark';
      sp.textContent = glyphs[i % glyphs.length];
      sp.style.left = `${12 + Math.random() * 76}%`;
      sp.style.top = `${18 + Math.random() * 58}%`;
      sp.style.setProperty('--sx', `${((Math.random() - 0.5) * 140).toFixed(0)}px`);
      sp.style.setProperty('--sy', `${(-50 - Math.random() * 110).toFixed(0)}px`);
      sp.style.animationDelay = `${(i * 0.09).toFixed(2)}s`;
      layer.appendChild(sp);
    }
    victoryFxTimer = setTimeout(clearVictoryFX, 5200);
  }

  function finishMatch(winner) {
    if (state.phase === 'gameover') return; // Prevent duplicate stats/reward grants!
    clearAiTimer();
    state.matchSeq += 1;
    state.phase = 'gameover';
    SoundFX.win();
    haptic([40, 30, 70]);

    const durationSec = state.matchStats.startedAt
      ? Math.max(1, Math.round((Date.now() - state.matchStats.startedAt) / 1000))
      : 0;
    const mins = Math.floor(durationSec / 60);
    const secs = durationSec % 60;
    const durLabel = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

    const localWon =
      (winner.type === 'player' && winner.player && !winner.player.isAI && winner.player.id === 0) ||
      (winner.type === 'team' && winner.teamId === 0 && state.players[0] && !state.players[0].isAI);
    const coinsEarned = localWon ? 250 : 50;
    const xpEarned = localWon ? 120 : 45;

    if (currentUser) {
      ensureUserDefaults(currentUser);
      ensureDailyMissions(currentUser);
      currentUser.matches = (Number(currentUser.matches) || 0) + 1;
      if (localWon) {
        currentUser.wins = (Number(currentUser.wins) || 0) + 1;
        currentUser.dailyMissions.progress.wins += 1;
      }
      currentUser.coins = (Number(currentUser.coins) || 0) + coinsEarned;

      // XP & Level up (200 XP per level)
      currentUser.xp = (Number(currentUser.xp) || 0) + xpEarned;
      while (currentUser.xp >= 200) {
        currentUser.xp -= 200;
        currentUser.level = (Number(currentUser.level) || 1) + 1;
      }

      // Save last 10 completed match summaries
      if (!Array.isArray(currentUser.history)) currentUser.history = [];
      currentUser.history.unshift({
        date: todayDateKey(),
        mode: state.mode === 'team' ? 'Team Up' : 'FFA',
        winner: winner.title,
        won: localWon,
        duration: durLabel,
        rolls: state.matchStats.totalRolls,
        captures: state.matchStats.captures
      });
      currentUser.history = currentUser.history.slice(0, 10);

      saveUser();
      syncLobbyUI();
    }

    document.getElementById('win-title').textContent = winner.title;
    document.getElementById('win-subtitle').textContent = `${winner.subtitle}`;
    const summaryEl = document.getElementById('win-summary-grid');
    if (summaryEl) {
      summaryEl.innerHTML = `
        <div class="stat-box"><strong>${durLabel}</strong><span>Duration</span></div>
        <div class="stat-box"><strong>${state.matchStats.totalRolls}</strong><span>Rolls</span></div>
        <div class="stat-box"><strong>+${coinsEarned} 🪙</strong><span>Coins</span></div>
        <div class="stat-box"><strong>+${xpEarned} XP</strong><span>XP</span></div>
      `;
    }
    triggerVictoryFX();
    winModal.hidden = false;
    addLog(winner.title, '#e5b34f');
    renderAll();
  }

  // ---- Token Rolling ----
  async function handleRoll() {
    if (state.phase !== 'await_roll') return;
    const active = getActivePlayer();
    const controlled = getControlledPlayer(active);
    if (!active || !controlled) return;

    state.phase = 'rolling';
    const mySeq = state.matchSeq;
    rollBadgeEl.textContent = 'Rolling…';
    rollBadgeEl.classList.remove('special');
    renderRollButton();
    SoundFX.rollStart();

    // Toss 5 fair two-sided black/white tokens (no sideways 3D flip)
    const sides = Array.from({ length: 5 }, () => Math.random() < 0.5); // true = white, false = black
    const whiteCount = sides.filter(Boolean).length;
    const roll = mapWhiteCountToRoll(whiteCount);

    // Animate throwing hand & 5 tokens flying from the active player's start checkpoint onto the board!
    haptic(15);
    await playBoardThrowAnimation(active.id, sides);
    if (state.matchSeq !== mySeq) return; // Abort if player exited or started a new match
    lastSidesByPlayer[active.id] = sides;
    state.matchStats.totalRolls += 1;
    if (roll.isSpecial) {
      state.matchStats.specialRolls += 1;
      haptic([20, 20, 35]);
      if (currentUser && !active.isAI) {
        ensureDailyMissions(currentUser);
        currentUser.dailyMissions.progress.specials += 1;
        saveUser();
      }
    }

    tokensEls.forEach((t, i) => {
      t.classList.remove('rolling');
      t.classList.toggle('is-black', !sides[i]);
    });

    state.currentRoll = roll;
    whiteCountEl.textContent = roll.whiteCount;
    blackCountEl.textContent = roll.blackCount;
    rollValueEl.textContent = roll.value;
    rollLabelEl.textContent = roll.label;
    rollBadgeEl.textContent = roll.isSpecial ? 'Bonus Roll!' : 'Rolled';
    rollBadgeEl.classList.toggle('special', roll.isSpecial);

    SoundFX.rollResult(roll.isSpecial);

    const mateTag = controlled.id !== active.id ? ` (for ${controlled.name})` : '';
    addLog(
      `<strong>${active.name}${mateTag}</strong> rolled ${roll.whiteCount}W/${roll.blackCount}B → <strong>${roll.value}</strong>${roll.isSpecial ? ' (' + roll.label + ')' : ''}`,
      active.color
    );

    // Check opening rule
    if (!controlled.hasOpened) {
      if (roll.value === 4 || roll.value === 8) {
        controlled.hasOpened = true;
        SoundFX.open();
        addLog(`<strong>${controlled.name}</strong> opened the game with <strong>${roll.label}</strong>`, controlled.color);
      } else {
        showToast(`${controlled.name} rolled ${roll.value} — need Chamma (4) or Ashta (8) to open.`);
        renderAll();
        await sleep(1300);
        advanceTurn(false);
        return;
      }
    }

    // Queue this roll
    const rollEntry = {
      id: state.nextRollUid++,
      value: roll.value,
      label: roll.label,
      isSpecial: roll.isSpecial
    };
    state.rollQueue.push(rollEntry);

    // Rule: On Chamma (4) or Ashta (8), DO NOT ask to move yet — collect all bonus rolls first!
    if (roll.isSpecial) {
      state.phase = 'await_roll';
      state.validMoves = [];
      state.selectedRollId = null;
      const queuedStr = state.rollQueue.map(r => r.value).join(', ');
      showToast(`${roll.label} Roll again! (Collected: ${queuedStr})`);
      moveHintEl.innerHTML = `Collected rolls: <b>${queuedStr}</b> — keep rolling until you get 1, 2, or 3!`;
      rollBadgeEl.textContent = 'Roll Again!';
      rollBadgeEl.classList.add('special');
      renderAll();

      if (active.isAI) {
        state.aiTimer = setTimeout(() => {
          if (state.phase === 'await_roll') handleRoll();
        }, 1350);
      }
      return;
    }

    // Non-special roll (1, 2, or 3) ends the rolling chain -> now play collected rolls one by one!
    enterMovePhase();
  }

  async function enterMovePhase() {
    const active = getActivePlayer();
    const controlled = getControlledPlayer(active);
    if (!active || !controlled) return;

    // Check which queued rolls have at least one legal move (including rescue combos & overshoot checks)
    const usableRolls = state.rollQueue.filter(r => computeValidMoves(controlled, r.value, state.rollQueue, r.id).length > 0);

    if (usableRolls.length === 0) {
      const wasted = state.rollQueue.map(r => r.value).join(', ');
      const activeFree = controlled.pieces.filter(p => !p.finished && !isPieceCaptured(p));
      const hasOvershoot = activeFree.length > 0 && state.rollQueue.some(r =>
        activeFree.some(p => {
          const st = getMoveSteps(p, r.value);
          return st > 0 && p.step + st > FINAL_STEP;
        })
      );
      const hasHeldParentOnly = activeFree.length === 0 &&
        controlled.pieces.some(p => isPieceCaptured(p) && p.type === 'parent') &&
        state.rollQueue.some(r => r.value === 8);
      state.rollQueue = [];
      state.selectedRollId = null;
      state.validMoves = [];
      const skipMsg = hasHeldParentOnly
        ? `${active.name}: Need Ashta (8) + even roll to claim Parent ★ — turn skipped.`
        : hasOvershoot
          ? `${active.name}: Roll (${wasted}) goes beyond HOME — turn skipped.`
          : `${active.name}: No legal move for remaining roll(s) [${wasted}] — turn skipped.`;
      showToast(skipMsg);
      addLog(`<strong>${active.name}</strong>: ${escapeHtml(skipMsg.replace(`${active.name}: `, ''))}`, active.color);
      renderAll();
      await sleep(1300);

      if (state.pendingBonusRolls > 0) {
        state.pendingBonusRolls -= 1;
        state.phase = 'await_roll';
        showToast(`${active.name}: Bonus roll earned! Roll tokens again.`);
        renderAll();
        if (active.isAI) {
          state.aiTimer = setTimeout(() => {
            if (state.phase === 'await_roll') handleRoll();
          }, 1350);
        }
      } else {
        advanceTurn(false);
      }
      return;
    }

    // Keep current selection if still usable, otherwise pick the first usable roll
    const existing = usableRolls.find(r => r.id === state.selectedRollId);
    const chosenRoll = existing || usableRolls[0];
    state.selectedRollId = chosenRoll.id;
    state.validMoves = computeValidMoves(controlled, chosenRoll.value, state.rollQueue, chosenRoll.id);
    state.phase = 'await_move';

    updateMoveHintForRoll(chosenRoll.value);
    renderAll();

    if (active.isAI) {
      const mySeq = state.matchSeq;
      state.aiTimer = setTimeout(() => {
        if (state.matchSeq !== mySeq || state.phase !== 'await_move') return;
        const bestChoice = chooseAIBestRollAndMove(controlled, usableRolls);
        if (bestChoice) {
          state.selectedRollId = bestChoice.rollEntry.id;
          state.validMoves = computeValidMoves(controlled, bestChoice.rollEntry.value, state.rollQueue, bestChoice.rollEntry.id);
          executeMove(bestChoice.move);
        }
      }, 1350);
    } else if (state.autoMove) {
      // Optional auto-move ONLY when exactly 1 legal choice remains across ALL queued rolls
      const allOptions = [];
      for (const r of usableRolls) {
        for (const m of computeValidMoves(controlled, r.value, state.rollQueue, r.id)) {
          allOptions.push({ r, m });
        }
      }
      if (allOptions.length === 1) {
        const only = allOptions[0];
        state.selectedRollId = only.r.id;
        state.validMoves = [only.m];
        const mySeq = state.matchSeq;
        state.aiTimer = setTimeout(() => {
          if (state.matchSeq === mySeq && state.phase === 'await_move') executeMove(only.m);
        }, 420);
      }
    } else if (state.rollQueue.length > 1) {
      showToast(`Pick any collected roll chip (${state.rollQueue.map(r => r.value).join(', ')}) and click a glowing piece.`);
    } else if (state.validMoves.length === 1) {
      showToast(`Only 1 legal move — click the glowing piece (${state.validMoves[0].piece.type === 'parent' ? 'Parent ★' : 'Child ' + state.validMoves[0].piece.label}).`);
    } else {
      showToast(`Select a glowing piece to move (${chosenRoll.value}).`);
    }
  }

  function updateMoveHintForRoll(val) {
    moveHintEl.innerHTML = val % 2 === 0
      ? `Using <b>${val}</b>: <b>Parent (★)</b> moves <b>${val / 2}</b> • <b>Child</b> moves <b>${val}</b>`
      : `Using <b>${val}</b>: <b>Parent (★)</b> locked on odd roll • <b>Child</b> moves <b>${val}</b>`;
  }

  function selectQueuedRoll(rollId) {
    if (state.phase !== 'await_move') return;
    const active = getActivePlayer();
    const controlled = getControlledPlayer(active);
    if (!active || active.isAI || !controlled) return;

    const entry = state.rollQueue.find(r => r.id === rollId);
    if (!entry) return;
    const moves = computeValidMoves(controlled, entry.value, state.rollQueue, entry.id);
    if (moves.length === 0) {
      showToast(`No legal piece can move with roll ${entry.value}.`);
      return;
    }

    state.selectedRollId = rollId;
    state.validMoves = moves;
    state.hoveredPieceId = null;
    updateMoveHintForRoll(entry.value);
    showToast(`Selected roll ${entry.value} — click a glowing piece to move.`);
    renderAll();
  }

  function chooseAIBestRollAndMove(controlled, usableRolls) {
    let best = null;
    let bestScore = -Infinity;
    for (const rollEntry of usableRolls) {
      const moves = computeValidMoves(controlled, rollEntry.value, state.rollQueue, rollEntry.id);
      for (const move of moves) {
        const s = scoreAIMove(move);
        if (s > bestScore) {
          bestScore = s;
          best = { rollEntry, move };
        }
      }
    }
    return best;
  }

  // ---- AI Move Heuristic (Casual / Tactical / Expert) ----
  function scoreAIMove(move) {
    const diff = state.botDifficulty || 'tactical';
    const { piece, steps, targetStep, targetCoord, captures, reachesGoal } = move;

    if (diff === 'casual') {
      let s = targetStep * 0.6 + Math.random() * 65;
      if (reachesGoal) s += 35;
      if (captures.length > 0) s += 25;
      return s;
    }

    let score = 0;
    const isExpert = diff === 'expert';

    if (reachesGoal) score += isExpert ? 160 : 120;
    if (captures.length > 0) {
      score += piece.type === 'parent' ? (isExpert ? 150 : 110) : (isExpert ? 120 : 85);
      score += captures.reduce((sum, c) => sum + c.step * (isExpert ? 3 : 2), 0);
    }
    if (move.isRescue) {
      return (piece.type === 'parent' ? 75 : 55) + Math.random() * 4;
    }
    if (isSafeCoord(targetCoord)) score += isExpert ? 42 : 28;
    if (piece.step === 0) score += isExpert ? 24 : 18;
    if (piece.type === 'parent') score += isExpert ? 22 : 14;

    const curCoord = getPieceCoord(piece);
    if (!isSafeCoord(curCoord) && isThreatened(piece, curCoord)) {
      score += isExpert ? 38 : 22;
    }
    if (!isSafeCoord(targetCoord) && isThreatened(piece, targetCoord)) {
      score -= isExpert ? 28 : 12;
    }

    score += targetStep * (isExpert ? 1.5 : 1.1) + steps * 0.5 + Math.random() * (isExpert ? 1.5 : 4);
    return score;
  }

  function isThreatened(piece, coord) {
    const key = coordKey(coord);
    for (const other of getAllPieces()) {
      if (other.finished || areAllies(piece.owner, other.owner)) continue;
      if (other.type !== piece.type) continue;
      const otherPath = PLAYER_PATHS[other.owner];
      const idxOnOther = otherPath.findIndex(pt => coordKey(pt) === key);
      if (idxOnOther > other.step && idxOnOther - other.step <= 8) {
        return true;
      }
    }
    return false;
  }

  // ---- Execute Animated Move ----
  async function executeMove(move) {
    if (state.phase !== 'await_move') return;
    const mySeq = state.matchSeq;
    state.phase = 'animating';
    state.validMoves = [];
    state.hoveredPieceId = null;

    const active = getActivePlayer();
    const { piece, steps, targetStep, targetCoord, captures, reachesGoal } = move;
    const owner = state.players[piece.owner];

    // Handle rescuing a captured piece back to its owner's starting box
    if (move.isRescue) {
      const captor = state.players[piece.capturedBy];
      piece.capturedBy = null;
      piece.step = 0;

      const usedIdx = state.rollQueue.findIndex(r => r.id === state.selectedRollId);
      if (usedIdx !== -1) state.rollQueue.splice(usedIdx, 1);

      if (move.requiresEvenCombo && move.comboRollId) {
        const comboIdx = state.rollQueue.findIndex(r => r.id === move.comboRollId);
        if (comboIdx !== -1) state.rollQueue.splice(comboIdx, 1);
      }
      state.selectedRollId = null;
      SoundFX.finishPiece();
      haptic([20, 15, 25]);
      const pName = piece.type === 'parent' ? 'Parent ★' : `Child ${piece.label}`;
      const via = move.requiresEvenCombo ? `Ashta (8) + ${move.comboRollValue}` : 'Chamma (4)';
      const fromText = captor ? ` from ${captor.name}'s start` : '';
      showToast(`${owner.name} claimed ${pName}${fromText} using ${via}!`);
      addLog(`<strong>${owner.name}</strong> claimed <strong>${pName}</strong>${fromText} using <strong>${via}</strong>!`, owner.color);
      renderAll();
      await sleep(620);

      if (state.rollQueue.length > 0) {
        enterMovePhase();
        return;
      }
      if (state.pendingBonusRolls > 0) {
        state.pendingBonusRolls -= 1;
        state.phase = 'await_roll';
        showToast(`${active.name}: Bonus roll earned! Roll tokens again.`);
        renderAll();
        if (active.isAI) {
          state.aiTimer = setTimeout(() => {
            if (state.phase === 'await_roll') handleRoll();
          }, 1350);
        }
        return;
      }
      advanceTurn(false);
      return;
    }

    // Step-by-step hop along spiral path (slower, clearly readable pace + tactile vibration per block!)
    for (let s = 1; s <= steps; s++) {
      if (state.matchSeq !== mySeq) return;
      piece.step += 1;
      SoundFX.step(s - 1);
      haptic(14);
      renderPieces();
      await sleep(340);
    }
    if (state.matchSeq !== mySeq) return;

    // Consume the selected roll from the queue
    const usedIdx = state.rollQueue.findIndex(r => r.id === state.selectedRollId);
    if (usedIdx !== -1) {
      state.rollQueue.splice(usedIdx, 1);
    }
    state.selectedRollId = null;

    if (reachesGoal) {
      piece.finished = true;
      state.pendingBonusRolls += 1;
      SoundFX.finishPiece();
      const homeCell = cellEls['2,2'];
      if (homeCell) { homeCell.classList.remove('home-glow'); void homeCell.offsetWidth; homeCell.classList.add('home-glow'); setTimeout(() => homeCell.classList.remove('home-glow'), 900); }
      showToast(`${owner.name}'s ${piece.type === 'parent' ? 'Parent ★' : 'Child ' + piece.label} reached HOME! (+1 Bonus roll)`);
      addLog(`<strong>${owner.name}</strong> brought <strong>${piece.type === 'parent' ? 'Parent ★' : 'Child ' + piece.label}</strong> into the center!`, owner.color);
    } else if (captures.length > 0) {
      state.pendingBonusRolls += 1;
      state.matchStats.captures += captures.length;
      haptic([30, 20, 45]);
      if (currentUser && !active.isAI) {
        ensureDailyMissions(currentUser);
        currentUser.dailyMissions.progress.captures += captures.length;
        saveUser();
      }
      SoundFX.capture();
      if (active.isAI && Math.random() < 0.65) triggerReaction(active.id, '🔥', true);
      const victimNames = [];
      for (const v of captures) {
        v.step = 0;
        v.capturedBy = owner.id;
        const vOwner = state.players[v.owner];
        victimNames.push(`${vOwner.name}'s ${v.type === 'parent' ? 'Parent ★' : 'Child ' + v.label}`);
      }
      showToast(`Captured ${victimNames.join(' & ')} — held at ${owner.name}'s start! (+1 Bonus roll)`);
      addLog(`<strong>${owner.name}</strong> captured <strong>${victimNames.join(' & ')}</strong> (held at ${owner.name}'s start)!`, owner.color);
    } else if (isSafeCoord(targetCoord)) {
      const sCell = cellEls[coordKey(targetCoord)];
      if (sCell) { sCell.classList.remove('safe-shimmer'); void sCell.offsetWidth; sCell.classList.add('safe-shimmer'); setTimeout(() => sCell.classList.remove('safe-shimmer'), 700); }
      showToast(`${owner.name} landed on a safe X box.`);
    }

    renderAll();
    await sleep(680);

    const winner = checkWinner();
    if (winner) {
      finishMatch(winner);
      return;
    }

    // If more collected rolls remain, keep letting the player spend them
    if (state.rollQueue.length > 0) {
      enterMovePhase();
      return;
    }

    // Otherwise, if a capture or goal earned a bonus roll, let them roll again!
    if (state.pendingBonusRolls > 0) {
      state.pendingBonusRolls -= 1;
      state.phase = 'await_roll';
      showToast(`${active.name}: Bonus roll earned! Roll tokens again.`);
      renderAll();
      if (active.isAI) {
        state.aiTimer = setTimeout(() => {
          if (state.phase === 'await_roll') handleRoll();
        }, 1350);
      }
      return;
    }

    advanceTurn(false);
  }

  // ---- Rendering ----
  function renderAll() {
    renderPlayerCards();
    renderTeamSummary();
    renderTurnBanner();
    renderRollButton();
    renderRollQueue();
    renderBaseArrows();
    renderPathOverlay();
    renderPieces();
    renderHighlights();
  }

  function renderRollQueue() {
    if (!state.rollQueue.length) {
      rollQueueWrapEl.hidden = true;
      rollQueueEl.innerHTML = '';
      return;
    }
    rollQueueWrapEl.hidden = false;
    const active = getActivePlayer();
    const controlled = getControlledPlayer(active);
    const inMovePhase = state.phase === 'await_move' && active && !active.isAI;

    rollQueueHintEl.textContent = inMovePhase
      ? 'Click a roll to spend'
      : state.phase === 'await_roll'
        ? 'Roll again first!'
        : `${state.rollQueue.length} remaining`;

    rollQueueEl.innerHTML = '';
    for (const r of state.rollQueue) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'queue-chip';
      if (r.isSpecial) btn.classList.add('special');
      if (r.id === state.selectedRollId && state.phase === 'await_move') btn.classList.add('selected');

      const hasMove = state.phase === 'await_move' && controlled
        ? computeValidMoves(controlled, r.value, state.rollQueue, r.id).length > 0
        : true;
      if (state.phase === 'await_move' && !hasMove) {
        btn.classList.add('unusable');
        btn.disabled = true;
        btn.title = `No legal move for roll ${r.value}`;
      } else {
        btn.disabled = !inMovePhase;
        btn.title = inMovePhase ? `Click to move using roll ${r.value}` : `Collected roll: ${r.value}`;
      }

      btn.textContent = r.isSpecial ? `${r.value}★` : `${r.value}`;
      btn.addEventListener('click', () => selectQueuedRoll(r.id));
      rollQueueEl.appendChild(btn);
    }
  }

  // Subtle always-visible direction arrows for every player's path into HOME
  function renderBaseArrows() {
    baseArrowsOverlayEl.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(ns, 'defs');

    function addArrowSegment(x1, y1, x2, y2, color, opacity = 0.55, strokeWidth = 3.2, markerId) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', x1);
      line.setAttribute('y1', y1);
      line.setAttribute('x2', x2);
      line.setAttribute('y2', y2);
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', strokeWidth);
      line.setAttribute('stroke-opacity', opacity);
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', `url(#${markerId})`);
      baseArrowsOverlayEl.appendChild(line);
    }

    // Create colored arrowheads for all 4 players + shared outer ring arrow
    SEAT_META.forEach((meta, idx) => {
      const marker = document.createElementNS(ns, 'marker');
      marker.setAttribute('id', `base-arrow-${idx}`);
      marker.setAttribute('markerWidth', '6');
      marker.setAttribute('markerHeight', '6');
      marker.setAttribute('refX', '4.2');
      marker.setAttribute('refY', '3');
      marker.setAttribute('orient', 'auto');
      const poly = document.createElementNS(ns, 'polygon');
      poly.setAttribute('points', '0 0, 6 3, 0 6');
      poly.setAttribute('fill', meta.color);
      marker.appendChild(poly);
      defs.appendChild(marker);
    });

    const outerMarker = document.createElementNS(ns, 'marker');
    outerMarker.setAttribute('id', 'base-arrow-outer');
    outerMarker.setAttribute('markerWidth', '5.5');
    outerMarker.setAttribute('markerHeight', '5.5');
    outerMarker.setAttribute('refX', '4');
    outerMarker.setAttribute('refY', '2.75');
    outerMarker.setAttribute('orient', 'auto');
    const outerPoly = document.createElementNS(ns, 'polygon');
    outerPoly.setAttribute('points', '0 0, 5.5 2.75, 0 5.5');
    outerPoly.setAttribute('fill', '#7f6950');
    outerMarker.appendChild(outerPoly);
    defs.appendChild(outerMarker);

    baseArrowsOverlayEl.appendChild(defs);

    // Subtle outer CCW directional chevrons along the 4 outer edges (between corner cells)
    addArrowSegment(330, 488, 370, 488, '#7f6950', 0.42, 2.4, 'base-arrow-outer'); // bottom right
    addArrowSegment(488, 170, 488, 130, '#7f6950', 0.42, 2.4, 'base-arrow-outer'); // right up
    addArrowSegment(170, 12,  130, 12,  '#7f6950', 0.42, 2.4, 'base-arrow-outer'); // top left
    addArrowSegment(12,  330, 12,  370, '#7f6950', 0.42, 2.4, 'base-arrow-outer'); // left down

    // For each player:
    // 1. Colored exit arrow from their Start X box (step 0 -> step 1)
    // 2. Colored spiral entry arrow into the center HOME box (step 23 -> step 24)
    // 3. Colored inner-ring turn arrow (step 15 -> step 16) showing where that player turns inward!
    SEAT_META.forEach((meta, idx) => {
      const path = PLAYER_PATHS[idx];
      const pt = ([r, c]) => [c * 100 + 50, r * 100 + 50];

      // Start exit arrow (0 -> 1)
      const [sx, sy] = pt(path[0]);
      const [s1x, s1y] = pt(path[1]);
      addArrowSegment(
        sx + (s1x - sx) * 0.42, sy + (s1y - sy) * 0.42,
        sx + (s1x - sx) * 0.72, sy + (s1y - sy) * 0.72,
        meta.color, 0.78, 3.2, `base-arrow-${idx}`
      );

      // Turn-inward arrow (step 15 -> step 16)
      const [tx, ty] = pt(path[15]);
      const [t1x, t1y] = pt(path[16]);
      addArrowSegment(
        tx + (t1x - tx) * 0.28, ty + (t1y - ty) * 0.28,
        tx + (t1x - tx) * 0.72, ty + (t1y - ty) * 0.72,
        meta.color, 0.72, 3.0, `base-arrow-${idx}`
      );

      // Final HOME entry arrow (step 23 -> step 24)
      const [hx, hy] = pt(path[23]);
      const [h1x, h1y] = pt(path[24]);
      addArrowSegment(
        hx + (h1x - hx) * 0.25, hy + (h1y - hy) * 0.25,
        hx + (h1x - hx) * 0.56, hy + (h1y - hy) * 0.56,
        meta.color, 0.85, 3.4, `base-arrow-${idx}`
      );
    });
  }

  function renderTurnBanner() {
    const active = getActivePlayer();
    if (!active) {
      turnDotEl.style.background = '#e5b34f';
      turnTextEl.textContent = 'Set up a game to start';
      return;
    }
    const controlled = getControlledPlayer(active);
    turnDotEl.style.background = active.color;

    if (state.phase === 'gameover') {
      turnTextEl.textContent = 'Match Complete';
      return;
    }

    const action = state.phase === 'await_move' ? 'Choose a piece' : state.phase === 'rolling' ? 'Rolling…' : 'Roll tokens';
    if (controlled && controlled.id !== active.id) {
      turnTextEl.textContent = `${active.name} (playing ${controlled.name}'s coins) • ${action}`;
    } else {
      turnTextEl.textContent = `${active.name} (${active.seat}) • ${action}`;
    }
  }

  // Animated throwing hand & 5 tokens launched from the player's start checkpoint onto the board
  const CHECKPOINT_LAUNCH = [
    { handFrom: [50, 106], handTo: [50, 74], origin: [50, 82], rot: 0,    biasX: 0,   biasY: -10 }, // South (Red)
    { handFrom: [106, 50], handTo: [74, 50], origin: [82, 50], rot: -90,  biasX: -10, biasY: 0   }, // East (Blue)
    { handFrom: [50, -6],  handTo: [50, 26], origin: [50, 18], rot: 180,  biasX: 0,   biasY: 10  }, // North (Green)
    { handFrom: [-6, 50],  handTo: [26, 50], origin: [18, 50], rot: 90,   biasX: 10,  biasY: 0   }  // West (Yellow)
  ];

  // Generate 5 dynamic, non-overlapping landing spots anywhere inside the board area
  function generateDynamicLandingSpots(cfg) {
    const spots = [];
    const minDist = 14; // % of board width so tokens never cover each other
    const maxAttempts = 80;

    for (let i = 0; i < 5; i++) {
      let placed = false;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        // Random position across the inner 16%..84% of the board, gently biased away from the thrower
        const x = Math.max(15, Math.min(85, 50 + cfg.biasX + (Math.random() - 0.5) * 62));
        const y = Math.max(15, Math.min(85, 50 + cfg.biasY + (Math.random() - 0.5) * 62));
        const ok = spots.every(([sx, sy]) => Math.hypot(sx - x, sy - y) >= minDist);
        if (ok) {
          spots.push([+x.toFixed(1), +y.toFixed(1)]);
          placed = true;
          break;
        }
      }
      if (!placed) {
        // Safe fallback spot if tightly packed
        spots.push([
          +(22 + ((i * 17 + Math.random() * 10) % 56)).toFixed(1),
          +(22 + ((i * 23 + Math.random() * 10) % 56)).toFixed(1)
        ]);
      }
    }
    return spots;
  }

  // Custom realistic illustrated SVG tossing hand (NO emoji!) with shaded skin tones, fingers & player-colored sleeve
  function createRealisticHandSVG(sleeveColor, uid) {
    return `
      <svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="skin-${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f7cfb0"/>
            <stop offset="55%" stop-color="#e3a982"/>
            <stop offset="100%" stop-color="#bd7c55"/>
          </linearGradient>
          <linearGradient id="skinShadow-${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#d29269" stop-opacity="0.7"/>
            <stop offset="100%" stop-color="#a2623c" stop-opacity="0.9"/>
          </linearGradient>
          <linearGradient id="sleeve-${uid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${sleeveColor}"/>
            <stop offset="100%" stop-color="#1b1510"/>
          </linearGradient>
        </defs>

        <!-- Wrist / Sleeve Cuff -->
        <rect x="34" y="102" width="52" height="34" rx="10" fill="url(#sleeve-${uid})" stroke="#fff" stroke-width="2.5"/>
        <rect x="36" y="96" width="48" height="10" rx="5" fill="#f5e6cf" stroke="#b08f62" stroke-width="1.5"/>

        <!-- Sculpted Palm -->
        <path d="M36 98 C30 88, 28 72, 32 58 L84 56 C89 68, 88 86, 80 98 Z"
              fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2" stroke-linejoin="round"/>

        <!-- Palm Crease Lines -->
        <path d="M40 72 Q58 67 76 74" fill="none" stroke="#9e623f" stroke-width="1.8" stroke-linecap="round" opacity="0.55"/>
        <path d="M44 82 Q60 88 73 80" fill="none" stroke="#9e623f" stroke-width="1.5" stroke-linecap="round" opacity="0.45"/>

        <!-- Thumb -->
        <path d="M33 78 C20 73, 14 60, 18 49 C21 42, 30 43, 34 51 L41 66 Z"
              fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2" stroke-linejoin="round"/>
        <ellipse cx="22.5" cy="49" rx="3.5" ry="4.5" transform="rotate(-25 22.5 49)" fill="#fce3cf" opacity="0.8"/>

        <!-- Index Finger -->
        <rect x="34" y="16" width="13" height="44" rx="6.5" fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2"/>
        <rect x="37" y="19" width="7" height="7" rx="3" fill="#fce3cf" opacity="0.82"/>
        <line x1="36.5" y1="34" x2="44.5" y2="34" stroke="#9e623f" stroke-width="1.2" opacity="0.5"/>

        <!-- Middle Finger -->
        <rect x="49" y="8" width="13.5" height="51" rx="6.75" fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2"/>
        <rect x="52" y="11" width="7.5" height="7.5" rx="3" fill="#fce3cf" opacity="0.82"/>
        <line x1="51.5" y1="28" x2="60" y2="28" stroke="#9e623f" stroke-width="1.2" opacity="0.5"/>

        <!-- Ring Finger -->
        <rect x="64" y="14" width="13" height="46" rx="6.5" fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2"/>
        <rect x="67" y="17" width="7" height="7" rx="3" fill="#fce3cf" opacity="0.82"/>
        <line x1="66.5" y1="33" x2="74.5" y2="33" stroke="#9e623f" stroke-width="1.2" opacity="0.5"/>

        <!-- Pinky Finger -->
        <rect x="78" y="26" width="11.5" height="36" rx="5.75" fill="url(#skin-${uid})" stroke="#8e5434" stroke-width="2"/>
        <rect x="80.5" y="29" width="6.5" height="6" rx="2.5" fill="#fce3cf" opacity="0.82"/>
        <line x1="80" y1="42" x2="87" y2="42" stroke="#9e623f" stroke-width="1.2" opacity="0.5"/>

        <!-- Soft Thumb Base Shadow -->
        <path d="M36 90 Q46 80 42 66" fill="none" stroke="url(#skinShadow-${uid})" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
      </svg>
    `;
  }

  // Custom illustrated SVG Santa Claus sleigh + reindeer for Christmas Event token drop!
  function createSantaSleighSVG() {
    return `
      <svg viewBox="0 0 260 110" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="sleighRed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ef4444"/>
            <stop offset="100%" stop-color="#991b1b"/>
          </linearGradient>
          <linearGradient id="goldRunner" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#fde047"/>
            <stop offset="100%" stop-color="#ca8a04"/>
          </linearGradient>
        </defs>
        <!-- Reins -->
        <path d="M122 60 Q152 52 178 46" fill="none" stroke="#fde047" stroke-width="2.5"/>
        <!-- Reindeer -->
        <g transform="translate(174, 24)">
          <!-- Legs -->
          <path d="M16 42 L10 62 M24 44 L22 64 M42 40 L48 60 M50 38 L62 54" stroke="#7c4a21" stroke-width="4" stroke-linecap="round"/>
          <!-- Body -->
          <ellipse cx="34" cy="34" rx="22" ry="12" fill="#9a5b28" stroke="#5c3413" stroke-width="2"/>
          <!-- Neck & Head -->
          <path d="M48 28 L60 14 L68 18 L58 34 Z" fill="#9a5b28"/>
          <ellipse cx="66" cy="18" rx="9" ry="6" fill="#9a5b28" stroke="#5c3413" stroke-width="1.5"/>
          <!-- Glowing Rudolph Nose -->
          <circle cx="74" cy="18" r="3.5" fill="#ef4444"/>
          <!-- Antlers -->
          <path d="M60 12 L56 2 M58 7 L51 6 M63 11 L66 1 M65 6 L72 4" fill="none" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round"/>
          <!-- Tail -->
          <circle cx="12" cy="30" r="4" fill="#fff7ed"/>
        </g>
        <!-- Sleigh Body -->
        <g transform="translate(16, 18)">
          <!-- Gold Runners -->
          <path d="M6 74 Q4 84 22 84 L96 84 Q112 84 114 70" fill="none" stroke="url(#goldRunner)" stroke-width="5" stroke-linecap="round"/>
          <path d="M26 84 L26 66 M78 84 L78 66" stroke="url(#goldRunner)" stroke-width="4"/>
          <!-- Gift Sack -->
          <ellipse cx="34" cy="40" rx="18" ry="16" fill="#15803d" stroke="#052e16" stroke-width="2"/>
          <rect x="28" y="20" width="12" height="10" rx="3" fill="#eab308"/>
          <!-- Santa -->
          <circle cx="70" cy="24" r="11" fill="#f7cfb0" stroke="#92400e" stroke-width="1.5"/>
          <!-- Santa Hat -->
          <path d="M59 22 Q68 2 84 12 L78 22 Z" fill="#dc2626"/>
          <circle cx="85" cy="12" r="4" fill="#fff"/>
          <rect x="58" y="19" width="24" height="5" rx="2.5" fill="#fff"/>
          <!-- Beard -->
          <path d="M61 28 Q70 43 79 28 Z" fill="#ffffff"/>
          <!-- Coat -->
          <path d="M54 54 Q58 34 70 34 Q82 34 86 54 Z" fill="#dc2626"/>
          <!-- Red Sleigh Shell -->
          <path d="M12 44 C18 68, 30 70, 90 70 C106 70, 110 56, 102 44 L88 44 L80 54 L28 54 L22 44 Z"
                fill="url(#sleighRed)" stroke="#fde047" stroke-width="2.5" stroke-linejoin="round"/>
          <text x="60" y="64" text-anchor="middle" font-size="11" fill="#fde047" font-weight="900">★</text>
        </g>
      </svg>
    `;
  }

  async function playBoardThrowAnimation(playerId, sides) {
    throwLayerEl.innerHTML = '';
    const cfg = CHECKPOINT_LAUNCH[playerId];
    const meta = SEAT_META[playerId];
    const landingSpots = generateDynamicLandingSpots(cfg);
    const useSanta = currentUser && currentUser.equipped && currentUser.equipped.drop === 'drop-santa';

    if (useSanta) {
      await playSantaDropAnimation(playerId, landingSpots, sides);
      return;
    }

    // 1. Realistic SVG hand sweeping clearly onto the board from the player's checkpoint
    const hand = document.createElement('div');
    hand.className = 'throw-hand';
    hand.innerHTML = createRealisticHandSVG(meta.color, `${playerId}-${Date.now()}`);
    hand.style.left = `${cfg.handFrom[0]}%`;
    hand.style.top = `${cfg.handFrom[1]}%`;
    hand.style.opacity = '1';
    throwLayerEl.appendChild(hand);

    // 2. Five black/white tokens starting in the hand at the player's checkpoint
    const tokenNodes = sides.map((isWhite, i) => {
      const el = document.createElement('div');
      el.className = `thrown-token ${isWhite ? 'is-white' : 'is-black'}`;
      el.style.left = `${cfg.origin[0]}%`;
      el.style.top = `${cfg.origin[1]}%`;
      el.style.opacity = '0';
      el.style.transform = 'translate(-50%, -50%) scale(0.65)';
      throwLayerEl.appendChild(el);
      return { el, isWhite, i };
    });

    void throwLayerEl.offsetWidth;

    // Animate hand entering clearly from checkpoint, tossing forward, pausing briefly, and retracting
    const handAnim = hand.animate([
      { left: `${cfg.handFrom[0]}%`, top: `${cfg.handFrom[1]}%`, opacity: 0.9, transform: `translate(-50%, -50%) rotate(${cfg.rot - 18}deg) scale(0.9)` },
      { left: `${cfg.handTo[0]}%`,   top: `${cfg.handTo[1]}%`,   opacity: 1,   transform: `translate(-50%, -50%) rotate(${cfg.rot + 10}deg) scale(1.16)`, offset: 0.32 },
      { left: `${cfg.handTo[0]}%`,   top: `${cfg.handTo[1]}%`,   opacity: 1,   transform: `translate(-50%, -50%) rotate(${cfg.rot - 6}deg) scale(1.04)`,  offset: 0.65 },
      { left: `${cfg.handFrom[0]}%`, top: `${cfg.handFrom[1]}%`, opacity: 0,   transform: `translate(-50%, -50%) rotate(${cfg.rot + 20}deg) scale(0.85)` }
    ], {
      duration: 920,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards'
    });

    // Animate each of the 5 tokens flying out to its dynamic random landing spot on the board
    const tokenAnims = tokenNodes.map(({ el, i }) => {
      const [lx, ly] = landingSpots[i];
      const mx = (cfg.origin[0] + lx) / 2 + (Math.random() - 0.5) * 16;
      const my = (cfg.origin[1] + ly) / 2 - 12;
      const spin = (Math.random() > 0.5 ? 1 : -1) * (360 + Math.floor(Math.random() * 320));
      const delay = 180 + i * 42;
      SoundFX.tokenLand((delay + 480) / 1000);

      return el.animate([
        { left: `${cfg.origin[0]}%`, top: `${cfg.origin[1]}%`, opacity: 0, transform: 'translate(-50%, -50%) scale(0.6) rotate(0deg)' },
        { left: `${mx}%`,            top: `${my}%`,            opacity: 1, transform: `translate(-50%, -50%) scale(1.36) rotate(${spin * 0.52}deg)`, offset: 0.42 },
        { left: `${lx}%`,            top: `${ly}%`,            opacity: 1, transform: `translate(-50%, -50%) scale(0.95) rotate(${spin * 0.9}deg)`, offset: 0.78 },
        { left: `${lx}%`,            top: `${ly - 2.6}%`,      opacity: 1, transform: `translate(-50%, -50%) scale(1.08) rotate(${spin}deg)`, offset: 0.9 },
        { left: `${lx}%`,            top: `${ly}%`,            opacity: 1, transform: `translate(-50%, -50%) scale(1) rotate(${spin}deg)` }
      ], {
        duration: 620,
        delay,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      });
    });

    await Promise.all([handAnim.finished, ...tokenAnims.map(a => a.finished)]);
    await sleep(680);

    hand.classList.add('fading');
    tokenNodes.forEach(({ el }) => el.classList.add('fading'));
    setTimeout(() => {
      throwLayerEl.innerHTML = '';
    }, 360);
  }

  async function playSantaDropAnimation(playerId, landingSpots, sides) {
    SoundFX.sleigh();
    // Santa enters from the active player's anchor, throws coins, then REVERSES back to the SAME anchor at 2x speed!
    const SANTA_PATHS = [
      { from: [50, 118], mid: [50, 80], to: [50, 118], flip: false }, // South (Red)
      { from: [118, 50], mid: [80, 50], to: [118, 50], flip: true  }, // East (Blue)
      { from: [50, -18], mid: [50, 20], to: [50, -18], flip: false }, // North (Green)
      { from: [-18, 50], mid: [20, 50], to: [-18, 50], flip: false }  // West (Yellow)
    ];
    const route = SANTA_PATHS[playerId];
    const scaleX = route.flip ? -1 : 1;

    const sleigh = document.createElement('div');
    sleigh.className = 'santa-sleigh-el';
    sleigh.innerHTML = createSantaSleighSVG();
    sleigh.style.left = `${route.from[0]}%`;
    sleigh.style.top = `${route.from[1]}%`;
    throwLayerEl.appendChild(sleigh);

    const tokenNodes = sides.map((isWhite, i) => {
      const el = document.createElement('div');
      el.className = `thrown-token ${isWhite ? 'is-white' : 'is-black'}`;
      el.style.left = `${route.mid[0]}%`;
      el.style.top = `${route.mid[1]}%`;
      el.style.opacity = '0';
      throwLayerEl.appendChild(el);
      return { el, i };
    });

    void throwLayerEl.offsetWidth;

    // Arrive at player's anchor (offset 0 -> 0.56), release coins, then REVERSE to same anchor at 2x speed (0.56 -> 0.84 -> 1)!
    const sleighAnim = sleigh.animate([
      { left: `${route.from[0]}%`, top: `${route.from[1]}%`, opacity: 0.9,  transform: `translate(-50%, -50%) scaleX(${scaleX}) rotate(-4deg) scale(0.92)` },
      { left: `${route.mid[0]}%`,  top: `${route.mid[1]}%`,  opacity: 1,    transform: `translate(-50%, -50%) scaleX(${scaleX}) rotate(5deg) scale(1.06)`, offset: 0.56 },
      { left: `${route.mid[0]}%`,  top: `${route.mid[1]}%`,  opacity: 1,    transform: `translate(-50%, -50%) scaleX(${-scaleX}) rotate(-4deg) scale(1.04)`, offset: 0.66 },
      { left: `${route.to[0]}%`,   top: `${route.to[1]}%`,   opacity: 0,    transform: `translate(-50%, -50%) scaleX(${-scaleX}) rotate(-8deg) scale(0.9)` }
    ], {
      duration: 1650,
      easing: 'ease-in-out',
      fill: 'forwards'
    });

    // Each token drops directly out of the sleigh as it hovers over the board, one by one!
    const tokenAnims = tokenNodes.map(({ el, i }) => {
      const [lx, ly] = landingSpots[i];
      const dropDelay = 780 + i * 190;
      const sx = route.mid[0] + (i - 2) * 3;
      const sy = route.mid[1];
      const spin = (Math.random() > 0.5 ? 1 : -1) * (360 + Math.floor(Math.random() * 240));
      SoundFX.tokenLand((dropDelay + 520) / 1000);

      return el.animate([
        { left: `${sx}%`, top: `${sy}%`, opacity: 0, transform: 'translate(-50%, -50%) scale(0.55) rotate(0deg)' },
        { left: `${(sx + lx) / 2}%`, top: `${(sy + ly) / 2 - 8}%`, opacity: 1, transform: `translate(-50%, -50%) scale(1.22) rotate(${spin * 0.45}deg)`, offset: 0.38 },
        { left: `${lx}%`, top: `${ly}%`, opacity: 1, transform: `translate(-50%, -50%) scale(0.98) rotate(${spin * 0.85}deg)`, offset: 0.78 },
        { left: `${lx}%`, top: `${ly - 3}%`, opacity: 1, transform: `translate(-50%, -50%) scale(1.06) rotate(${spin}deg)`, offset: 0.9 },
        { left: `${lx}%`, top: `${ly}%`, opacity: 1, transform: `translate(-50%, -50%) scale(1) rotate(${spin}deg)` }
      ], {
        duration: 680,
        delay: dropDelay,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      });
    });

    await Promise.all([sleighAnim.finished, ...tokenAnims.map(a => a.finished)]);
    await sleep(780);

    sleigh.classList.add('fading');
    tokenNodes.forEach(({ el }) => el.classList.add('fading'));
    setTimeout(() => {
      throwLayerEl.innerHTML = '';
    }, 360);
  }

  function getTokenFaceGlyph(isWhite) {
    const theme = getActiveEventTheme();
    if (theme === 'xmas') return isWhite ? '❄' : '★';
    if (theme === 'diwali') return isWhite ? '✦' : '✺';
    if (theme === 'halloween') return isWhite ? '○' : '●';
    if (theme === 'galaxy') return isWhite ? '✧' : '★';
    return '';
  }

  // Render compact Ludo-King-style square ★ Roll Pods around the board!
  // - Offline mode: one pod for EVERY active player
  // - Online mode: one pod for the ACTIVE player only
  // Inside each pod beside the square ★ button:
  //   - During/after rolling: shows the 5 mini two-sided tokens
  //   - After ALL rolls complete (await_move): shows the clickable Collected Rolls chips (4★, 8★, 2)!
  function renderRollButton() {
    if (!rollPodsLayerEl) return;
    const active = getActivePlayer();
    if (!active || state.phase === 'gameover' || state.phase === 'setup') {
      rollPodsLayerEl.innerHTML = '';
      return;
    }

    const controlled = getControlledPlayer(active);
    const playersToShow = state.playScope === 'online'
      ? [active]
      : state.players.filter(p => p && !p.exited);

    rollPodsLayerEl.innerHTML = '';

    for (const p of playersToShow) {
      const isTurn = p.id === active.id;
      const canRoll = isTurn && state.phase === 'await_roll' && !p.isAI;

      const pod = document.createElement('div');
      pod.className = `roll-pod pos-${p.id}${isTurn ? ' active-turn' : ' inactive'}`;
      pod.style.setProperty('--pod-color', p.color);

      // Compact square ★ Roll button in the player's mover color
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pod-roll-btn';
      btn.disabled = !canRoll;
      btn.innerHTML = isTurn && state.phase === 'rolling' ? '⋯' : '★';
      btn.title = canRoll
        ? `${p.name}: Click to roll`
        : `${p.name} (${p.seat})`;
      if (canRoll) {
        btn.addEventListener('click', () => {
          haptic(28);
          handleRoll();
        });
      }

      // Slot beside the square ★ button
      const slot = document.createElement('div');
      slot.className = 'pod-slot';

      if (isTurn && state.phase === 'await_move' && state.rollQueue.length > 0) {
        // After ALL rolls complete -> show clickable Collected Rolls chips in place of the 5 tokens!
        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'pod-queue-chips';
        const isHumanTurn = !active.isAI;

        for (const r of state.rollQueue) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `pod-chip${r.isSpecial ? ' special' : ''}${r.id === state.selectedRollId ? ' selected' : ''}`;
          const hasMove = controlled ? computeValidMoves(controlled, r.value, state.rollQueue, r.id).length > 0 : false;
          chip.disabled = !isHumanTurn || !hasMove;
          chip.textContent = r.isSpecial ? `${r.value}★` : `${r.value}`;
          chip.title = hasMove ? `Use roll ${r.value}` : `No legal move for ${r.value}`;
          chip.addEventListener('click', () => selectQueuedRoll(r.id));
          chipsWrap.appendChild(chip);
        }
        slot.appendChild(chipsWrap);
      } else {
        // Show the 5 mini tokens (after throw finishes, or player's previous throw)
        const sides = lastSidesByPlayer[p.id];
        if (sides && sides.length === 5) {
          const miniWrap = document.createElement('div');
          miniWrap.className = 'pod-mini-tokens';
          sides.forEach(isWhite => {
            const tok = document.createElement('span');
            tok.className = `pod-mini-token ${isWhite ? 'white' : 'black'}`;
            tok.textContent = getTokenFaceGlyph(isWhite);
            miniWrap.appendChild(tok);
          });
          slot.appendChild(miniWrap);
        } else if (isTurn) {
          const tag = document.createElement('span');
          tag.className = 'pod-wait-tag';
          tag.textContent = state.phase === 'rolling' ? 'Rolling…' : (p.isAI ? 'Bot' : 'Roll');
          slot.appendChild(tag);
        }
      }

      pod.append(btn, slot);
      rollPodsLayerEl.appendChild(pod);
    }
  }

  function renderPlayerCards() {
    const active = getActivePlayer();
    for (let i = 0; i < 4; i++) {
      const card = document.getElementById(`player-card-${i}`);
      const meta = SEAT_META[i];
      const player = state.players[i];
      card.style.setProperty('--card-color', meta.color);

      if (!player) {
        card.hidden = true;
        card.className = 'player-card';
        card.innerHTML = '';
        continue;
      }
      card.hidden = false;

      const isActive = active && active.id === player.id && state.phase !== 'gameover';
      card.className = `player-card${isActive ? ' active' : ''}`;

      const teamBadge = state.mode === 'team'
        ? `<span class="mini-badge ${player.team === 0 ? 'team-a' : 'team-b'}">Team ${player.team === 0 ? 'A' : 'B'}</span>`
        : '';

      const statusBadge = player.exited
        ? `<span class="mini-badge exited">Exited</span>`
        : player.allFinished()
          ? `<span class="mini-badge done">All Home!</span>`
          : player.hasOpened
            ? `<span class="mini-badge opened">Opened</span>`
            : `<span class="mini-badge locked">Need 4 or 8</span>`;

      const canExit = state.mode === 'ffa' && !player.isAI && !player.exited && state.phase !== 'gameover' && state.phase !== 'setup';
      const exitBtnHtml = canExit
        ? `<button type="button" class="btn-player-exit" data-exit-player="${player.id}" title="Exit this match">Exit</button>`
        : '';

      const pipsHtml = player.pieces
        .map(pc => `<span class="pip ${pc.type === 'parent' ? 'parent' : ''} ${pc.finished ? 'home' : ''}" title="${pc.type === 'parent' ? 'Parent' : 'Child ' + pc.label}${pc.finished ? ' (Home)' : ''}"></span>`)
        .join('');

      card.innerHTML = `
        <div class="pc-top">
          <div class="pc-name-wrap">
            <span class="pc-swatch"></span>
            <span class="pc-name">${escapeHtml(player.name)} (${escapeHtml(player.seat)})</span>
          </div>
          <div style="display:flex;align-items:center;gap:5px;">
            ${exitBtnHtml}
            <span class="pc-role">${player.isAI ? 'Bot' : 'Human'}</span>
          </div>
        </div>
        <div class="pc-badges">${teamBadge}${statusBadge}</div>
        <div class="pc-pieces-row">
          <div class="pc-pips">${pipsHtml}</div>
          <span><b>${player.finishedCount()}/4</b> Home</span>
        </div>
      `;

      const exitBtn = card.querySelector('[data-exit-player]');
      if (exitBtn) {
        exitBtn.addEventListener('click', () => exitHumanPlayer(player.id));
      }
    }
  }

  function renderTeamSummary() {
    if (state.mode !== 'team') {
      teamSummaryEl.hidden = true;
      return;
    }
    teamSummaryEl.hidden = false;
    const teamA = state.players.filter(p => p && p.team === 0).reduce((s, p) => s + p.finishedCount(), 0);
    const teamB = state.players.filter(p => p && p.team === 1).reduce((s, p) => s + p.finishedCount(), 0);

    teamSummaryEl.innerHTML = `
      <h3>Team Scoreboard</h3>
      <div>
        <div class="team-bar-row"><span>Red &amp; Green (A)</span><span>${teamA}/8</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${(teamA / 8) * 100}%; background: linear-gradient(90deg, #dc3545, #16a34a);"></div></div>
      </div>
      <div>
        <div class="team-bar-row"><span>Blue &amp; Yellow (B)</span><span>${teamB}/8</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${(teamB / 8) * 100}%; background: linear-gradient(90deg, #2563eb, #d9970a);"></div></div>
      </div>
    `;
  }

  function renderPathOverlay() {
    pathOverlayEl.innerHTML = '';
    const active = getActivePlayer();
    if (!state.showPath || !active) return;

    const controlled = getControlledPlayer(active);
    const path = PLAYER_PATHS[controlled.id];
    const points = path.map(([r, c]) => `${c * 100 + 50},${r * 100 + 50}`).join(' ');

    const ns = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(ns, 'defs');
    const marker = document.createElementNS(ns, 'marker');
    marker.setAttribute('id', 'arrowhead');
    marker.setAttribute('markerWidth', '7');
    marker.setAttribute('markerHeight', '7');
    marker.setAttribute('refX', '4.5');
    marker.setAttribute('refY', '3.5');
    marker.setAttribute('orient', 'auto');
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', '0 0, 7 3.5, 0 7');
    poly.setAttribute('fill', controlled.color);
    marker.appendChild(poly);
    defs.appendChild(marker);
    pathOverlayEl.appendChild(defs);

    const polyline = document.createElementNS(ns, 'polyline');
    polyline.setAttribute('points', points);
    polyline.setAttribute('fill', 'none');
    polyline.setAttribute('stroke', controlled.color);
    polyline.setAttribute('stroke-width', '5');
    polyline.setAttribute('stroke-opacity', '0.45');
    polyline.setAttribute('stroke-linecap', 'round');
    polyline.setAttribute('stroke-linejoin', 'round');
    polyline.setAttribute('stroke-dasharray', '10 7');
    polyline.setAttribute('marker-end', 'url(#arrowhead)');
    pathOverlayEl.appendChild(polyline);
  }

  // Offset patterns (in % of the full board, where each cell is 20% wide)
  // so multiple coins sharing a square stay neatly arranged & clickable
  function getStackOffsets(count) {
    if (count === 1) return [[0, 0]];
    if (count === 2) return [[-3.8, 0], [3.8, 0]];
    if (count === 3) return [[0, -3.6], [-3.8, 3.1], [3.8, 3.1]];
    if (count === 4) return [[0, -4.4], [-4.4, 0], [4.4, 0], [0, 4.4]];
    const offsets = [];
    const radius = count <= 6 ? 5.2 : 6.0;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      offsets.push([+(Math.cos(angle) * radius).toFixed(2), +(Math.sin(angle) * radius).toFixed(2)]);
    }
    return offsets;
  }

  function renderPieces() {
    const groups = new Map();
    for (const pc of getAllPieces()) {
      const key = coordKey(getPieceCoord(pc));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(pc);
    }

    const movableMap = new Map();
    if (state.phase === 'await_move') {
      const active = getActivePlayer();
      if (active && !active.isAI) {
        for (const m of state.validMoves) {
          movableMap.set(m.piece.id, m);
        }
      }
    }

    // Reuse existing piece DOM elements for smooth left/top step animations
    const activeIds = new Set();

    for (const [key, list] of groups.entries()) {
      const [r, c] = key.split(',').map(Number);
      const centerX = (c + 0.5) * 20; // % of board
      const centerY = (r + 0.5) * 20;
      const offsets = getStackOffsets(list.length);

      // Sort so parents render cleanly alongside children
      list.sort((a, b) => (a.owner - b.owner) || (a.type === 'parent' ? -1 : 1));

      list.forEach((pc, idx) => {
        activeIds.add(pc.id);
        let el = document.getElementById(`coin-${pc.id}`);
        const ownerObj = state.players[pc.owner];
        const entity = ownerObj ? findPieceEntity(ownerObj.pieceType) : { icon: '' };
        const shapeClass = entity.shape === 'gift' ? 'shape-gift' : 'shape-classic';
        const hasEntityClass = entity.icon ? 'has-entity' : '';
        if (!el) {
          el = document.createElement('button');
          el.type = 'button';
          el.id = `coin-${pc.id}`;
          el.className = `piece p${pc.owner} ${pc.type} ${shapeClass} ${hasEntityClass}`.trim();

          el.addEventListener('click', () => {
            const move = state.validMoves.find(m => m.piece.id === pc.id);
            const active = getActivePlayer();
            if (move && state.phase === 'await_move' && active && !active.isAI) {
              executeMove(move);
            }
          });

          el.addEventListener('mouseenter', () => {
            if (state.validMoves.some(m => m.piece.id === pc.id)) {
              state.hoveredPieceId = pc.id;
              renderHighlights();
            }
          });

          el.addEventListener('mouseleave', () => {
            if (state.hoveredPieceId === pc.id) {
              state.hoveredPieceId = null;
              renderHighlights();
            }
          });

          piecesLayerEl.appendChild(el);
        }

        // Completely replace piece visual with the selected entity icon (+ corner 1/2/3/★ badge)
        const expectedMarkup = entity.icon
          ? `<span class="entity-main">${entity.icon}</span><span class="piece-badge">${pc.label}</span>`
          : `<span class="piece-glyph">${pc.label}</span>`;
        if (el.dataset.markup !== expectedMarkup) {
          el.innerHTML = expectedMarkup;
          el.dataset.markup = expectedMarkup;
        }

        const [ox, oy] = offsets[idx];
        const scale = list.length >= 5 ? 0.72 : list.length >= 4 ? 0.86 : 1;
        el.style.left = `${centerX + ox}%`;
        el.style.top = `${centerY + oy}%`;
        el.style.setProperty('--piece-scale', scale);

        const move = movableMap.get(pc.id);
        const held = isPieceCaptured(pc);
        el.className = `piece p${pc.owner} ${pc.type} ${shapeClass}${hasEntityClass ? ' ' + hasEntityClass : ''}${held ? ' captured-held' : ''}${move ? ' movable' : ''}${pc.finished ? ' finished' : ''}`;
        if (entity.icon) {
          el.setAttribute('data-entity', entity.icon);
        } else {
          el.removeAttribute('data-entity');
        }

        const roleText = pc.type === 'parent' ? 'Parent (moves val÷2, kills Parent)' : `Child ${pc.label} (kills Child)`;
        const heldText = held
          ? ` — HELD by ${SEAT_META[pc.capturedBy].name} (${pc.type === 'parent' ? 'needs 8 + even combo' : 'needs Chamma 4'})`
          : '';
        el.title = move
          ? (move.isRescue
            ? `${SEAT_META[pc.owner].name} ${roleText} → CLAIM back to start!`
            : `${SEAT_META[pc.owner].name} ${roleText} → move ${move.steps} step(s)${move.captures.length ? ' & CAPTURE!' : ''}`)
          : `${SEAT_META[pc.owner].name} ${roleText}${heldText}`;
      });
    }

    // Remove coins from previous match if any
    Array.from(piecesLayerEl.children).forEach(child => {
      const id = child.id.replace(/^coin-/, '');
      if (!activeIds.has(id)) child.remove();
    });
  }

  function renderHighlights() {
    Object.values(cellEls).forEach(c => {
      c.classList.remove('target-highlight', 'kill-highlight');
    });

    if (state.phase !== 'await_move' || !state.showMoves) return;
    const hoveredMove = state.validMoves.find(m => m.piece.id === state.hoveredPieceId);
    const listToShow = hoveredMove ? [hoveredMove] : state.validMoves;

    for (const move of listToShow) {
      const cell = cellEls[coordKey(move.targetCoord)];
      if (!cell) continue;
      if (move.captures.length > 0) {
        cell.classList.add('kill-highlight');
      } else {
        cell.classList.add('target-highlight');
      }
    }
  }

  // ---- Event Wiring ----
  // Roll is triggered from each player's compact square ★ Roll Pod button

  document.getElementById('btn-toggle-path').addEventListener('click', (e) => {
    state.showPath = !state.showPath;
    e.currentTarget.classList.toggle('active', state.showPath);
    renderPathOverlay();
  });

  document.getElementById('btn-sound').addEventListener('click', () => {
    const isMuted = SoundFX.toggleMute();
    document.getElementById('sound-icon').textContent = isMuted ? '🔇' : '🔊';
  });

  function renderRulesMiniBoard() {
    const el = document.getElementById('rules-mini-board');
    if (!el || el.childElementCount > 0) return;
    const labels = { '0,2': 'N', '2,4': 'E', '4,2': 'S', '2,0': 'W', '2,2': '★' };
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement('div');
        cell.className = `rmb-cell${key === '2,2' ? ' goal' : SAFE_COORDS.has(key) ? ' safe' : ''}`;
        if (labels[key]) cell.textContent = labels[key];
        el.appendChild(cell);
      }
    }
  }

  function openRulesModal() {
    renderRulesMiniBoard();
    rulesModal.hidden = false;
  }

  document.getElementById('btn-game-settings').addEventListener('click', () => {
    syncLobbyUI();
    settingsModal.hidden = false;
  });
  document.getElementById('btn-home-rules').addEventListener('click', openRulesModal);
  document.getElementById('btn-rules-tutorial').addEventListener('click', () => {
    rulesModal.hidden = true;
    openTutorial();
  });
  const logModal = document.getElementById('log-modal');
  document.getElementById('btn-open-log').addEventListener('click', () => {
    logModal.hidden = false;
  });
  document.getElementById('btn-close-log').addEventListener('click', () => {
    logModal.hidden = true;
  });
  document.getElementById('btn-close-rules').addEventListener('click', () => {
    rulesModal.hidden = true;
  });
  document.getElementById('btn-rules-ok').addEventListener('click', () => {
    rulesModal.hidden = true;
  });

  document.getElementById('btn-new-game').addEventListener('click', () => {
    clearAiTimer();
    winModal.hidden = true;
    setupModal.hidden = false;
    renderSetupSeats();
  });

  document.getElementById('btn-play-again').addEventListener('click', () => {
    winModal.hidden = true;
    setupModal.hidden = false;
    renderSetupSeats();
  });

  // ---- Screen Navigation & Auth / Lobby Wiring ----
  function clearAllVisualEffects() {
    const classes = [
      'skin-board-xmas', 'skin-board-diwali', 'skin-board-halloween', 'skin-board-galaxy', 'skin-board-royal',
      'skin-coins-xmas', 'skin-coins-diwali', 'skin-coins-halloween', 'skin-coins-galaxy', 'skin-coins-royal',
      'skin-tokens-xmas', 'skin-tokens-diwali', 'skin-tokens-halloween', 'skin-tokens-galaxy'
    ];
    classes.forEach(c => document.body.classList.remove(c));
    const snowEl = document.getElementById('snow-layer');
    if (snowEl) {
      snowEl.innerHTML = '';
      snowEl.hidden = true;
    }
    ['lobby-event-scene', 'game-event-scene', 'lobby-event-decor-desktop', 'lobby-event-decor-mobile'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.innerHTML = '';
        if (el.dataset && 'event' in el.dataset) el.dataset.event = 'classic';
      }
    });
    SoundFX.stopMusic();
  }

  function showScreen(name) {
    authScreen.hidden = name !== 'auth';
    lobbyScreen.hidden = name !== 'lobby';
    gameScreen.hidden = name !== 'game';
    if (name === 'auth') {
      clearAllVisualEffects();
    } else if (currentUser && currentUser.signedIn !== false) {
      SoundFX.setEventMusic(getActiveEventTheme());
      SoundFX.unlockMusic();
    }
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString('en-IN');
  }

  function ensureUserDefaults(user) {
    if (!user || typeof user !== 'object') return null;
    if (!Array.isArray(user.ownedSkins)) user.ownedSkins = [...DEFAULT_OWNED_SKINS];
    if (!user.equipped || typeof user.equipped !== 'object') user.equipped = { ...DEFAULT_EQUIPPED };
    if (typeof user.snowEnabled === 'boolean') snowEnabled = user.snowEnabled;
    if (!user.avatar) user.avatar = '👑';
    if (!Array.isArray(user.friends)) user.friends = [...DEFAULT_FRIENDS];
    if (typeof FriendsService !== 'undefined') FriendsService.ensureUserFriendId(user);
    if (typeof user.matches !== 'number' || !Number.isFinite(user.matches)) user.matches = 0;
    if (typeof user.wins !== 'number' || !Number.isFinite(user.wins)) user.wins = 0;
    if (typeof user.coins !== 'number' || !Number.isFinite(user.coins)) user.coins = 1000;
    if (typeof user.gems !== 'number' || !Number.isFinite(user.gems)) user.gems = 20;
    if (typeof user.signedIn !== 'boolean') user.signedIn = true;
    if (!Array.isArray(user.presets)) user.presets = [null, null];
    if (!Array.isArray(user.history)) user.history = [];
    if (typeof user.xp !== 'number' || !Number.isFinite(user.xp)) user.xp = 0;
    if (typeof user.autoMove === 'boolean') state.autoMove = user.autoMove;
    if (typeof user.reducedMotion === 'boolean') state.reducedMotion = user.reducedMotion;
    if (typeof user.hapticsEnabled === 'boolean') state.hapticsEnabled = user.hapticsEnabled;
    if (typeof user.colorblindMode === 'boolean') state.colorblindMode = user.colorblindMode;
    ensureDailyMissions(user);
    // Migrate legacy permanent boolean dailyClaimed -> date string (resets automatically next day!)
    if (!user.dailyClaimDate && user.dailyClaimed === true) {
      user.dailyClaimDate = todayDateKey();
    }
    delete user.dailyClaimed;
    // Preserve all existing ownership & balances — NO automatic full-pack grants!
    return user;
  }

  function applyEquippedSkins() {
    const eq = (currentUser && currentUser.equipped) || DEFAULT_EQUIPPED;
    const classes = [
      'skin-board-xmas', 'skin-board-diwali', 'skin-board-halloween', 'skin-board-galaxy', 'skin-board-royal',
      'skin-coins-xmas', 'skin-coins-diwali', 'skin-coins-halloween', 'skin-coins-galaxy', 'skin-coins-royal',
      'skin-tokens-xmas', 'skin-tokens-diwali', 'skin-tokens-halloween', 'skin-tokens-galaxy'
    ];
    classes.forEach(c => document.body.classList.remove(c));
    if (eq.board && eq.board !== 'board-classic') document.body.classList.add(`skin-${eq.board}`);
    if (eq.coins && eq.coins !== 'coins-classic') document.body.classList.add(`skin-${eq.coins}`);
    if (eq.tokens && eq.tokens !== 'tokens-classic') document.body.classList.add(`skin-${eq.tokens}`);
  }

  function getActiveEventTheme() {
    const eq = (currentUser && currentUser.equipped) || DEFAULT_EQUIPPED;
    return getSkinEventKey(eq.board) || 'classic';
  }

  const EVENT_DECOR_ART = {
    xmas: {
      glyphs: ['❄', '❅', '•', '✻'],
      left: `<svg viewBox="0 0 156 165" xmlns="http://www.w3.org/2000/svg"><ellipse cx="78" cy="152" rx="60" ry="7" fill="rgba(15, 42, 74, 0.14)"/><rect x="55" y="128" width="18" height="24" rx="3" fill="#6b3e1f"/><polygon points="64,60 16,132 112,132" fill="#14532d" stroke="#0d3b1f" stroke-width="2" stroke-linejoin="round"/><polygon points="64,36 24,98 104,98" fill="#166534" stroke="#0d3b1f" stroke-width="2" stroke-linejoin="round"/><polygon points="64,14 34,66 94,66" fill="#15803d" stroke="#0d3b1f" stroke-width="2" stroke-linejoin="round"/><path d="M46 46 Q64 55 82 46" fill="none" stroke="#f0f9ff" stroke-width="4" stroke-linecap="round"/><path d="M34 80 Q64 90 94 80" fill="none" stroke="#f0f9ff" stroke-width="4.5" stroke-linecap="round"/><path d="M24 114 Q64 126 104 114" fill="none" stroke="#f0f9ff" stroke-width="5" stroke-linecap="round"/><circle cx="52" cy="54" r="4" fill="#ef4444"/><circle cx="74" cy="52" r="4" fill="#fde047"/><circle cx="40" cy="86" r="4.5" fill="#38bdf8"/><circle cx="64" cy="80" r="4.5" fill="#ef4444"/><circle cx="84" cy="86" r="4.5" fill="#fde047"/><circle cx="32" cy="118" r="5" fill="#fde047"/><circle cx="56" cy="110" r="5" fill="#f472b6"/><circle cx="76" cy="116" r="5" fill="#38bdf8"/><circle cx="94" cy="118" r="5" fill="#ef4444"/><text x="64" y="22" text-anchor="middle" font-size="24" fill="#fde047">★</text><g transform="translate(86, 122)"><rect x="0" y="6" width="28" height="24" rx="3" fill="#dc2626" stroke="rgba(127,29,29,0.45)" stroke-width="1"/><rect x="11.5" y="6" width="5" height="24" fill="#fde047"/><rect x="0" y="15.5" width="28" height="5" fill="#fde047"/><rect x="30" y="1" width="22" height="29" rx="3" fill="#f59e0b" stroke="rgba(120,53,15,0.4)" stroke-width="1"/><rect x="38.5" y="1" width="5" height="29" fill="#dc2626"/><rect x="30" y="13" width="22" height="4.5" fill="#dc2626"/></g><g transform="translate(14, 130)"><rect x="0" y="2" width="24" height="20" rx="3" fill="#16a34a" stroke="rgba(20,83,45,0.45)" stroke-width="1"/><rect x="9.5" y="2" width="5" height="20" fill="#fde047"/></g></svg>`,
      right: `<svg viewBox="0 0 132 165" xmlns="http://www.w3.org/2000/svg"><ellipse cx="66" cy="152" rx="40" ry="6.5" fill="rgba(15, 42, 74, 0.14)"/><circle cx="66" cy="122" r="30" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><circle cx="66" cy="84" r="22" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><circle cx="66" cy="52" r="17" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/><path d="M44 82 L18 66 M26 71 L21 59" stroke="#6b3e1f" stroke-width="3.5" stroke-linecap="round"/><path d="M88 82 L114 66 M106 71 L111 59" stroke="#6b3e1f" stroke-width="3.5" stroke-linecap="round"/><circle cx="66" cy="78" r="3" fill="#1e293b"/><circle cx="66" cy="90" r="3" fill="#1e293b"/><circle cx="66" cy="116" r="3.2" fill="#1e293b"/><circle cx="66" cy="128" r="3.2" fill="#1e293b"/><path d="M49 66 Q66 74 83 66" fill="none" stroke="#dc2626" stroke-width="7" stroke-linecap="round"/><rect x="70" y="66" width="9" height="23" rx="4" fill="#dc2626" transform="rotate(10 74 66)"/><circle cx="60" cy="48" r="2.2" fill="#0f172a"/><circle cx="72" cy="48" r="2.2" fill="#0f172a"/><polygon points="66,52 83,55 66,58" fill="#f97316"/><path d="M59 60 Q66 65 73 60" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/><rect x="48" y="34" width="36" height="5" rx="2.5" fill="#1e293b"/><rect x="54" y="15" width="24" height="21" rx="3" fill="#1e293b"/><rect x="54" y="30" width="24" height="4.5" fill="#dc2626"/></svg>`
    },
    diwali: {
      glyphs: ['✨', '✦', '✺', '•'],
      left: `<span class="event-decor-emoji">🪔</span>`,
      right: `<svg viewBox="0 0 140 160" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="dwBurstGlow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fde047" stop-opacity="0.65"/><stop offset="55%" stop-color="#f97316" stop-opacity="0.22"/><stop offset="100%" stop-color="#f97316" stop-opacity="0"/></radialGradient></defs><circle cx="70" cy="80" r="64" fill="url(#dwBurstGlow)"/><g stroke-linecap="round" fill="none"><line x1="70" y1="80" x2="70" y2="20" stroke="#fde047" stroke-width="3.5" stroke-dasharray="10 7"/><line x1="70" y1="80" x2="108" y2="34" stroke="#f97316" stroke-width="3" stroke-dasharray="9 6"/><line x1="70" y1="80" x2="128" y2="74" stroke="#f472b6" stroke-width="3.5" stroke-dasharray="10 7"/><line x1="70" y1="80" x2="112" y2="120" stroke="#fde047" stroke-width="3" stroke-dasharray="9 6"/><line x1="70" y1="80" x2="70" y2="138" stroke="#38bdf8" stroke-width="3" stroke-dasharray="10 7"/><line x1="70" y1="80" x2="30" y2="122" stroke="#f97316" stroke-width="3" stroke-dasharray="9 6"/><line x1="70" y1="80" x2="12" y2="74" stroke="#fde047" stroke-width="3.5" stroke-dasharray="10 7"/><line x1="70" y1="80" x2="32" y2="34" stroke="#f472b6" stroke-width="3" stroke-dasharray="9 6"/></g><g fill="#fef08a"><circle cx="70" cy="80" r="6"/><circle cx="70" cy="14" r="3.5"/><circle cx="113" cy="28" r="3"/><circle cx="133" cy="74" r="3.5"/><circle cx="116" cy="126" r="3"/><circle cx="70" cy="144" r="3.2"/><circle cx="25" cy="128" r="3"/><circle cx="7" cy="74" r="3.5"/><circle cx="27" cy="28" r="3"/><circle cx="94" cy="52" r="2.2" fill="#f472b6"/><circle cx="46" cy="52" r="2.2" fill="#38bdf8"/><circle cx="96" cy="106" r="2.2" fill="#fde047"/><circle cx="44" cy="106" r="2.2" fill="#f97316"/></g></svg>`
    },
    halloween: {
      glyphs: ['🍂', '✦', '🦇', '•'],
      left: `<span class="event-decor-emoji">🎃</span>`,
      right: `<span class="event-decor-emoji">👻</span>`
    },
    galaxy: {
      glyphs: ['✦', '★', '•', '✧'],
      left: `<span class="event-decor-emoji">🪐</span>`,
      right: `<span class="event-decor-emoji">🚀</span>`
    },
    royal: {
      glyphs: ['♦', '✦', '✧', '•'],
      left: `<span class="event-decor-emoji">👑</span>`,
      right: `<span class="event-decor-emoji">💎</span>`
    },
    classic: {
      glyphs: [],
      left: '',
      right: ''
    }
  };

  function applySnowSetting() {
    const snowEl = document.getElementById('snow-layer');
    const theme = getActiveEventTheme();
    const shouldShow = snowEnabled && theme !== 'classic';
    if (snowEl) snowEl.hidden = !shouldShow;
    const btn = document.getElementById('btn-settings-snow');
    if (btn) btn.textContent = snowEnabled ? 'On' : 'Off';
  }

  const EVENT_SCENE_SVGS = {
    xmas: `
      <svg viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="xmasSky" cx="50%" cy="22%" r="72%">
            <stop offset="0%" stop-color="#19643a"/>
            <stop offset="55%" stop-color="#0d3d23"/>
            <stop offset="100%" stop-color="#071f13"/>
          </radialGradient>
          <linearGradient id="snowHillFar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#dbeafe"/>
            <stop offset="100%" stop-color="#93c5fd"/>
          </linearGradient>
          <linearGradient id="snowHillNear" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="100%" stop-color="#dbeafe"/>
          </linearGradient>
          <radialGradient id="lampGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fde047" stop-opacity="0.72"/>
            <stop offset="45%" stop-color="#fb923c" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#fb923c" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1440" height="800" fill="url(#xmasSky)"/>
        <!-- Soft Twinkling Bokeh & Stars -->
        <g fill="#fef9c3">
          <circle class="twinkle" cx="120" cy="110" r="2.2" style="animation-delay:0s"/>
          <circle class="twinkle" cx="280" cy="180" r="1.8" style="animation-delay:.7s"/>
          <circle class="twinkle" cx="460" cy="95" r="2.5" style="animation-delay:1.2s"/>
          <circle class="twinkle" cx="690" cy="140" r="1.9" style="animation-delay:.3s"/>
          <circle class="twinkle" cx="920" cy="88" r="2.4" style="animation-delay:1.5s"/>
          <circle class="twinkle" cx="1160" cy="155" r="2.1" style="animation-delay:.9s"/>
          <circle class="twinkle" cx="1320" cy="110" r="2.6" style="animation-delay:.4s"/>
          <circle class="twinkle" cx="210" cy="310" r="1.7" style="animation-delay:1.1s"/>
          <circle class="twinkle" cx="1240" cy="295" r="1.8" style="animation-delay:.6s"/>
        </g>
        <!-- Distant Pine Forest Silhouettes -->
        <g fill="#0a2e1a" opacity="0.75">
          <polygon points="80,690 120,520 160,690"/>
          <polygon points="150,690 200,480 250,690"/>
          <polygon points="240,690 285,545 330,690"/>
          <polygon points="1110,690 1160,530 1210,690"/>
          <polygon points="1200,690 1255,470 1310,690"/>
          <polygon points="1290,690 1345,510 1400,690"/>
        </g>
        <!-- Far Snowy Hill -->
        <path d="M0,695 Q360,625 720,680 T1440,665 L1440,800 L0,800 Z" fill="url(#snowHillFar)" opacity="0.82"/>
        <!-- Wooden Fence Left & Right -->
        <g fill="#6d4425" opacity="0.82">
          <rect x="240" y="655" width="12" height="65" rx="3"/>
          <rect x="300" y="660" width="12" height="60" rx="3"/>
          <rect x="360" y="666" width="12" height="54" rx="3"/>
          <rect x="225" y="674" width="165" height="9" rx="3"/>
          <rect x="225" y="696" width="165" height="9" rx="3"/>
          <rect x="1050" y="664" width="12" height="56" rx="3"/>
          <rect x="1110" y="658" width="12" height="62" rx="3"/>
          <rect x="1170" y="652" width="12" height="68" rx="3"/>
          <rect x="1038" y="672" width="162" height="9" rx="3"/>
          <rect x="1038" y="694" width="162" height="9" rx="3"/>
        </g>
        <!-- Warm Glowing Lamp Post -->
        <circle cx="1165" cy="610" r="85" fill="url(#lampGlow)"/>
        <rect x="1161" y="618" width="8" height="106" fill="#1e293b"/>
        <path d="M1152,618 L1178,618 L1174,598 L1156,598 Z" fill="#fef08a" stroke="#1e293b" stroke-width="2.5"/>
        <polygon points="1149,598 1181,598 1165,586" fill="#1e293b"/>
        <!-- Foreground Even Snowy Ground Baseline (aligned with tree & snowman bases) -->
        <path d="M0,712 Q360,704 720,714 T1440,708 L1440,800 L0,800 Z" fill="url(#snowHillNear)"/>
      </svg>
    `,
    diwali: `
      <svg viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="diwaliSky" cx="50%" cy="20%" r="72%">
            <stop offset="0%" stop-color="#9333ea"/>
            <stop offset="55%" stop-color="#581c87"/>
            <stop offset="100%" stop-color="#22083d"/>
          </radialGradient>
          <radialGradient id="diwaliGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fde047" stop-opacity="0.5"/>
            <stop offset="100%" stop-color="#f97316" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1440" height="800" fill="url(#diwaliSky)"/>
        <circle cx="240" cy="190" r="140" fill="url(#diwaliGlow)"/>
        <circle cx="1200" cy="210" r="160" fill="url(#diwaliGlow)"/>
        <path d="M0,710 Q360,665 720,705 T1440,685 L1440,800 L0,800 Z" fill="#3b0764" opacity="0.85"/>
        <g class="twinkle" fill="#fde047">
          <circle cx="240" cy="190" r="3"/><circle cx="275" cy="160" r="2.2"/><circle cx="205" cy="155" r="2.2"/>
          <circle cx="1200" cy="210" r="3.2"/><circle cx="1240" cy="175" r="2.4"/><circle cx="1165" cy="172" r="2.4"/>
        </g>
      </svg>
    `,
    halloween: `
      <svg viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="hwSky" cx="50%" cy="18%" r="72%">
            <stop offset="0%" stop-color="#6b21a8"/>
            <stop offset="55%" stop-color="#271535"/>
            <stop offset="100%" stop-color="#09090b"/>
          </radialGradient>
          <radialGradient id="hwMoonGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
          </radialGradient>
          <mask id="hwMoonMask">
            <rect width="1440" height="800" fill="black"/>
            <circle cx="1160" cy="165" r="72" fill="white"/>
            <circle cx="1192" cy="146" r="62" fill="black"/>
          </mask>
        </defs>
        <rect width="1440" height="800" fill="url(#hwSky)"/>
        <circle cx="1160" cy="165" r="130" fill="url(#hwMoonGlow)"/>
        <circle cx="1160" cy="165" r="72" fill="#fef08a" opacity="0.92" mask="url(#hwMoonMask)"/>
        <path d="M0,700 Q340,640 720,695 T1440,670 L1440,800 L0,800 Z" fill="#18181b"/>
      </svg>
    `,
    galaxy: `
      <svg viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="gxSky" cx="50%" cy="22%" r="75%">
            <stop offset="0%" stop-color="#1d4ed8"/>
            <stop offset="48%" stop-color="#1e1b4b"/>
            <stop offset="100%" stop-color="#020617"/>
          </radialGradient>
          <radialGradient id="nebulaCyan" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#22d3ee" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="nebulaPink" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#a855f7" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="#a855f7" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="1440" height="800" fill="url(#gxSky)"/>
        <circle cx="310" cy="240" r="240" fill="url(#nebulaCyan)"/>
        <circle cx="1130" cy="260" r="260" fill="url(#nebulaPink)"/>
      </svg>
    `,
    royal: `
      <svg viewBox="0 0 1440 800" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="rySky" cx="50%" cy="20%" r="72%">
            <stop offset="0%" stop-color="#047857"/>
            <stop offset="52%" stop-color="#064e3b"/>
            <stop offset="100%" stop-color="#022c22"/>
          </radialGradient>
        </defs>
        <rect width="1440" height="800" fill="url(#rySky)"/>
        <path d="M0,715 Q360,670 720,710 T1440,685 L1440,800 L0,800 Z" fill="#022c22" opacity="0.88"/>
      </svg>
    `,
    classic: ''
  };

  function initSnowLayer() {
    const snowEl = document.getElementById('snow-layer');
    if (!snowEl) return;
    const theme = getActiveEventTheme();
    const art = EVENT_DECOR_ART[theme] || EVENT_DECOR_ART.classic;

    // Update rich atmospheric SVG scene on both Lobby & Active Game Screen!
    const sceneSvg = EVENT_SCENE_SVGS[theme] || '';
    const lobbySceneEl = document.getElementById('lobby-event-scene');
    const gameSceneEl = document.getElementById('game-event-scene');
    if (lobbySceneEl) lobbySceneEl.innerHTML = sceneSvg;
    if (gameSceneEl) gameSceneEl.innerHTML = sceneSvg;

    // Update falling particles with depth & soft glow to match active event theme!
    snowEl.innerHTML = '';
    if (art.glyphs.length > 0) {
      for (let i = 0; i < 42; i++) {
        const flake = document.createElement('span');
        flake.className = `snowflake${i % 3 === 0 ? ' soft' : ''}`;
        flake.textContent = art.glyphs[i % art.glyphs.length];
        flake.style.left = `${(Math.random() * 100).toFixed(1)}%`;
        flake.style.fontSize = `${(8 + Math.random() * 14).toFixed(1)}px`;
        flake.style.animationDuration = `${(7 + Math.random() * 11).toFixed(2)}s`;
        flake.style.animationDelay = `${(-Math.random() * 14).toFixed(2)}s`;
        flake.style.setProperty('--snow-drift', `${((Math.random() - 0.5) * 110).toFixed(0)}px`);
        snowEl.appendChild(flake);
      }
    }

    // Update lobby side/mobile decorations to match active event theme!
    const decorMarkup = art.left || art.right
      ? `<div class="decor-slot decor-left">${art.left}</div><div class="decor-slot decor-right">${art.right}</div>`
      : '';
    const desktopDecorEl = document.getElementById('lobby-event-decor-desktop');
    const mobileDecorEl = document.getElementById('lobby-event-decor-mobile');
    if (desktopDecorEl) {
      desktopDecorEl.dataset.event = theme;
      desktopDecorEl.innerHTML = decorMarkup;
    }
    if (mobileDecorEl) {
      mobileDecorEl.dataset.event = theme;
      mobileDecorEl.innerHTML = decorMarkup;
    }

    applySnowSetting();
    SoundFX.setEventMusic(theme);
  }

  function renderAvatarContent(container, photoUrl, emoji) {
    if (!container) return;
    if (photoUrl) {
      container.innerHTML = `<img src="${photoUrl}" alt="Profile avatar" />`;
    } else {
      container.textContent = emoji || '👑';
    }
  }

  function syncLobbyUI() {
    if (!currentUser) return;
    ensureUserDefaults(currentUser);
    renderAvatarContent(document.getElementById('lobby-avatar'), currentUser.photoDataUrl, currentUser.avatar);
    document.getElementById('lobby-username').textContent = currentUser.name;
    document.getElementById('lobby-level').textContent = currentUser.level || 1;
    document.getElementById('lobby-gems').textContent = formatNumber(currentUser.gems);
    document.getElementById('lobby-coins').textContent = formatNumber(currentUser.coins);
    document.getElementById('settings-user-label').textContent = currentUser.name;
    document.getElementById('btn-settings-sound').textContent = SoundFX.isMuted() ? 'Off' : 'On';
    const musicBtn = document.getElementById('btn-settings-music');
    if (musicBtn) musicBtn.textContent = SoundFX.isMusicMuted() ? 'Off' : 'On';
    document.getElementById('btn-settings-path').textContent = state.showPath ? 'On' : 'Off';
    const movesBtn = document.getElementById('btn-settings-moves');
    if (movesBtn) movesBtn.textContent = state.showMoves ? 'On' : 'Off';
    const autoBtn = document.getElementById('btn-settings-automove');
    if (autoBtn) autoBtn.textContent = state.autoMove ? 'On' : 'Off';
    const motionBtn = document.getElementById('btn-settings-motion');
    if (motionBtn) motionBtn.textContent = state.reducedMotion ? 'On' : 'Off';
    const hapticBtn = document.getElementById('btn-settings-haptics');
    if (hapticBtn) hapticBtn.textContent = state.hapticsEnabled ? 'On' : 'Off';
    const cbBtn = document.getElementById('btn-settings-colorblind');
    if (cbBtn) cbBtn.textContent = state.colorblindMode ? 'On' : 'Off';
    // Temporarily paused features kept off
    document.body.classList.remove('reduced-motion', 'colorblind-mode');
    applyEquippedSkins();
    initSnowLayer();
    if (typeof syncDailyBonusButton === 'function') syncDailyBonusButton();
    renderStoreSkins();
    if (typeof FriendsService !== 'undefined') {
      FriendsService.ensureUserFriendId(currentUser);
      const myFidEl = document.getElementById('my-friend-id');
      if (myFidEl) myFidEl.textContent = currentUser.friendId;
      FriendsService.syncMyPublicProfile(currentUser);
    }
    renderFriendsList();
  }

  function populateStoreEventFilter() {
    const sel = document.getElementById('store-event-filter');
    if (!sel || sel.options.length > 1) return;
    const keys = Array.from(new Set(SKIN_CATALOG.map(s => getSkinEventKey(s.id) || 'classic')));
    const labels = { classic: 'Classic', xmas: 'Christmas', diwali: 'Diwali', halloween: 'Halloween', galaxy: 'Galaxy Neon', royal: 'Royal Palace' };
    keys.forEach(k => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = labels[k] || k;
      sel.appendChild(opt);
    });
  }

  function syncLoadoutPresetButtons() {
    if (!currentUser) return;
    ensureUserDefaults(currentUser);
    [0, 1].forEach(idx => {
      const loadBtn = document.getElementById(`btn-preset-load-${idx + 1}`);
      if (loadBtn) loadBtn.disabled = !currentUser.presets[idx];
    });
  }

  function renderStoreSkins() {
    const gridEl = document.getElementById('store-skins-grid');
    const emptyEl = document.getElementById('store-empty-state');
    const countEl = document.getElementById('store-match-count');
    if (!gridEl || !currentUser) return;
    ensureUserDefaults(currentUser);
    populateStoreEventFilter();
    syncLoadoutPresetButtons();

    // Update Christmas Bundle card with partial-ownership pricing & savings
    const bundleBtn = document.getElementById('btn-buy-xmas-bundle');
    const bundleMetaEl = document.getElementById('xmas-bundle-meta');
    const bundleSavingsEl = document.getElementById('xmas-bundle-savings');
    const bp = getChristmasBundlePricing(currentUser);
    if (bundleBtn) {
      if (bp.missingItems.length === 0) {
        bundleBtn.textContent = 'All Owned';
        bundleBtn.disabled = true;
        if (bundleMetaEl) bundleMetaEl.textContent = '4/4 owned (Board, Coins, Tokens, Sleigh)';
        if (bundleSavingsEl) bundleSavingsEl.textContent = 'Collection Complete!';
      } else {
        bundleBtn.textContent = `${formatNumber(bp.finalPrice)} 🪙`;
        bundleBtn.disabled = false;
        bundleBtn.classList.toggle('btn-insufficient', currentUser.coins < bp.finalPrice);
        if (bundleMetaEl) {
          bundleMetaEl.textContent = `${bp.ownedItems.length}/4 owned • Missing: ${bp.missingItems.map(i => i.name.replace('Christmas ', '')).join(', ')}`;
        }
        if (bundleSavingsEl) {
          bundleSavingsEl.textContent = `Retail ${formatNumber(bp.missingRetailTotal)} → Save ${formatNumber(bp.savings)} 🪙`;
        }
      }
    }

    // Dedicated Bundles Tab: show ALL event packs with auto-equip on purchase
    if (activeSkinFilter === 'bundles') {
      const q = storeSearchQuery.trim().toLowerCase();
      let filteredBundles = EVENT_BUNDLES.filter(b => {
        if (storeEventFilter !== 'all' && b.event !== storeEventFilter) return false;
        const p = getBundlePricing(b, currentUser);
        const allOwned = p.missingItems.length === 0;
        if (storeOwnedFilter === 'owned' && !allOwned) return false;
        if (storeOwnedFilter === 'unowned' && allOwned) return false;
        if (q) {
          const hay = `${b.name} ${b.event} ${p.items.map(i => i.name).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (storeSortMode === 'price-asc') {
        filteredBundles = [...filteredBundles].sort((a, b) => getBundlePricing(a, currentUser).finalPrice - getBundlePricing(b, currentUser).finalPrice);
      } else if (storeSortMode === 'price-desc') {
        filteredBundles = [...filteredBundles].sort((a, b) => getBundlePricing(b, currentUser).finalPrice - getBundlePricing(a, currentUser).finalPrice);
      }
      if (countEl) countEl.textContent = `(${filteredBundles.length} ${filteredBundles.length === 1 ? 'bundle' : 'bundles'})`;
      if (emptyEl) emptyEl.hidden = filteredBundles.length > 0;
      gridEl.classList.add('bundles-view');
      gridEl.innerHTML = filteredBundles.map(b => {
        const p = getBundlePricing(b, currentUser);
        const canAfford = currentUser.coins >= p.finalPrice;
        const itemsListHtml = p.items.map(it => {
          const own = currentUser.ownedSkins.includes(it.id);
          return `<span class="bundle-chip${own ? ' owned' : ''}">${it.icon} ${escapeHtml(it.name.replace(/^(Christmas|Diwali|Halloween|Galaxy|Royal)\s+/i, ''))}${own ? ' ✓' : ''}</span>`;
        }).join('');
        let actionHtml;
        if (p.missingItems.length === 0) {
          actionHtml = p.allEquipped
            ? `<button type="button" class="lk-btn-outline-sm" disabled>All Equipped</button>`
            : `<button type="button" class="lk-btn-gold-sm" data-equip-bundle="${escapeHtml(b.id)}">Equip All</button>`;
        } else {
          actionHtml = `<button type="button" class="lk-btn-gold-sm${canAfford ? '' : ' btn-insufficient'}" data-buy-bundle="${escapeHtml(b.id)}">${formatNumber(p.finalPrice)} 🪙</button>`;
        }
        return `
          <div class="store-item event-bundle-card${p.allEquipped ? ' equipped' : ''}">
            <span class="skin-badge">${escapeHtml(b.event.toUpperCase())}</span>
            <span class="store-ico">${b.icon}</span>
            <strong>${escapeHtml(b.name)}</strong>
            <div class="bundle-chips">${itemsListHtml}</div>
            <span class="bundle-savings">${p.missingItems.length === 0 ? `${p.ownedItems.length}/${p.items.length} owned` : `Retail ${formatNumber(p.missingRetailTotal)} → Save ${formatNumber(p.savings)} 🪙`}</span>
            <div class="preview-btn-row">${actionHtml}</div>
          </div>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-buy-bundle]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          const b = EVENT_BUNDLES.find(x => x.id === btn.dataset.buyBundle);
          if (!b) return;
          const p = getBundlePricing(b, currentUser);
          if (p.missingItems.length === 0) {
            equipBundleItems(b);
            saveUser();
            showStoreToast(`Equipped all items from ${b.name}!`);
            syncLobbyUI();
            return;
          }
          if (currentUser.coins < p.finalPrice) {
            showStoreToast(`Not enough coins! Need ${formatNumber(p.finalPrice - currentUser.coins)} more coins for ${b.name}.`, true);
            return;
          }
          btn.disabled = true;
          currentUser.coins -= p.finalPrice;
          p.missingItems.forEach(item => {
            if (!currentUser.ownedSkins.includes(item.id)) currentUser.ownedSkins.push(item.id);
          });
          // Automatically equip ALL items available in this bundle!
          equipBundleItems(b);
          SoundFX.buy();
          saveUser();
          showStoreToast(`Purchased & equipped all items in ${b.name}!`);
          syncLobbyUI();
        });
      });

      gridEl.querySelectorAll('[data-equip-bundle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const b = EVENT_BUNDLES.find(x => x.id === btn.dataset.equipBundle);
          if (!b) return;
          equipBundleItems(b);
          SoundFX.buy();
          saveUser();
          showStoreToast(`Equipped all items from ${b.name}!`);
          syncLobbyUI();
        });
      });
      return;
    }

    gridEl.classList.remove('bundles-view');
    // Apply combined filters: Category + Event + Ownership + Search + Sort
    const q = storeSearchQuery.trim().toLowerCase();
    let filtered = SKIN_CATALOG.filter(skin => {
      if (activeSkinFilter !== 'all' && skin.category !== activeSkinFilter) return false;
      const ev = getSkinEventKey(skin.id) || 'classic';
      if (storeEventFilter !== 'all' && ev !== storeEventFilter) return false;
      const owned = currentUser.ownedSkins.includes(skin.id);
      if (storeOwnedFilter === 'owned' && !owned) return false;
      if (storeOwnedFilter === 'unowned' && owned) return false;
      if (q && !`${skin.name} ${skin.desc} ${skin.badge || ''} ${ev}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (storeSortMode === 'price-asc') {
      filtered = [...filtered].sort((a, b) => a.cost - b.cost);
    } else if (storeSortMode === 'price-desc') {
      filtered = [...filtered].sort((a, b) => b.cost - a.cost);
    }

    if (countEl) countEl.textContent = `(${filtered.length} ${filtered.length === 1 ? 'item' : 'items'})`;
    if (emptyEl) emptyEl.hidden = filtered.length > 0;

    gridEl.innerHTML = filtered.map(skin => {
      const owned = currentUser.ownedSkins.includes(skin.id);
      const equipped = currentUser.equipped[skin.category] === skin.id;
      const canAfford = currentUser.coins >= skin.cost;
      const badgeHtml = skin.badge ? `<span class="skin-badge">${escapeHtml(skin.badge)}</span>` : '';
      let btnHtml;
      if (equipped) {
        btnHtml = `<button type="button" class="lk-btn-outline-sm" disabled>Equipped</button>`;
      } else if (owned) {
        btnHtml = `<button type="button" class="lk-btn-gold-sm" data-equip-skin="${escapeHtml(skin.id)}">Equip</button>`;
      } else {
        btnHtml = `<button type="button" class="lk-btn-gold-sm${canAfford ? '' : ' btn-insufficient'}" data-buy-skin="${escapeHtml(skin.id)}">${formatNumber(skin.cost)} 🪙</button>`;
      }
      return `
        <div class="store-item skin-card${equipped ? ' equipped' : ''}">
          ${badgeHtml}
          <span class="store-ico">${skin.icon}</span>
          <strong>${escapeHtml(skin.name)}</strong>
          <span>${escapeHtml(skin.desc)}</span>
          <div class="preview-btn-row">
            <button type="button" class="lk-btn-outline-sm" data-preview-skin="${escapeHtml(skin.id)}">👁</button>
            ${btnHtml}
          </div>
        </div>
      `;
    }).join('');

    gridEl.querySelectorAll('[data-preview-skin]').forEach(btn => {
      btn.addEventListener('click', () => openCosmeticPreview(btn.dataset.previewSkin));
    });

    // Individual item purchase ONLY — charges exact listed price, unlocks ONLY that item, equips ONLY its category
    gridEl.querySelectorAll('[data-buy-skin]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const skin = SKIN_CATALOG.find(s => s.id === btn.dataset.buySkin);
        if (!skin || !skin.category || currentUser.ownedSkins.includes(skin.id)) return;
        if (currentUser.coins < skin.cost) {
          showStoreToast(`Not enough coins! Need ${formatNumber(skin.cost - currentUser.coins)} more coins.`, true);
          return;
        }
        btn.disabled = true;
        currentUser.coins -= skin.cost;
        currentUser.ownedSkins.push(skin.id);
        currentUser.equipped[skin.category] = skin.id;
        SoundFX.buy();
        saveUser();
        showStoreToast(`Purchased & equipped ${skin.name}!`);
        syncLobbyUI();
      });
    });

    gridEl.querySelectorAll('[data-equip-skin]').forEach(btn => {
      btn.addEventListener('click', () => {
        const skin = SKIN_CATALOG.find(s => s.id === btn.dataset.equipSkin);
        if (!skin || !currentUser.ownedSkins.includes(skin.id)) return;
        currentUser.equipped[skin.category] = skin.id;
        SoundFX.buy();
        saveUser();
        showStoreToast(`Equipped ${skin.name}!`);
        syncLobbyUI();
      });
    });
  }

  function renderAvatarPicker() {
    const pickerEl = document.getElementById('avatar-picker');
    if (!pickerEl) return;
    pickerEl.innerHTML = AVATARS.map(av => `
      <button type="button" class="avatar-option${!pendingProfilePhoto && av === selectedProfileAvatar ? ' selected' : ''}" data-avatar="${av}">${av}</button>
    `).join('');
    pickerEl.querySelectorAll('.avatar-option').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedProfileAvatar = btn.dataset.avatar;
        pendingProfilePhoto = null;
        document.getElementById('btn-clear-photo').hidden = true;
        renderAvatarContent(document.getElementById('profile-avatar-preview'), null, selectedProfileAvatar);
        pickerEl.querySelectorAll('.avatar-option').forEach(b => b.classList.toggle('selected', b === btn));
      });
    });
  }

  function openProfileModal() {
    if (!currentUser) return;
    ensureUserDefaults(currentUser);
    selectedProfileAvatar = currentUser.avatar || '👑';
    pendingProfilePhoto = currentUser.photoDataUrl || null;
    renderAvatarContent(document.getElementById('profile-avatar-preview'), pendingProfilePhoto, selectedProfileAvatar);
    document.getElementById('btn-clear-photo').hidden = !pendingProfilePhoto;
    document.getElementById('profile-level-badge').textContent = currentUser.level || 1;
    document.getElementById('profile-name-input').value = currentUser.name || 'Player';
    const pfid = document.getElementById('profile-friend-id');
    if (pfid) pfid.textContent = (typeof FriendsService !== 'undefined' ? FriendsService.ensureUserFriendId(currentUser) : currentUser.friendId) || 'AC------';
    document.getElementById('stat-matches').textContent = formatNumber(currentUser.matches || 0);
    document.getElementById('stat-wins').textContent = formatNumber(currentUser.wins || 0);
    document.getElementById('stat-gems').textContent = formatNumber(currentUser.gems || 0);
    document.getElementById('stat-coins').textContent = formatNumber(currentUser.coins || 0);
    const lvl = currentUser.level || 1;
    const xp = currentUser.xp || 0;
    document.getElementById('profile-title-badge').textContent = getLevelTitle(lvl);
    document.getElementById('profile-xp-text').textContent = `${xp} / 200 XP`;
    document.getElementById('profile-xp-fill').style.width = `${Math.min(100, Math.round((xp / 200) * 100))}%`;

    const achEl = document.getElementById('profile-achievements');
    if (achEl) {
      achEl.innerHTML = ACHIEVEMENTS.map(a => {
        const done = a.check(currentUser);
        return `<span class="ach-chip${done ? ' unlocked' : ''}">${done ? '✓ ' : '🔒 '}${escapeHtml(a.label)}</span>`;
      }).join('');
    }

    const histEl = document.getElementById('profile-match-history');
    if (histEl) {
      histEl.innerHTML = '';
      const hist = currentUser.history || [];
      if (!hist.length) {
        const emptyLi = document.createElement('li');
        emptyLi.textContent = 'No completed matches yet.';
        histEl.appendChild(emptyLi);
      } else {
        hist.forEach(h => {
          const li = document.createElement('li');
          if (h.won) li.classList.add('won');
          const left = document.createElement('span');
          left.textContent = `${h.won ? '🏆' : '•'} ${h.mode} — ${h.winner}`;
          const right = document.createElement('span');
          right.textContent = `${h.duration || ''} • ${h.date || ''}`;
          li.append(left, right);
          histEl.appendChild(li);
        });
      }
    }
    renderAvatarPicker();
    profileModal.hidden = false;
  }

  function showFriendsStatus(msg, isError = false) {
    const el = document.getElementById('friends-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('error', isError);
    el.hidden = false;
    clearTimeout(showFriendsStatus._t);
    showFriendsStatus._t = setTimeout(() => { el.hidden = true; }, 3400);
  }

  function openFriendProfileModal(pub) {
    if (!pub) return;
    document.getElementById('fp-avatar').textContent = pub.avatar || '👤';
    document.getElementById('fp-level').textContent = pub.level || 1;
    document.getElementById('fp-name').textContent = pub.name || 'Player';
    document.getElementById('fp-friend-id').textContent = pub.friendId || 'AC------';
    const matches = Number(pub.matches) || 0;
    const wins = Number(pub.wins) || 0;
    const winPct = matches > 0 ? Math.round((wins / matches) * 100) : 0;
    document.getElementById('fp-matches').textContent = formatNumber(matches);
    document.getElementById('fp-wins').textContent = formatNumber(wins);
    document.getElementById('fp-winrate').textContent = `${winPct}%`;
    document.getElementById('fp-title').textContent = pub.title || getLevelTitle(pub.level || 1);
    const xp = Number(pub.xp) || 0;
    document.getElementById('fp-xp-text').textContent = `${xp} / 200 XP`;
    document.getElementById('fp-xp-fill').style.width = `${Math.min(100, Math.round((xp / 200) * 100))}%`;

    const unlockedSet = new Set(pub.achievements || []);
    const achEl = document.getElementById('fp-achievements');
    const progEl = document.getElementById('fp-ach-progress');
    if (progEl) progEl.textContent = `${unlockedSet.size}/${ACHIEVEMENTS.length}`;
    if (achEl) {
      achEl.innerHTML = ACHIEVEMENTS.map(a => {
        const done = unlockedSet.has(a.id);
        return `<span class="ach-chip${done ? ' unlocked' : ''}">${done ? '✓ ' : '🔒 '}${escapeHtml(a.label)}</span>`;
      }).join('');
    }
    document.getElementById('friend-profile-modal').hidden = false;
  }

  function makeFriendRow(pub, actions = []) {
    const li = document.createElement('li');
    li.className = 'friend-row';

    const info = document.createElement('div');
    info.className = 'friend-info';
    info.style.cursor = 'pointer';
    info.addEventListener('click', () => openFriendProfileModal(pub));

    const av = document.createElement('span');
    av.className = 'lk-avatar';
    av.style.fontSize = '20px';
    av.style.width = '34px';
    av.textContent = pub.avatar || '👤';

    const textWrap = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = String(pub.name || 'Player');
    const meta = document.createElement('span');
    meta.className = 'friend-status';
    meta.textContent = `${pub.friendId} • Lv.${pub.level || 1} • ${pub.wins || 0} wins`;
    textWrap.append(strong, meta);
    info.append(av, textWrap);

    const actWrap = document.createElement('div');
    actWrap.className = 'friend-actions';
    actions.forEach(a => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = a.cls || 'lk-btn-outline-sm';
      btn.textContent = a.label;
      btn.addEventListener('click', a.onClick);
      actWrap.appendChild(btn);
    });

    li.append(info, actWrap);
    return li;
  }

  function setEmptyRow(listEl, text) {
    listEl.innerHTML = '';
    const li = document.createElement('li');
    li.className = 'friends-empty-row';
    li.textContent = text;
    listEl.appendChild(li);
  }

  async function renderFriendsList() {
    const listEl = document.getElementById('friends-list');
    const recvEl = document.getElementById('received-requests-list');
    const sentEl = document.getElementById('sent-requests-list');
    const offlineBanner = document.getElementById('friends-offline-banner');
    const modePill = document.getElementById('friends-mode-pill');
    const syncNote = document.getElementById('friends-sync-note');
    if (!listEl || !currentUser || typeof FriendsService === 'undefined') return;

    const isRemote = FriendsService.getMode() === 'remote';
    if (modePill) modePill.textContent = isRemote ? '● Cloud Synced' : 'Local Preview';
    if (syncNote) {
      syncNote.textContent = isRemote
        ? 'Connected to live cloud profiles. Clearing browser data resets guest identity.'
        : 'Local preview mode (try searching AC-7K9M2P or AC-9N2W6X). Configure Supabase for cross-device syncing. Clearing browser data resets guest identity.';
    }

    if (!navigator.onLine) {
      if (offlineBanner) offlineBanner.hidden = false;
      setEmptyRow(recvEl, 'Offline');
      setEmptyRow(sentEl, 'Offline');
      setEmptyRow(listEl, 'Connect to the internet to use Friends.');
      return;
    }
    if (offlineBanner) offlineBanner.hidden = true;

    try {
      const { friends, received, sent } = await FriendsService.getRelationships(currentUser.friendId);
      const rc = document.getElementById('received-count');
      const sc = document.getElementById('sent-count');
      const fc = document.getElementById('friends-count');
      if (rc) rc.textContent = `(${received.length})`;
      if (sc) sc.textContent = `(${sent.length})`;
      if (fc) fc.textContent = `(${friends.length})`;

      recvEl.innerHTML = '';
      if (!received.length) setEmptyRow(recvEl, 'No received requests.');
      received.forEach(r => {
        recvEl.appendChild(makeFriendRow(r.profile, [
          { label: 'Accept', cls: 'lk-btn-gold-sm', onClick: async () => { await FriendsService.acceptRequest(r.id, currentUser.friendId, r.profile.friendId); SoundFX.buy(); showFriendsStatus(`Added ${r.profile.name} as a friend!`); renderFriendsList(); } },
          { label: 'Decline', cls: 'lk-btn-outline-sm', onClick: async () => { await FriendsService.declineOrCancelRequest(r.id); showFriendsStatus('Request declined.'); renderFriendsList(); } }
        ]));
      });

      sentEl.innerHTML = '';
      if (!sent.length) setEmptyRow(sentEl, 'No sent requests.');
      sent.forEach(r => {
        sentEl.appendChild(makeFriendRow(r.profile, [
          { label: 'View', cls: 'lk-btn-outline-sm', onClick: () => openFriendProfileModal(r.profile) },
          { label: 'Cancel', cls: 'lk-btn-danger-sm', onClick: async () => { await FriendsService.declineOrCancelRequest(r.id); showFriendsStatus('Request canceled.'); renderFriendsList(); } }
        ]));
      });

      listEl.innerHTML = '';
      if (!friends.length) setEmptyRow(listEl, 'No friends yet — search a Friend ID above!');
      friends.forEach(f => {
        listEl.appendChild(makeFriendRow(f, [
          { label: 'Profile', cls: 'lk-btn-outline-sm', onClick: () => openFriendProfileModal(f) },
          { label: 'Remove', cls: 'lk-btn-danger-sm', onClick: async () => {
            if (!window.confirm(`Remove ${f.name} (${f.friendId}) from your friends list?`)) return;
            await FriendsService.removeFriend(currentUser.friendId, f.friendId);
            showFriendsStatus(`Removed ${f.name}.`);
            renderFriendsList();
          } }
        ]));
      });
    } catch (err) {
      if (err && err.message === 'OFFLINE') {
        if (offlineBanner) offlineBanner.hidden = false;
      } else {
        showFriendsStatus('Could not load friends right now.', true);
      }
    }
  }

  function genRoomCode() {
    return `AC-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  function openSetupFor(scope) {
    // Block Online route completely when ONLINE_MULTIPLAYER_ENABLED is false
    if (scope === 'online' && !ONLINE_MULTIPLAYER_ENABLED) {
      scope = 'offline';
    }
    setupConfig.playScope = scope;
    setupTitleEl.textContent = scope === 'online' ? 'Online Match' : 'Offline Match';
    setupSubtitleEl.textContent = scope === 'online'
      ? 'Play Individual or Team Up online'
      : 'Choose Individual or Team Up mode';
    onlineRoomBox.hidden = scope !== 'online';
    if (scope === 'online') {
      onlineRoomCodeEl.textContent = genRoomCode();
    }
    setupModal.hidden = false;
    renderSetupSeats();
  }

  // Password visibility toggle & strength meter
  const pwInput = document.getElementById('auth-password');
  const pwToggle = document.getElementById('btn-toggle-pw');
  const pwFill = document.getElementById('pw-strength-fill');
  const pwText = document.getElementById('pw-strength-text');
  if (pwToggle && pwInput) {
    pwToggle.addEventListener('click', () => {
      const showing = pwInput.type === 'text';
      pwInput.type = showing ? 'password' : 'text';
      pwToggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      pwToggle.textContent = showing ? '👁' : '🙈';
    });
    function validatePasswordPolicy(pw) {
      const missing = [];
      if (pw.length < 11) missing.push(`min 11 chars (${pw.length}/11)`);
      if (!/[A-Z]/.test(pw)) missing.push('1 uppercase letter');
      if (!/[a-z]/.test(pw)) missing.push('1 lowercase letter');
      if ((pw.match(/\d/g) || []).length < 2) missing.push('2 numbers');
      if (!/[^A-Za-z0-9]/.test(pw)) missing.push('1 special character');
      if (missing.length > 0) {
        return { valid: false, passed: 5 - missing.length, reason: `Needs: ${missing.join(', ')}.` };
      }
      return { valid: true, passed: 5, reason: pw.length >= 14 ? 'Strong password!' : 'Password meets all requirements!' };
    }

    function updatePasswordUI() {
      const submitBtn = document.getElementById('btn-auth-submit');
      const pw = pwInput.value;
      if (!pw) {
        pwFill.style.width = '0%';
        pwText.textContent = '';
        if (submitBtn && authMode === 'signup') submitBtn.disabled = true;
        return;
      }
      const res = validatePasswordPolicy(pw);
      if (!res.valid) {
        pwFill.style.width = `${Math.max(15, Math.round((res.passed / 5) * 80))}%`;
        pwFill.style.background = res.passed >= 3 ? '#f59e0b' : '#ef4444';
        pwText.textContent = res.reason;
        pwText.style.color = res.passed >= 3 ? '#fde68a' : '#fca5a5';
        if (submitBtn && authMode === 'signup') submitBtn.disabled = true;
      } else {
        pwFill.style.width = '100%';
        pwFill.style.background = '#22c55e';
        pwText.textContent = res.reason;
        pwText.style.color = '#86efac';
        if (submitBtn) submitBtn.disabled = false;
      }
    }

    pwInput.addEventListener('input', updatePasswordUI);
    window.__validateAshtaPassword = validatePasswordPolicy;
  }

  // Auth tabs (Sign In / Sign Up)
  let authMode = 'signin';
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      authMode = tab.dataset.authTab;
      document.getElementById('field-username-wrap').hidden = authMode !== 'signup';
      document.getElementById('btn-auth-submit').textContent = authMode === 'signup' ? 'Create Account' : 'Sign In';
      document.getElementById('auth-error').textContent = '';
      const sb = document.getElementById('btn-auth-submit');
      if (sb) {
        if (authMode === 'signup' && typeof window.__validateAshtaPassword === 'function') {
          sb.disabled = !window.__validateAshtaPassword(document.getElementById('auth-password').value).valid;
        } else {
          sb.disabled = false;
        }
      }
    });
  });

  document.getElementById('auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const rawName = document.getElementById('auth-username').value.trim();
    const errorEl = document.getElementById('auth-error');

    const cleanEmail = email.trim().toLowerCase();
    if (authMode === 'signup' && !/^[^\s@]+@gmail\.com$/i.test(cleanEmail)) {
      errorEl.textContent = 'Please register using a valid @gmail.com address.';
      return;
    }
    if (!cleanEmail) {
      errorEl.textContent = 'Enter a valid Gmail address.';
      return;
    }
    if (authMode === 'signup') {
      const pwRes = typeof window.__validateAshtaPassword === 'function'
        ? window.__validateAshtaPassword(password)
        : { valid: password.length >= 11 && !/^\d+$/.test(password) && /[a-zA-Z]/.test(password), reason: 'Password must be 11+ chars and include at least one letter.' };
      if (!pwRes.valid) {
        errorEl.textContent = pwRes.reason;
        return;
      }
    } else if (password.length < 4) {
      errorEl.textContent = 'Enter your password.';
      return;
    }

    const displayName = rawName || email.split('@')[0].slice(0, 14) || 'Player';
    const existing = ensureUserDefaults(loadUser());
    currentUser = existing ? { ...existing, name: displayName, email, signedIn: true } : {
      name: displayName,
      email,
      level: 1,
      gems: 20,
      coins: 1000,
      matches: 0,
      wins: 0,
      signedIn: true,
      friends: [...DEFAULT_FRIENDS],
      dailyClaimDate: null
    };
    saveUser();
    syncLobbyUI();
    showScreen('lobby');
  });

  document.getElementById('btn-guest-play').addEventListener('click', () => {
    const existing = ensureUserDefaults(loadUser());
    currentUser = existing ? { ...existing, signedIn: true } : {
      name: `Guest${Math.floor(100 + Math.random() * 899)}`,
      email: 'guest',
      level: 1,
      gems: 20,
      coins: 1000,
      matches: 0,
      wins: 0,
      signedIn: true,
      friends: [...DEFAULT_FRIENDS],
      dailyClaimDate: null
    };
    saveUser();
    syncLobbyUI();
    showScreen('lobby');
  });

  // Bottom Navigation (Friends / Home / Store)
  function switchLobbyTab(tabName) {
    document.querySelectorAll('.lk-nav-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.lobbyTab === tabName);
    });
    document.getElementById('tab-home').hidden = tabName !== 'home';
    document.getElementById('tab-friends').hidden = tabName !== 'friends';
    document.getElementById('tab-store').hidden = tabName !== 'store';
    if (lobbyScreen) lobbyScreen.classList.toggle('tab-is-home', tabName === 'home');
  }

  document.querySelectorAll('.lk-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchLobbyTab(btn.dataset.lobbyTab));
  });

  // Center Mode Cards: ONLY Offline & Online
  document.getElementById('btn-open-offline').addEventListener('click', () => openSetupFor('offline'));
  document.getElementById('btn-open-online').addEventListener('click', () => openSetupFor('online'));
  document.getElementById('btn-close-setup').addEventListener('click', () => { setupModal.hidden = true; });
  document.getElementById('btn-regen-room').addEventListener('click', () => {
    onlineRoomCodeEl.textContent = genRoomCode();
  });

  // Top Bar actions
  document.getElementById('btn-gems-plus').addEventListener('click', () => switchLobbyTab('store'));
  document.getElementById('btn-coins-plus').addEventListener('click', () => switchLobbyTab('store'));
  document.getElementById('btn-profile').addEventListener('click', openProfileModal);
  document.getElementById('btn-close-profile').addEventListener('click', () => { profileModal.hidden = true; });
  document.getElementById('btn-save-profile').addEventListener('click', () => {
    if (!currentUser) return;
    const newName = document.getElementById('profile-name-input').value.trim();
    if (newName) currentUser.name = newName;
    currentUser.avatar = selectedProfileAvatar;
    currentUser.photoDataUrl = pendingProfilePhoto || null;
    SoundFX.buy();
    saveUser();
    syncLobbyUI();
    profileModal.hidden = true;
  });

  // Profile photo upload (resize on offscreen canvas to fit localStorage nicely)
  const photoInputEl = document.getElementById('profile-photo-input');
  document.getElementById('btn-upload-photo').addEventListener('click', () => photoInputEl.click());
  document.getElementById('btn-clear-photo').addEventListener('click', () => {
    pendingProfilePhoto = null;
    document.getElementById('btn-clear-photo').hidden = true;
    renderAvatarContent(document.getElementById('profile-avatar-preview'), null, selectedProfileAvatar);
    renderAvatarPicker();
  });
  photoInputEl.addEventListener('change', () => {
    const file = photoInputEl.files && photoInputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        pendingProfilePhoto = canvas.toDataURL('image/jpeg', 0.85);
        renderAvatarContent(document.getElementById('profile-avatar-preview'), pendingProfilePhoto, selectedProfileAvatar);
        document.getElementById('btn-clear-photo').hidden = false;
        renderAvatarPicker();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    photoInputEl.value = '';
  });

  document.getElementById('btn-settings-snow').addEventListener('click', () => {
    snowEnabled = !snowEnabled;
    if (currentUser) {
      currentUser.snowEnabled = snowEnabled;
      saveUser();
    }
    applySnowSetting();
    SoundFX.setEventMusic(getActiveEventTheme());
  });

  // Christmas Bundle purchase — charges discounted price for MISSING items only!
  // Formula: round(bundlePrice * missingItemsRetailTotal / fullRetailTotal)
  document.getElementById('btn-buy-xmas-bundle').addEventListener('click', () => {
    if (!currentUser) return;
    ensureUserDefaults(currentUser);
    const bp = getChristmasBundlePricing(currentUser);
    if (bp.missingItems.length === 0) {
      showStoreToast('You already own all items in the Christmas Bundle!');
      return;
    }
    if (currentUser.coins < bp.finalPrice) {
      showStoreToast(`Not enough coins! Need ${formatNumber(bp.finalPrice - currentUser.coins)} more coins for the bundle.`, true);
      return;
    }
    currentUser.coins -= bp.finalPrice;
    bp.missingItems.forEach(item => {
      if (!currentUser.ownedSkins.includes(item.id)) currentUser.ownedSkins.push(item.id);
    });
    equipBundleItems(CHRISTMAS_BUNDLE);
    SoundFX.buy();
    saveUser();
    showStoreToast(`Unlocked & equipped ${CHRISTMAS_BUNDLE.name} (saved ${formatNumber(bp.savings)} 🪙)!`);
    syncLobbyUI();
  });

  // Store filter, sort, search & clear handlers
  document.getElementById('store-event-filter').addEventListener('change', (e) => {
    storeEventFilter = e.target.value;
    renderStoreSkins();
  });
  document.getElementById('store-owned-filter').addEventListener('change', (e) => {
    storeOwnedFilter = e.target.value;
    renderStoreSkins();
  });
  document.getElementById('store-sort-select').addEventListener('change', (e) => {
    storeSortMode = e.target.value;
    renderStoreSkins();
  });
  document.getElementById('store-search-input').addEventListener('input', (e) => {
    storeSearchQuery = e.target.value;
    renderStoreSkins();
  });
  document.getElementById('btn-clear-store-filters').addEventListener('click', () => {
    activeSkinFilter = 'board';
    storeEventFilter = 'all';
    storeOwnedFilter = 'all';
    storeSortMode = 'default';
    storeSearchQuery = '';
    document.querySelectorAll('#skin-filter-tabs .skin-filter-btn').forEach(b => b.classList.toggle('active', b.dataset.skinFilter === 'board'));
    document.getElementById('store-event-filter').value = 'all';
    document.getElementById('store-owned-filter').value = 'all';
    document.getElementById('store-sort-select').value = 'default';
    document.getElementById('store-search-input').value = '';
    renderStoreSkins();
  });

  // Saved Loadout Presets (owned items only) + Match Theme
  [0, 1].forEach(idx => {
    document.getElementById(`btn-preset-save-${idx + 1}`).addEventListener('click', () => {
      if (!currentUser) return;
      ensureUserDefaults(currentUser);
      currentUser.presets[idx] = { ...currentUser.equipped };
      saveUser();
      syncLoadoutPresetButtons();
      showStoreToast(`Saved current loadout to Preset ${idx + 1}!`);
    });
    document.getElementById(`btn-preset-load-${idx + 1}`).addEventListener('click', () => {
      if (!currentUser || !currentUser.presets[idx]) return;
      const preset = currentUser.presets[idx];
      Object.keys(DEFAULT_EQUIPPED).forEach(cat => {
        if (preset[cat] && currentUser.ownedSkins.includes(preset[cat])) {
          currentUser.equipped[cat] = preset[cat];
        }
      });
      SoundFX.buy();
      saveUser();
      syncLobbyUI();
      showStoreToast(`Loaded Preset ${idx + 1}!`);
    });
  });

  document.getElementById('btn-match-owned-theme').addEventListener('click', () => {
    if (!currentUser) return;
    const ev = getActiveEventTheme();
    const pack = EVENT_PACKS[ev];
    if (!pack) {
      currentUser.equipped = { ...DEFAULT_EQUIPPED };
    } else {
      ['board', 'coins', 'tokens', 'drop'].forEach(cat => {
        if (pack[cat] && currentUser.ownedSkins.includes(pack[cat])) {
          currentUser.equipped[cat] = pack[cat];
        }
      });
    }
    SoundFX.buy();
    saveUser();
    syncLobbyUI();
    showStoreToast(`Matched owned items for ${ev === 'classic' ? 'Classic' : ev.toUpperCase()} theme!`);
  });

  document.getElementById('btn-lobby-settings').addEventListener('click', () => {
    syncLobbyUI();
    settingsModal.hidden = false;
  });
  document.getElementById('btn-close-settings').addEventListener('click', () => { settingsModal.hidden = true; });
  document.getElementById('btn-settings-path').addEventListener('click', (e) => {
    state.showPath = !state.showPath;
    e.currentTarget.textContent = state.showPath ? 'On' : 'Off';
    const pathBtn = document.getElementById('btn-toggle-path');
    if (pathBtn) pathBtn.classList.toggle('active', state.showPath);
    renderPathOverlay();
  });
  document.getElementById('btn-settings-moves').addEventListener('click', (e) => {
    state.showMoves = !state.showMoves;
    e.currentTarget.textContent = state.showMoves ? 'On' : 'Off';
    renderHighlights();
  });
  document.getElementById('btn-settings-automove').addEventListener('click', (e) => {
    state.autoMove = !state.autoMove;
    e.currentTarget.textContent = state.autoMove ? 'On' : 'Off';
    if (currentUser) { currentUser.autoMove = state.autoMove; saveUser(); }
  });
  document.getElementById('btn-settings-motion').addEventListener('click', (e) => {
    state.reducedMotion = !state.reducedMotion;
    e.currentTarget.textContent = state.reducedMotion ? 'On' : 'Off';
    document.body.classList.toggle('reduced-motion', state.reducedMotion);
    if (currentUser) { currentUser.reducedMotion = state.reducedMotion; saveUser(); }
  });
  document.getElementById('btn-settings-haptics').addEventListener('click', (e) => {
    state.hapticsEnabled = !state.hapticsEnabled;
    e.currentTarget.textContent = state.hapticsEnabled ? 'On' : 'Off';
    if (currentUser) { currentUser.hapticsEnabled = state.hapticsEnabled; saveUser(); }
    if (state.hapticsEnabled) haptic(20);
  });
  document.getElementById('btn-settings-colorblind').addEventListener('click', (e) => {
    state.colorblindMode = !state.colorblindMode;
    e.currentTarget.textContent = state.colorblindMode ? 'On' : 'Off';
    document.body.classList.toggle('colorblind-mode', state.colorblindMode);
    if (currentUser) { currentUser.colorblindMode = state.colorblindMode; saveUser(); }
  });

  // Bot difficulty selector
  document.querySelectorAll('#bot-difficulty-selector .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#bot-difficulty-selector .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setupConfig.botDifficulty = btn.dataset.diff;
    });
  });

  // Quick Play (instant 2P Offline vs Tactical Bot)
  document.getElementById('btn-quick-play').addEventListener('click', () => {
    setupConfig.playScope = 'offline';
    setupConfig.mode = 'ffa';
    setupConfig.playerCount = 2;
    setupConfig.seats = ['human', 'off', 'ai', 'off'];
    setupConfig.botDifficulty = 'tactical';
    if (currentUser && currentUser.name) setupConfig.names[0] = currentUser.name;
    setupConfig.names[2] = 'Royal Bot';
    matchSubtitleEl.textContent = 'Offline • Quick 2P';
    showScreen('game');
    startNewMatch();
  });

  // Rematch (keeps seats, teams, piece types & settings, resets board)
  document.getElementById('btn-rematch').addEventListener('click', () => {
    clearVictoryFX();
    winModal.hidden = true;
    startNewMatch();
  });

  // Daily Missions Modal
  const missionsModal = document.getElementById('missions-modal');
  function renderMissionsModal() {
    if (!currentUser) return;
    ensureDailyMissions(currentUser);
    const listEl = document.getElementById('missions-list');
    listEl.innerHTML = '';
    DAILY_MISSION_TEMPLATES.forEach(m => {
      const prog = Math.min(m.goal, Number(currentUser.dailyMissions.progress[m.field]) || 0);
      const claimed = Boolean(currentUser.dailyMissions.claimed[m.id]);
      const ready = prog >= m.goal && !claimed;

      const card = document.createElement('div');
      card.className = 'mission-card';
      const info = document.createElement('div');
      info.className = 'mission-info';
      const strong = document.createElement('strong');
      strong.textContent = m.title;
      const span = document.createElement('span');
      span.textContent = `Progress: ${prog}/${m.goal} • Reward: +${m.reward} 🪙`;
      info.append(strong, span);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = claimed ? 'lk-btn-outline-sm' : 'lk-btn-gold-sm';
      btn.textContent = claimed ? 'Claimed' : ready ? 'Claim' : `${prog}/${m.goal}`;
      btn.disabled = !ready;
      if (ready) {
        btn.addEventListener('click', () => {
          if (currentUser.dailyMissions.claimed[m.id]) return;
          currentUser.dailyMissions.claimed[m.id] = true;
          currentUser.coins = (Number(currentUser.coins) || 0) + m.reward;
          SoundFX.buy();
          saveUser();
          syncLobbyUI();
          renderMissionsModal();
        });
      }
      card.append(info, btn);
      listEl.appendChild(card);
    });
  }
  document.getElementById('btn-open-missions').addEventListener('click', () => {
    renderMissionsModal();
    missionsModal.hidden = false;
  });
  document.getElementById('btn-close-missions').addEventListener('click', () => { missionsModal.hidden = true; });

  // Full-Screen 12-Step Guided Walkthrough Engine (isolated from real matches, balances & stats)
  const TUT_GLOVE_SVG = `<svg class="tut-glove-pointer" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M26 8 C23 8 21 10 21 13 L21 32 L15 27 C12.5 25 9 25.5 7.5 28 C6 30.5 7 33.5 9.5 36 L22 50 C25 53.5 29 56 34 56 L42 56 C48 56 52 51 52 45 L52 30 C52 27 49.5 25 47 25 C46 25 45 25.4 44.2 26 C43.5 23.5 41.2 22 39 22 C37.8 22 36.8 22.4 36 23 C35 21 33 20 31 20 L31 13 C31 10 29 8 26 8 Z" fill="#ffffff" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
    <line x1="31" y1="22" x2="31" y2="35" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
    <line x1="38" y1="24" x2="38" y2="36" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
    <line x1="45" y1="27" x2="45" y2="36" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

  const TUT_LESSONS = [
    {
      title: 'Meet the Board & Goal',
      text: 'Welcome! This is the 5×5 Ashta Chamma board. Start from your outer X box and spiral counter-clockwise into the golden center HOME box.',
      spotlight: ['0,2', '2,4', '4,2', '2,0', '2,2'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'parent', label: '★' }]
    },
    {
      title: 'Unique Pieces: 3 Child + 1 Parent',
      text: 'Every player picks a UNIQUE piece style in Individual mode! You get 3 smaller Child pieces (1, 2, 3) and 1 larger crowned Parent piece (★).',
      spotlight: ['4,2', '2,4', '0,2', '2,0'],
      pieces: [
        { r: 4, c: 2, color: 'red', type: 'parent', label: '★', entity: '🎁' },
        { r: 4, c: 3, color: 'red', type: 'child', label: '1', entity: '🎁' },
        { r: 2, c: 4, color: 'blue', type: 'parent', label: '★', entity: '🪔' },
        { r: 0, c: 2, color: 'green', type: 'parent', label: '★', entity: '👑' },
        { r: 2, c: 0, color: 'yellow', type: 'parent', label: '★', entity: '◈' }
      ]
    },
    {
      title: 'Tap Roll to Throw 5 Tokens',
      text: 'Tap the glowing Roll button! You throw 5 black/white tokens — White faces count your moves.',
      action: 'roll',
      rollSides: [true, true, true, false, false],
      doneMsg: '3 White • 2 Black = 3 Moves!',
      spotlight: ['4,2'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'child', label: '1' }]
    },
    {
      title: 'Token Results: Chamma & Ashta',
      text: '1W = 1 • 2W = 2 • 3W = 3 • 4W = 4 (CHAMMA ★, roll again!) • 5W or 5B = 8 (ASHTA ★, roll again!).',
      showTokens: [
        { sides: [true, true, true, true, false], label: '4W = 4 (Chamma ★)' },
        { sides: [true, true, true, true, true],  label: '5W = 8 (Ashta ★)' },
        { sides: [false, false, false, false, false], label: '5B = 8 (Ashta ★)' }
      ],
      spotlight: ['2,2'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'parent', label: '★' }]
    },
    {
      title: 'Unlock With Chamma (4) or Ashta (8)',
      text: 'Your pieces stay locked at start until you roll Chamma (4) or Ashta (8). Tap Roll to throw Chamma and unlock!',
      action: 'roll',
      rollSides: [true, true, true, true, false],
      doneMsg: 'CHAMMA (4)! Starting position unlocked!',
      spotlight: ['4,2'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'child', label: '1' }]
    },
    {
      title: 'Move a Child Along the Path',
      text: 'Child pieces move the full rolled value. Tap the glowing Red Child coin to watch it hop 3 squares along the real path!',
      action: 'move',
      targetIdx: 0,
      pathSteps: [[4, 2], [4, 3], [4, 4], [3, 4]],
      spotlight: ['4,2', '3,4'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'child', label: '1', tap: true }],
      doneMsg: 'Child 1 moved 3 squares counter-clockwise!'
    },
    {
      title: 'Bonus Rolls: Choose Your Order',
      text: 'When you roll 4 or 8, keep rolling until you get 1, 2, or 3. Then tap any collected roll chip below to pick which roll to spend first!',
      action: 'chip',
      chips: ['4★', '2'],
      spotlight: ['4,2'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'child', label: '1' }],
      doneMsg: 'Roll selected! Spend collected rolls in any order.'
    },
    {
      title: 'Parent Moves Half (Even Rolls Only)',
      text: 'The Parent ★ moves roll ÷ 2 (2→1, 4→2, 8→4) and CANNOT move on odd rolls (1 or 3). Tap Parent ★ to move 2 squares on a roll of 4!',
      action: 'move',
      targetIdx: 0,
      pathSteps: [[4, 2], [4, 3], [4, 4]],
      spotlight: ['4,2', '4,4'],
      pieces: [{ r: 4, c: 2, color: 'red', type: 'parent', label: '★', tap: true }],
      doneMsg: 'Roll 4 ÷ 2 = 2 squares for Parent ★!'
    },
    {
      title: 'Matching-Type Capture (+ Bonus Roll)',
      text: 'Child captures Child only; Parent captures Parent only. Tap your Red Child to capture Blue Child and earn a bonus roll!',
      action: 'move',
      targetIdx: 0,
      pathSteps: [[4, 4], [3, 4]],
      spotlight: ['4,4'],
      killSpot: ['3,4'],
      pieces: [
        { r: 4, c: 4, color: 'red', type: 'child', label: '1', tap: true },
        { r: 3, c: 4, color: 'blue', type: 'child', label: '2' }
      ],
      captureReturn: { idx: 1, r: 2, c: 4 },
      doneMsg: 'Captured! Blue returns to start & you get +1 bonus roll!'
    },
    {
      title: 'Safe X Boxes & Blocked Squares',
      text: 'All 5 X boxes are safe (no captures, multiple coins allowed). Outside X boxes, only ONE piece can occupy a square at a time.',
      spotlight: ['0,2', '2,4', '4,2', '2,0', '2,2'],
      pieces: [
        { r: 2, c: 4, color: 'blue', type: 'child', label: '1' },
        { r: 2, c: 4, color: 'red', type: 'child', label: '2' }
      ]
    },
    {
      title: 'Reach HOME With an Exact Roll',
      text: 'You must land EXACTLY on the center HOME X box. Tap your Parent ★ to enter HOME on an even roll of 2 (1 step)!',
      action: 'move',
      targetIdx: 0,
      pathSteps: [[3, 2], [2, 2]],
      spotlight: ['3,2', '2,2'],
      pieces: [{ r: 3, c: 2, color: 'red', type: 'parent', label: '★', tap: true }],
      doneMsg: 'HOME reached! Finished coins never leave.'
    },
    {
      title: 'Team Up (2 vs 2) Mode',
      text: 'Opposite seats pair up (Red + Green vs Blue + Yellow). Teammates share the SAME piece style in their own color! Once you finish all 4 coins, you roll & move your teammate’s coins.',
      spotlight: ['4,2', '0,2'],
      pieces: [
        { r: 4, c: 2, color: 'red', type: 'parent', label: '★', entity: '🎁' },
        { r: 0, c: 2, color: 'green', type: 'parent', label: '★', entity: '🎁' },
        { r: 2, c: 4, color: 'blue', type: 'parent', label: '★', entity: '🪔' },
        { r: 2, c: 0, color: 'yellow', type: 'parent', label: '★', entity: '🪔' }
      ]
    }
  ];

  const tutorialScreen = document.getElementById('tutorial-screen');
  let tutIdx = 0;
  let tutActionDone = false;
  let tutAnimating = false;
  let tutComplete = false;
  let tutTimers = [];
  let tutPiecesState = [];

  function clearTutTimers() {
    tutTimers.forEach(t => clearTimeout(t));
    tutTimers = [];
  }

  function schedTut(fn, ms) {
    const id = setTimeout(() => {
      tutTimers = tutTimers.filter(x => x !== id);
      fn();
    }, ms);
    tutTimers.push(id);
  }

  function cloneTutPieces(list) {
    return (list || []).map(p => ({ ...p }));
  }

  function renderTutBoardView() {
    const board = document.getElementById('tut-fs-board');
    if (!board) return;
    const lesson = TUT_LESSONS[tutIdx];
    const spotSet = new Set(tutComplete ? ['2,2'] : (lesson.spotlight || []));
    const killSet = new Set(tutComplete ? [] : (lesson.killSpot || []));
    board.classList.toggle('has-spotlight', spotSet.size > 0 || killSet.size > 0);
    board.innerHTML = '';

    const labels = { '0,2': 'N', '2,4': 'E', '4,2': 'S', '2,0': 'W', '2,2': 'HOME' };
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement('div');
        cell.className = `tut-fs-cell${(r + c) % 2 === 1 ? ' alt' : ''}${key === '2,2' ? ' goal' : SAFE_COORDS.has(key) ? ' safe' : ''}${spotSet.has(key) ? ' spot' : ''}${killSet.has(key) ? ' spot-kill' : ''}`;
        if (labels[key]) {
          const lbl = document.createElement('span');
          lbl.className = 'tut-fs-cell-label';
          lbl.textContent = labels[key];
          cell.appendChild(lbl);
        }

        const here = tutPiecesState.filter(p => p.r === r && p.c === c);
        here.forEach(p => {
          const isTapTarget = !tutComplete && lesson.action === 'move' && p.tap && !tutActionDone && !tutAnimating;
          const wrap = document.createElement('div');
          wrap.className = 'tut-hand-wrap';

          const coin = document.createElement('button');
          coin.type = 'button';
          coin.className = `tut-fs-piece ${p.color} ${p.type}${p.entity ? ' entity-mode' : ''}${isTapTarget ? ' tap-target' : ''}`;
          coin.textContent = p.entity ? p.entity : p.label;
          if (isTapTarget) {
            coin.addEventListener('click', (e) => {
              e.stopPropagation();
              runTutMoveAction(lesson);
            });
            const ripple = document.createElement('span');
            ripple.className = 'tut-ripple';
            wrap.append(coin, ripple);
            wrap.insertAdjacentHTML('beforeend', TUT_GLOVE_SVG);
          } else {
            coin.addEventListener('click', () => {
              if (lesson.action && !tutActionDone && !tutAnimating) {
                setTutFeedback('Tap the highlighted target pointed to by the hand!', true);
              }
            });
            wrap.appendChild(coin);
          }
          cell.appendChild(wrap);
        });

        board.appendChild(cell);
      }
    }
  }

  function setTutFeedback(msg, isWarn = false) {
    const fb = document.getElementById('tut-fs-feedback');
    if (!fb) return;
    fb.textContent = msg;
    fb.classList.toggle('warn', isWarn);
  }

  function renderTutDots() {
    const dotsEl = document.getElementById('tut-fs-dots');
    if (!dotsEl) return;
    dotsEl.innerHTML = '';
    TUT_LESSONS.forEach((_, i) => {
      const dot = document.createElement('span');
      dot.className = `tut-dot${i < tutIdx || tutComplete ? ' done' : ''}${i === tutIdx && !tutComplete ? ' current' : ''}`;
      dotsEl.appendChild(dot);
    });
  }

  function autoAdvanceTut() {
    schedTut(() => {
      if (tutorialScreen.hidden) return;
      if (tutIdx < TUT_LESSONS.length - 1) {
        goToTutStep(tutIdx + 1);
      } else {
        showTutCompletion();
      }
    }, 1050);
  }

  function runTutMoveAction(lesson) {
    if (tutAnimating || tutActionDone) return;
    tutAnimating = true;
    const steps = lesson.pathSteps || [];
    const targetPiece = tutPiecesState[lesson.targetIdx || 0];
    if (!targetPiece || steps.length < 2) {
      tutAnimating = false;
      tutActionDone = true;
      renderTutStep();
      return;
    }

    let stepNum = 1;
    function hopNext() {
      if (tutorialScreen.hidden) return;
      if (stepNum < steps.length) {
        targetPiece.r = steps[stepNum][0];
        targetPiece.c = steps[stepNum][1];
        SoundFX.step(stepNum - 1);
        haptic(15);
        renderTutBoardView();
        stepNum++;
        schedTut(hopNext, 360);
      } else {
        if (lesson.captureReturn) {
          const v = tutPiecesState[lesson.captureReturn.idx];
          if (v) { v.r = lesson.captureReturn.r; v.c = lesson.captureReturn.c; }
          SoundFX.capture();
          haptic([25, 20, 35]);
        }
        tutAnimating = false;
        tutActionDone = true;
        setTutFeedback(lesson.doneMsg || 'Great job!');
        renderTutBoardView();
        document.getElementById('btn-tut-next').disabled = false;
        autoAdvanceTut();
      }
    }
    hopNext();
  }

  function renderTutStep() {
    const counterEl = document.getElementById('tut-fs-counter');
    const titleEl = document.getElementById('tut-fs-title');
    const textEl = document.getElementById('tut-fs-text');
    const extraEl = document.getElementById('tut-fs-extra');
    const actionEl = document.getElementById('tut-fs-action');
    const tokensEl = document.getElementById('tut-fs-tokens');
    const prevBtn = document.getElementById('btn-tut-prev');
    const nextBtn = document.getElementById('btn-tut-next');

    extraEl.innerHTML = '';
    actionEl.innerHTML = '';
    tokensEl.innerHTML = '';

    if (tutComplete) {
      counterEl.textContent = '12 of 12';
      titleEl.textContent = 'You’re Ready to Play!';
      textEl.textContent = 'Awesome! You learned the board, unique pieces, 5 tokens, Chamma/Ashta, bonus rolls, Parent half-moves, captures, safe X boxes, exact finish & Team Up!';
      tutPiecesState = [{ r: 2, c: 2, color: 'red', type: 'parent', label: '★' }];
      renderTutBoardView();
      renderTutDots();
      setTutFeedback('Tutorial completed! Saved locally.');

      const btns = document.createElement('div');
      btns.className = 'tut-complete-actions';
      const rulesB = document.createElement('button');
      rulesB.type = 'button';
      rulesB.className = 'lk-dialog-btn-blue';
      rulesB.textContent = '📜 View Rules';
      rulesB.addEventListener('click', () => { closeTutorial(); openRulesModal(); });
      const playB = document.createElement('button');
      playB.type = 'button';
      playB.className = 'lk-dialog-btn-gold';
      playB.textContent = '🎲 Play Offline';
      playB.addEventListener('click', () => { closeTutorial(); openSetupFor('offline'); });
      btns.append(rulesB, playB);
      actionEl.appendChild(btns);

      prevBtn.disabled = false;
      nextBtn.textContent = 'Done ✓';
      nextBtn.disabled = false;
      return;
    }

    const lesson = TUT_LESSONS[tutIdx];
    counterEl.textContent = `${tutIdx + 1} of ${TUT_LESSONS.length}`;
    titleEl.textContent = lesson.title;
    textEl.textContent = lesson.text;
    renderTutBoardView();
    renderTutDots();

    if (lesson.showTokens) {
      lesson.showTokens.forEach(row => {
        const div = document.createElement('div');
        div.className = 'tr-row special';
        const m5 = document.createElement('span');
        m5.className = 'mini-5';
        row.sides.forEach(isW => {
          const i = document.createElement('i');
          if (isW) i.className = 'w';
          m5.appendChild(i);
        });
        const lbl = document.createElement('span');
        lbl.textContent = row.label;
        div.append(m5, lbl);
        extraEl.appendChild(div);
      });
    }

    if (lesson.action === 'roll') {
      if (tutActionDone && lesson.rollSides) {
        const wrap = document.createElement('div');
        wrap.className = 'pod-mini-tokens';
        lesson.rollSides.forEach(isW => {
          const t = document.createElement('span');
          t.className = `pod-mini-token ${isW ? 'white' : 'black'}`;
          wrap.appendChild(t);
        });
        tokensEl.appendChild(wrap);
      } else {
        const handWrap = document.createElement('div');
        handWrap.className = 'tut-hand-wrap';
        const rb = document.createElement('button');
        rb.type = 'button';
        rb.className = 'tut-roll-btn';
        rb.textContent = '★ Roll';
        rb.addEventListener('click', () => {
          if (tutActionDone || tutAnimating) return;
          tutActionDone = true;
          SoundFX.rollStart();
          haptic(28);
          setTutFeedback(lesson.doneMsg || 'Rolled!');
          renderTutStep();
          autoAdvanceTut();
        });
        const ripple = document.createElement('span');
        ripple.className = 'tut-ripple';
        handWrap.append(rb, ripple);
        handWrap.insertAdjacentHTML('beforeend', TUT_GLOVE_SVG);
        actionEl.appendChild(handWrap);
      }
    } else if (lesson.action === 'chip' && lesson.chips) {
      lesson.chips.forEach((lbl, idx) => {
        const handWrap = document.createElement('div');
        handWrap.className = 'tut-hand-wrap';
        const ch = document.createElement('button');
        ch.type = 'button';
        ch.className = `pod-chip special${tutActionDone && idx === 0 ? ' selected' : ''}`;
        ch.textContent = lbl;
        ch.addEventListener('click', () => {
          if (tutActionDone || tutAnimating) return;
          tutActionDone = true;
          SoundFX.click();
          haptic(18);
          setTutFeedback(lesson.doneMsg || 'Roll selected!');
          renderTutStep();
          autoAdvanceTut();
        });
        handWrap.appendChild(ch);
        if (idx === 0 && !tutActionDone) {
          handWrap.insertAdjacentHTML('beforeend', TUT_GLOVE_SVG);
        }
        actionEl.appendChild(handWrap);
      });
    }

    if (!tutActionDone) {
      setTutFeedback(lesson.action ? 'Follow the hand pointer to continue!' : '', Boolean(lesson.action));
    }
    prevBtn.disabled = tutIdx === 0;
    nextBtn.textContent = tutIdx === TUT_LESSONS.length - 1 ? 'Finish ✓' : 'Next →';
    nextBtn.disabled = Boolean(lesson.action && !tutActionDone);
  }

  function goToTutStep(index) {
    clearTutTimers();
    tutAnimating = false;
    tutActionDone = false;
    tutComplete = false;
    tutIdx = Math.max(0, Math.min(TUT_LESSONS.length - 1, index));
    tutPiecesState = cloneTutPieces(TUT_LESSONS[tutIdx].pieces);
    renderTutStep();
  }

  function showTutCompletion() {
    clearTutTimers();
    tutAnimating = false;
    tutComplete = true;
    try { localStorage.setItem('ashta_chamma_tutorial_done', '1'); } catch (_) {}
    SoundFX.buy();
    haptic([25, 25, 45]);
    renderTutStep();
  }

  function closeTutorial() {
    clearTutTimers();
    tutAnimating = false;
    tutorialScreen.hidden = true;
  }

  function openTutorial() {
    tutorialScreen.hidden = false;
    goToTutStep(0);
  }

  document.getElementById('btn-open-tutorial').addEventListener('click', openTutorial);
  document.getElementById('btn-tut-skip').addEventListener('click', closeTutorial);
  document.getElementById('btn-tut-restart').addEventListener('click', openTutorial);
  document.getElementById('btn-tut-prev').addEventListener('click', () => {
    if (tutComplete) { goToTutStep(TUT_LESSONS.length - 1); return; }
    if (tutIdx > 0) goToTutStep(tutIdx - 1);
  });
  document.getElementById('btn-tut-next').addEventListener('click', () => {
    if (tutAnimating) return;
    if (tutComplete) { closeTutorial(); return; }
    const lesson = TUT_LESSONS[tutIdx];
    if (lesson.action && !tutActionDone) {
      setTutFeedback('Tap the highlighted target first!', true);
      return;
    }
    if (tutIdx < TUT_LESSONS.length - 1) goToTutStep(tutIdx + 1);
    else showTutCompletion();
  });

  // Gentle feedback when tapping outside the highlighted target during an action step
  tutorialScreen.addEventListener('click', (e) => {
    if (tutComplete || tutAnimating) return;
    const lesson = TUT_LESSONS[tutIdx];
    if (lesson.action && !tutActionDone && e.target.closest('.tut-fs-board')) {
      setTutFeedback('Tap the glowing target pointed to by the hand!', true);
    }
  });

  // Match Reactions (2 tabs: Emotes & Quick Messages, per-player cooldown, Escape close, bot reactions)
  const RX_EMOTES = ['👋', '😂', '😮', '👏', '😎', '🔥', '🤔', '🏆'];
  const RX_MESSAGES = ['Good luck!', 'Nice move!', 'Well played!', 'Your turn!', 'That was close!', 'Good game!'];
  const emotesModal = document.getElementById('emotes-modal');
  const emotesGrid = document.getElementById('emotes-grid');
  const quickMsgsGrid = document.getElementById('quick-msgs-grid');
  const rxCooldownByPlayer = {};
  const RX_COOLDOWN_MS = 2500;

  function showReactionBubble(playerId, text) {
    const card = document.getElementById(`player-card-${playerId}`);
    if (!card) return;
    card.querySelectorAll('.floating-emote').forEach(b => b.remove());
    const bubble = document.createElement('div');
    bubble.className = 'floating-emote';
    bubble.textContent = text;
    card.appendChild(bubble);
    setTimeout(() => bubble.remove(), 2500);
  }

  function triggerReaction(playerId, text, isBot = false) {
    const now = Date.now();
    const last = rxCooldownByPlayer[playerId] || 0;
    if (now - last < RX_COOLDOWN_MS) {
      if (!isBot) {
        const note = document.getElementById('reactions-cooldown-note');
        if (note) note.textContent = 'Wait a moment before reacting again…';
      }
      return false;
    }
    rxCooldownByPlayer[playerId] = now;
    showReactionBubble(playerId, text);
    if (!isBot) {
      SoundFX.click();
      haptic(14);
      const note = document.getElementById('reactions-cooldown-note');
      if (note) note.textContent = 'Sent!';
    }
    return true;
  }

  if (emotesGrid && quickMsgsGrid) {
    emotesGrid.innerHTML = '';
    RX_EMOTES.forEach(em => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rx-btn';
      btn.textContent = em;
      btn.addEventListener('click', () => {
        const active = getActivePlayer();
        if (active) triggerReaction(active.id, em, false);
        emotesModal.hidden = true;
      });
      emotesGrid.appendChild(btn);
    });

    quickMsgsGrid.innerHTML = '';
    RX_MESSAGES.forEach(msg => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rx-btn msg-btn';
      btn.textContent = msg;
      btn.addEventListener('click', () => {
        const active = getActivePlayer();
        if (active) triggerReaction(active.id, msg, false);
        emotesModal.hidden = true;
      });
      quickMsgsGrid.appendChild(btn);
    });
  }

  document.querySelectorAll('.rx-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.rx-tab').forEach(t => t.classList.toggle('active', t === tab));
      const mode = tab.dataset.rxTab;
      if (emotesGrid) emotesGrid.hidden = mode !== 'emotes';
      if (quickMsgsGrid) quickMsgsGrid.hidden = mode !== 'messages';
    });
  });

  document.getElementById('btn-open-emotes').addEventListener('click', () => {
    const note = document.getElementById('reactions-cooldown-note');
    if (note) note.textContent = 'Tap to react';
    emotesModal.hidden = false;
  });
  document.getElementById('btn-close-emotes').addEventListener('click', () => { emotesModal.hidden = true; });

  // Escape key closes Match Reactions & Friend Profile cleanly
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (emotesModal && !emotesModal.hidden) emotesModal.hidden = true;
      const fpm = document.getElementById('friend-profile-modal');
      if (fpm && !fpm.hidden) fpm.hidden = true;
    }
  });

  // Store Mini-Board Cosmetic Preview Modal (non-destructive; never spends or saves on Cancel)
  const previewModal = document.getElementById('preview-modal');
  function openCosmeticPreview(skinId) {
    const skin = SKIN_CATALOG.find(s => s.id === skinId);
    if (!skin) return;
    document.getElementById('preview-title').textContent = `${skin.icon} ${skin.name}`;
    document.getElementById('preview-subtitle').textContent = skin.desc;
    const mini = document.getElementById('preview-mini-board');
    const safeKeys = new Set(['0,2', '2,0', '2,4', '4,2']);
    const frameColors = {
      'board-xmas': '#14532d',
      'board-diwali': '#7e22ce',
      'board-halloween': '#9a3412',
      'board-galaxy': '#0f172a',
      'board-royal': '#065f46',
      'board-classic': '#5b3b24'
    };
    const ev = getSkinEventKey(skin.id) || 'classic';
    mini.style.borderColor = frameColors[`board-${ev}`] || '#5b3b24';
    mini.innerHTML = '';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const cell = document.createElement('div');
        const key = `${r},${c}`;
        cell.className = `preview-mini-cell${key === '2,2' ? ' goal' : safeKeys.has(key) ? ' safe' : ''}`;
        if (key === '2,2' || key === '4,2') cell.textContent = skin.icon;
        mini.appendChild(cell);
      }
    }
    const owned = currentUser && currentUser.ownedSkins.includes(skin.id);
    const equipped = currentUser && currentUser.equipped[skin.category] === skin.id;
    const actBtn = document.getElementById('btn-preview-action');
    if (equipped) {
      actBtn.textContent = 'Equipped';
      actBtn.disabled = true;
      actBtn.onclick = null;
    } else if (owned) {
      actBtn.textContent = 'Equip';
      actBtn.disabled = false;
      actBtn.onclick = () => {
        currentUser.equipped[skin.category] = skin.id;
        SoundFX.buy();
        saveUser();
        syncLobbyUI();
        previewModal.hidden = true;
      };
    } else {
      actBtn.textContent = `Buy (${formatNumber(skin.cost)} 🪙)`;
      actBtn.disabled = false;
      actBtn.onclick = () => {
        if (currentUser.coins < skin.cost) {
          showStoreToast(`Not enough coins! Need ${formatNumber(skin.cost - currentUser.coins)} more coins.`, true);
          previewModal.hidden = true;
          return;
        }
        currentUser.coins -= skin.cost;
        currentUser.ownedSkins.push(skin.id);
        currentUser.equipped[skin.category] = skin.id;
        SoundFX.buy();
        saveUser();
        showStoreToast(`Purchased & equipped ${skin.name}!`);
        syncLobbyUI();
        previewModal.hidden = true;
      };
    }
    previewModal.hidden = false;
  }
  document.getElementById('btn-close-preview').addEventListener('click', () => { previewModal.hidden = true; });
  document.getElementById('btn-preview-cancel').addEventListener('click', () => { previewModal.hidden = true; });
  document.getElementById('btn-settings-rules').addEventListener('click', () => {
    settingsModal.hidden = true;
    openRulesModal();
  });
  document.getElementById('btn-settings-sound').addEventListener('click', (e) => {
    const isMuted = SoundFX.toggleMute();
    e.currentTarget.textContent = isMuted ? 'Off' : 'On';
    document.getElementById('sound-icon').textContent = isMuted ? '🔇' : '🔊';
  });
  document.getElementById('btn-settings-music').addEventListener('click', (e) => {
    const isMusicMuted = SoundFX.toggleMusic();
    e.currentTarget.textContent = isMusicMuted ? 'Off' : 'On';
  });
  document.getElementById('btn-sign-out').addEventListener('click', () => {
    clearAiTimer();
    state.matchSeq += 1;
    // Preserve owned skins, coins, gems & match stats when signing out!
    if (currentUser) {
      currentUser.signedIn = false;
      saveUser();
    }
    settingsModal.hidden = true;
    profileModal.hidden = true;
    showScreen('auth');
  });

  document.getElementById('btn-lobby-mail').addEventListener('click', () => {
    mailModal.hidden = false;
    document.getElementById('mail-badge').hidden = true;
  });
  document.getElementById('btn-close-mail').addEventListener('click', () => { mailModal.hidden = true; });

  // Allow clicking outside any modal card to close it cleanly
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
  });

  // Copy Friend ID helper
  async function copyMyFriendId() {
    if (!currentUser || typeof FriendsService === 'undefined') return;
    const id = FriendsService.ensureUserFriendId(currentUser);
    try {
      await navigator.clipboard.writeText(id);
      showFriendsStatus(`Copied ${id} to clipboard!`);
      showStoreToast(`Copied ${id}!`);
    } catch (_) {
      showFriendsStatus(`Your Friend ID: ${id}`);
    }
  }
  document.getElementById('btn-copy-my-id').addEventListener('click', copyMyFriendId);
  document.getElementById('btn-copy-profile-id').addEventListener('click', copyMyFriendId);
  document.getElementById('btn-close-friend-profile').addEventListener('click', () => { document.getElementById('friend-profile-modal').hidden = true; });
  document.getElementById('btn-fp-close-ok').addEventListener('click', () => { document.getElementById('friend-profile-modal').hidden = true; });

  // Search friend by exact Friend ID (case-insensitive, trimmed)
  document.getElementById('btn-search-friend').addEventListener('click', async () => {
    const input = document.getElementById('friend-id-input');
    const resBox = document.getElementById('friend-search-result');
    if (!currentUser || !input || !resBox || typeof FriendsService === 'undefined') return;

    resBox.hidden = true;
    resBox.innerHTML = '';
    try {
      const result = await FriendsService.searchByFriendId(input.value, currentUser.friendId);
      if (result.error) {
        showFriendsStatus(result.error, true);
        return;
      }
      const p = result.profile;
      const ul = document.createElement('ul');
      ul.className = 'friends-list';
      ul.appendChild(makeFriendRow(p, [
        { label: 'View Profile', cls: 'lk-btn-outline-sm', onClick: () => openFriendProfileModal(p) },
        { label: '+ Add Friend', cls: 'lk-btn-gold-sm', onClick: async () => {
          const sendRes = await FriendsService.sendRequest(currentUser.friendId, p.friendId);
          if (sendRes.error) showFriendsStatus(sendRes.error, true);
          else {
            SoundFX.buy();
            showFriendsStatus(`Friend request sent to ${p.name}!`);
            resBox.hidden = true;
            input.value = '';
            renderFriendsList();
          }
        } }
      ]));
      resBox.appendChild(ul);
      resBox.hidden = false;
    } catch (err) {
      if (err && err.message === 'OFFLINE') {
        showFriendsStatus('Connect to the internet to use Friends.', true);
      } else {
        showFriendsStatus('Search failed. Please try again.', true);
      }
    }
  });

  // Auto-refresh Friends when internet connectivity returns
  window.addEventListener('online', () => { renderFriendsList(); });
  window.addEventListener('offline', () => { renderFriendsList(); });

  // Daily Check-In (Home lobby body top-right + Store): resets each calendar day (YYYY-MM-DD)!
  function syncDailyBonusButton() {
    const storeBtn = document.getElementById('btn-claim-daily');
    const homeBtn = document.getElementById('btn-home-checkin');
    const homeLabel = document.getElementById('checkin-btn-label');
    if (!currentUser) return;
    const claimedToday = currentUser.dailyClaimDate === todayDateKey();
    if (storeBtn) {
      storeBtn.textContent = claimedToday ? 'Claimed Today' : 'Claim';
      storeBtn.disabled = claimedToday;
    }
    if (homeBtn) {
      homeBtn.disabled = claimedToday;
    }
    if (homeLabel) {
      homeLabel.textContent = claimedToday ? 'Checked In ✓' : 'Daily Check-In';
    }
  }

  function claimDailyBonus() {
    if (!currentUser) return;
    const today = todayDateKey();
    if (currentUser.dailyClaimDate === today) return;
    currentUser.coins = (Number(currentUser.coins) || 0) + 500;
    currentUser.dailyClaimDate = today;
    SoundFX.buy();
    haptic([20, 20, 30]);
    saveUser();
    syncDailyBonusButton();
    syncLobbyUI();
    showStoreToast('Daily Check-In claimed! +500 🪙 added.');
  }

  document.getElementById('btn-claim-daily').addEventListener('click', claimDailyBonus);
  const CHECKIN_REWARDS = [
    { day: 1, coins: 200,  gems: 0,  ico: '🪙', label: '200 Coins' },
    { day: 2, coins: 300,  gems: 0,  ico: '🪙', label: '300 Coins' },
    { day: 3, coins: 400,  gems: 2,  ico: '💎', label: '400 + 2💎' },
    { day: 4, coins: 500,  gems: 0,  ico: '🪙', label: '500 Coins' },
    { day: 5, coins: 700,  gems: 3,  ico: '💎', label: '700 + 3💎' },
    { day: 6, coins: 900,  gems: 5,  ico: '💎', label: '900 + 5💎' },
    { day: 7, coins: 2000, gems: 15, ico: '🎁', label: '2,000 + 15💎' }
  ];
  const checkinModal = document.getElementById('checkin-modal');
  let checkinTimer = null;

  function updateCheckinCountdown() {
    const el = document.getElementById('checkin-countdown');
    if (!el) return;
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const diff = Math.max(0, Math.floor((next - now) / 1000));
    const h = String(Math.floor(diff / 3600)).padStart(2, '0');
    const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
    const s = String(diff % 60).padStart(2, '0');
    el.textContent = `Next reset: ${h}:${m}:${s}`;
  }

  function renderCheckinCalendar() {
    if (!currentUser) return;
    const grid = document.getElementById('checkin-days-grid');
    const streakBadge = document.getElementById('checkin-streak-badge');
    const claimBtn = document.getElementById('btn-checkin-claim-now');
    const statusEl = document.getElementById('checkin-status-msg');
    if (!grid) return;

    const today = todayDateKey();
    const claimedToday = currentUser.dailyClaimDate === today;
    const streak = Number(currentUser.checkinStreak) || 0;
    const currentDay = claimedToday ? Math.max(1, streak) : ((streak % 7) + 1);
    if (streakBadge) streakBadge.textContent = `Streak: Day ${currentDay}/7`;

    grid.innerHTML = '';
    CHECKIN_REWARDS.forEach(r => {
      const card = document.createElement('div');
      const isClaimed = claimedToday ? r.day <= currentDay : r.day < currentDay;
      const isAvailable = !claimedToday && r.day === currentDay;
      card.className = `ci-day-card${r.day === 7 ? ' day-7' : ''}${isClaimed ? ' claimed' : isAvailable ? ' available' : ' locked'}`;
      card.innerHTML = `${isClaimed ? '<span class="ci-tick">✓</span>' : ''}<span class="ci-day-ico">${r.ico}</span><strong>Day ${r.day}</strong><span>${r.label}</span>`;
      grid.appendChild(card);
    });

    if (claimBtn) {
      claimBtn.disabled = claimedToday;
      claimBtn.textContent = claimedToday ? 'Claimed Today ✓' : `Claim Day ${currentDay}`;
    }
    if (statusEl) {
      statusEl.hidden = !claimedToday;
      if (claimedToday) statusEl.textContent = 'Already claimed today! Come back after midnight reset.';
    }
    updateCheckinCountdown();
  }

  function claimCalendarDay() {
    if (!currentUser) return;
    const today = todayDateKey();
    if (currentUser.dailyClaimDate === today) return;
    const prevStreak = Number(currentUser.checkinStreak) || 0;
    const nextDay = (prevStreak % 7) + 1;
    const rew = CHECKIN_REWARDS[nextDay - 1];
    currentUser.coins = (Number(currentUser.coins) || 0) + rew.coins;
    currentUser.gems = (Number(currentUser.gems) || 0) + rew.gems;
    currentUser.checkinStreak = nextDay;
    currentUser.dailyClaimDate = today;
    SoundFX.buy();
    haptic([20, 20, 35]);
    saveUser();
    syncDailyBonusButton();
    syncLobbyUI();
    renderCheckinCalendar();
    showStoreToast(`Day ${nextDay} Check-In claimed! +${formatNumber(rew.coins)} 🪙${rew.gems ? ' +' + rew.gems + ' 💎' : ''}`);
  }

  document.getElementById('btn-home-checkin').addEventListener('click', () => {
    renderCheckinCalendar();
    checkinModal.hidden = false;
    if (checkinTimer) clearInterval(checkinTimer);
    checkinTimer = setInterval(updateCheckinCountdown, 1000);
  });
  document.getElementById('btn-checkin-claim-now').addEventListener('click', claimCalendarDay);
  document.getElementById('btn-close-checkin').addEventListener('click', () => { checkinModal.hidden = true; if (checkinTimer) clearInterval(checkinTimer); });
  document.getElementById('btn-checkin-close-ok').addEventListener('click', () => { checkinModal.hidden = true; if (checkinTimer) clearInterval(checkinTimer); });

  document.querySelectorAll('[data-buy-coins]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!currentUser) return;
      const cost = Number(btn.dataset.gemCost);
      const gain = Number(btn.dataset.buyCoins);
      if (currentUser.gems < cost) {
        showStoreToast(`Not enough Gems! Need ${cost - currentUser.gems} more Gems.`, true);
        return;
      }
      currentUser.gems -= cost;
      currentUser.coins += gain;
      SoundFX.buy();
      saveUser();
      showStoreToast(`Exchanged ${cost} 💎 for ${formatNumber(gain)} 🪙!`);
      syncLobbyUI();
    });
  });

  document.querySelectorAll('[data-buy-gems]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!currentUser) return;
      const cost = Number(btn.dataset.coinCost);
      const gain = Number(btn.dataset.buyGems);
      if (currentUser.coins < cost) {
        showStoreToast(`Not enough Coins! Need ${formatNumber(cost - currentUser.coins)} more Coins.`, true);
        return;
      }
      currentUser.coins -= cost;
      currentUser.gems += gain;
      SoundFX.buy();
      saveUser();
      showStoreToast(`Exchanged ${formatNumber(cost)} 🪙 for ${gain} 💎!`);
      syncLobbyUI();
    });
  });

  // Lobby Dropdown Menu + Leave Lobby & Exit Game? Modals (Image 4)
  const btnBackLobby = document.getElementById('btn-back-lobby');
  const lobbyDropdown = document.getElementById('lobby-dropdown');
  const leaveLobbyModal = document.getElementById('leave-lobby-modal');
  const leavePlayersGrid = document.getElementById('leave-players-grid');
  const exitHomeModal = document.getElementById('exit-home-modal');
  let selectedLeavePlayerId = null;

  function closeLobbyDropdown() {
    if (lobbyDropdown) lobbyDropdown.hidden = true;
    if (btnBackLobby) {
      btnBackLobby.classList.remove('open');
      btnBackLobby.setAttribute('aria-expanded', 'false');
    }
  }

  function syncLobbyButtonForScope() {
    if (!btnBackLobby) return;
    const isOnline = state.playScope === 'online';
    btnBackLobby.innerHTML = isOnline
      ? '<span class="icon">←</span> Exit'
      : '<span class="icon">←</span> Lobby';
    btnBackLobby.title = isOnline ? 'Exit match' : 'Lobby options';
    btnBackLobby.setAttribute('aria-haspopup', isOnline ? 'dialog' : 'menu');
    closeLobbyDropdown();
  }

  btnBackLobby.addEventListener('click', (e) => {
    e.stopPropagation();
    // In Online mode, there is NO two-option menu — clicking opens Exit confirmation directly!
    if (state.playScope === 'online') {
      closeLobbyDropdown();
      exitHomeModal.hidden = false;
      return;
    }
    const willOpen = lobbyDropdown.hidden;
    lobbyDropdown.hidden = !willOpen;
    btnBackLobby.classList.toggle('open', willOpen);
    btnBackLobby.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (e) => {
    if (lobbyDropdown && !lobbyDropdown.hidden && !e.target.closest('.lobby-menu-wrap')) {
      closeLobbyDropdown();
    }
  });

  // Menu item 1: Leave Lobby -> select which player wants to leave
  document.getElementById('btn-menu-leave-lobby').addEventListener('click', () => {
    closeLobbyDropdown();
    const eligible = state.players.filter(p => p && !p.exited);
    if (!eligible.length) return;
    selectedLeavePlayerId = eligible.find(p => !p.isAI)?.id ?? eligible[0].id;
    renderLeavePlayersGrid();
    leaveLobbyModal.hidden = false;
  });

  function renderLeavePlayersGrid() {
    leavePlayersGrid.innerHTML = '';
    SEAT_META.forEach((meta, idx) => {
      const player = state.players[idx];
      const disabled = !player || player.exited || (state.mode === 'team');
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `leave-player-card${selectedLeavePlayerId === idx && !disabled ? ' selected' : ''}`;
      card.disabled = disabled;
      card.innerHTML = `
        <span class="leave-dot" style="background:${meta.color};">${player && player.isAI ? '🤖' : ''}</span>
        <span>${meta.name}</span>
        <small style="opacity:0.75;">(${meta.seat})</small>
      `;
      if (!disabled) {
        card.addEventListener('click', () => {
          selectedLeavePlayerId = idx;
          renderLeavePlayersGrid();
        });
      }
      leavePlayersGrid.appendChild(card);
    });
  }

  document.getElementById('btn-close-leave-lobby').addEventListener('click', () => { leaveLobbyModal.hidden = true; });
  document.getElementById('btn-leave-cancel').addEventListener('click', () => { leaveLobbyModal.hidden = true; });
  document.getElementById('btn-leave-confirm').addEventListener('click', () => {
    leaveLobbyModal.hidden = true;
    if (selectedLeavePlayerId === null) return;
    const p = state.players[selectedLeavePlayerId];
    if (!p || p.exited) return;
    if (state.mode !== 'ffa') {
      alert('Individual player leaving is only available in Individual (FFA) matches. Use "Exit to Home" to leave a Team Up match.');
      return;
    }
    exitPlayerConfirmed(selectedLeavePlayerId);
  });

  // Menu item 2: Exit to Home -> confirmation dialog
  document.getElementById('btn-menu-exit-home').addEventListener('click', () => {
    closeLobbyDropdown();
    exitHomeModal.hidden = false;
  });
  document.getElementById('btn-exit-cancel').addEventListener('click', () => { exitHomeModal.hidden = true; });
  document.getElementById('btn-exit-confirm').addEventListener('click', () => {
    exitHomeModal.hidden = true;
    state.matchSeq += 1;
    // In Online mode, exiting removes ONLY the local player so other players can continue playing
    if (state.playScope === 'online' && state.phase !== 'gameover' && state.phase !== 'setup') {
      const localPlayer = state.players.find(p => p && !p.isAI && !p.exited);
      if (localPlayer) {
        const oldOrderIdx = state.turnOrder.indexOf(localPlayer.id);
        const wasActive = getActivePlayer() && getActivePlayer().id === localPlayer.id;
        localPlayer.exited = true;
        localPlayer.pieces = [];
        if (oldOrderIdx !== -1) {
          state.turnOrder.splice(oldOrderIdx, 1);
          if (oldOrderIdx < state.turnIndex) state.turnIndex -= 1;
          if (state.turnOrder.length > 0) state.turnIndex = state.turnIndex % state.turnOrder.length;
        }
        addLog(`<strong>${localPlayer.name}</strong> exited the online match. Others continue playing.`, localPlayer.color);
        renderAll();
        if (wasActive && state.turnOrder.length > 1) {
          beginTurn();
        }
      }
      clearAiTimer();
      winModal.hidden = true;
      showScreen('lobby');
      return;
    }
    clearAiTimer();
    winModal.hidden = true;
    showScreen('lobby');
  });

  document.getElementById('btn-win-lobby').addEventListener('click', () => {
    clearVictoryFX();
    clearAiTimer();
    winModal.hidden = true;
    showScreen('lobby');
  });

  // Zero-latency click sound on pointerdown + unlock ambient event music (never on Sign-In / Sign-Up screen)
  document.addEventListener('pointerdown', (e) => {
    if (authScreen.hidden) {
      SoundFX.unlockMusic();
    }
    const clickable = e.target.closest('button, .auth-tab, .lk-nav-btn, .seg-btn, .queue-chip, .avatar-option, .lobby-dd-item');
    if (clickable && !clickable.disabled && !clickable.classList.contains('pod-roll-btn') && !clickable.classList.contains('piece')) {
      SoundFX.click();
    }
  }, { passive: true });

  // Shared exit logic used by both the player card Exit button and the Leave Lobby modal
  function exitPlayerConfirmed(playerId) {
    if (state.mode !== 'ffa' || state.phase === 'gameover' || state.phase === 'setup') return;
    const player = state.players[playerId];
    if (!player || player.exited) return;

    clearAiTimer();
    const wasActive = getActivePlayer() && getActivePlayer().id === playerId;
    const oldOrderIdx = state.turnOrder.indexOf(playerId);

    player.exited = true;
    player.pieces = []; // Remove remaining coins from the board
    if (oldOrderIdx !== -1) {
      state.turnOrder.splice(oldOrderIdx, 1);
      if (oldOrderIdx < state.turnIndex) {
        state.turnIndex -= 1;
      }
      if (state.turnOrder.length > 0) {
        state.turnIndex = state.turnIndex % state.turnOrder.length;
      }
    }

    addLog(`<strong>${player.name}</strong> left the match.`, player.color);
    showToast(`${player.name} left the match.`);

    // If only 1 player remains, they win automatically!
    if (state.turnOrder.length === 1) {
      const lastPlayer = state.players[state.turnOrder[0]];
      finishMatch({
        type: 'player',
        player: lastPlayer,
        title: `${lastPlayer.name} Wins!`,
        subtitle: `All other players exited — ${lastPlayer.name} (${lastPlayer.seat}) takes the victory!`
      });
      return;
    }

    renderAll();
    if (wasActive && state.turnOrder.length > 1) {
      beginTurn();
    }
  }

  // Allow a human player to exit mid-game ONLY in Individual (FFA) mode
  function exitHumanPlayer(playerId) {
    if (state.mode !== 'ffa' || state.phase === 'gameover' || state.phase === 'setup') return;
    const player = state.players[playerId];
    if (!player || player.isAI || player.exited) return;
    selectedLeavePlayerId = playerId;
    renderLeavePlayersGrid();
    leaveLobbyModal.hidden = false;
  }

  // Store skin filter tabs
  document.querySelectorAll('#skin-filter-tabs .skin-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#skin-filter-tabs .skin-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeSkinFilter = btn.dataset.skinFilter;
      renderStoreSkins();
    });
  });

  // ---- Initialize ----
  buildBoardCells();
  renderBaseArrows();
  renderSetupSeats();
  renderPlayerCards();

  // Hide Online multiplayer entry points cleanly when ONLINE_MULTIPLAYER_ENABLED === false
  if (!ONLINE_MULTIPLAYER_ENABLED) {
    const onlineCard = document.getElementById('btn-open-online');
    if (onlineCard) onlineCard.hidden = true;
    const modeGrid = document.querySelector('.lobby-mode-cards');
    if (modeGrid) modeGrid.classList.add('single-mode');
    const onlineRoom = document.getElementById('online-room-box');
    if (onlineRoom) onlineRoom.hidden = true;
  }

  // Register PWA Service Worker for offline installability (GitHub Pages compatible relative path)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  currentUser = ensureUserDefaults(loadUser());
  if (currentUser && currentUser.signedIn !== false) {
    syncLobbyUI();
    showScreen('lobby');
  } else {
    showScreen('auth');
  }
})();
