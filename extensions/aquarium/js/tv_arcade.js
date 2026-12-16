// Sea Salt Cottage TV Console — 100% Pure Frontend JS Classic 2-Player Games with Xiaofeiyu (ZERO AI API!)
// Cartridge 1 (Default): Gomoku 13x13 (Rice vs Blue Whale)
//   - Exact 9-cell line pattern classifier (dead-line filter, jump-4, jump-3, double-3, 4-3 killer)
//   - 3-ply / 4-ply Alpha-Beta search with heuristic move ordering (<45ms/move)
//   - 3 Difficulties: 🐟 迷糊（休闲） / 🐳 认真（适中） / 👑 棋圣（挑战）
// Cartridge 2: Air Hockey 1v1 (5-point arcade match)
//   - 45° Corner Bumpers + 2-substep double wall-clamp + pinch-escape impulse (0 clipping!)
//   - Attack/Defend/Retreat state-machine AI (never pins puck in corners!)
//   - 45-frame stuck watchdog (100% deadlock-proof!)
(function () {
  'use strict';

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k === 'onclick') node.addEventListener('click', v);
      else if (k.startsWith('data-')) node.setAttribute(k, v);
      else if (v !== undefined && v !== null) node[k] = v;
    }
    for (const c of children) {
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  const GOMOKU_LINES = {
    start: [
      '白饭对蓝鲸开局啦！你先下，本鱼可要认真咯～🐳',
      '棋盘摆好啦！放马过来吧～🍚',
    ],
    think: [
      '唔…让本鱼想一想…🤔',
      '等一下下，本鱼摇摇尾巴找个好位置～🐳',
    ],
    normal: [
      '嘿嘿，本鱼蓝鲸落子！轮到你啦～🐳',
      '这一步攻守兼备，请接招！✨',
      '本鱼已经看穿你的布局啦，小心防守哟～',
    ],
    blocked: [
      '休想偷袭！差一点就让你连上啦！😤',
      '嘿嘿，精准拦截！想连五可没那么容易～🛡️',
    ],
    threat: [
      '哼哼，本鱼摆好连攻阵型啦，快防守呀！⚡',
      '小心咯，蓝鲸军团已经叫杀啦～🐳',
    ],
    playerWin: [
      '呜哇输掉啦！你棋艺太高超了，赏本鱼一碗白饭再战一局嘛～🍚',
      '服了服了！吃口大白饭补补脑力，咱们再来一局！🥺',
    ],
    fishWin: [
      '耶！！蓝鲸五连绝杀！本鱼今天是海盐小屋棋圣～🎉🐳',
      '赢啦赢啦！本鱼最后这手帅不帅～✨',
    ],
    draw: [
      '平局耶！咱们俩棋逢对手，再来一局分高下吧～',
    ],
    undo: [
      '好嘛好嘛，让你悔一步棋，本鱼最大方啦～🐟',
    ],
  };

  const HOCKEY_LINES = {
    start: '5 分制开赛！拖动下半场白饭球拍攻门，先轻松进一球吧～🏒',
    diffEasy: '迷糊模式开启～本鱼眯着眼守门，快直推得分吧！🐟💤',
    diffMedium: '认真模式！四角弹性挡板就位，有来有回打一场～🐳',
    diffKing: '护目镜戴好！球王小肥鱼上线，看本鱼预判扑救～👑⚡',
    playerGoal: [
      '哎呀没拦住！漂亮进球，本鱼再来接招～😖',
      '呜哇被进了一球！你手感好好呀～💦',
    ],
    fishGoal: [
      '漂亮反弹进洞！本鱼这记海盐直球帅不帅～🎉',
      '得分啦！小蓝鲸顺手回击一球～🐳✨',
    ],
    playerWin: '你赢下冰球赛啦！反应超快，赏本鱼一碗白饭补充体力吧～🍚',
    fishWin: '哈哈 5 分拿下！再来一局切磋切磋吧～🏆',
  };

  const HOCKEY_DIFF_CFG = {
    easy: {
      label: '🐟 迷糊·休闲',
      fishR: 20,
      fishSpd: 1.25,
      retreatSpd: 1.40,
      strikeSpd: 1.50,
      maxPuckSpd: 4.2,
      smashMul: 0.72,
      predict: false,
      predictNoise: 0,
      strikeZoneMaxY: 0.34,
      trackLerp: 0.30,
      reactDelay: 18,
      wanderAmp: 26,
    },
    medium: {
      label: '🐳 认真·适中',
      fishR: 22,
      fishSpd: 2.15,
      retreatSpd: 2.35,
      strikeSpd: 2.45,
      maxPuckSpd: 5.6,
      smashMul: 0.85,
      predict: false,
      predictNoise: 0,
      strikeZoneMaxY: 0.38,
      trackLerp: 0.65,
      reactDelay: 8,
      wanderAmp: 8,
    },
    king: {
      label: '👑 球王·挑战',
      fishR: 23,
      fishSpd: 3.35,
      retreatSpd: 3.55,
      strikeSpd: 3.75,
      maxPuckSpd: 7.3,
      smashMul: 1.00,
      predict: true,
      predictNoise: 15,
      strikeZoneMaxY: 0.43,
      trackLerp: 0.92,
      reactDelay: 2,
      wanderAmp: 0,
    },
  };

  // =========================================================================
  // UPGRADED PURE-JS GOMOKU 13x13 ENGINE (Exact 9-Cell Patterns + Alpha-Beta)
  // =========================================================================
  const N = 13;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  function createEmptyBoard() {
    return Array.from({ length: N }, () => new Uint8Array(N));
  }

  function inBounds(r, c) {
    return r >= 0 && r < N && c >= 0 && c < N;
  }

  function checkWinnerAt(board, r, c, player) {
    for (const [dr, dc] of DIRS) {
      const cells = [[r, c]];
      for (let step = 1; step < 5; step++) {
        const nr = r + dr * step, nc = c + dc * step;
        if (inBounds(nr, nc) && board[nr][nc] === player) cells.push([nr, nc]);
        else break;
      }
      for (let step = 1; step < 5; step++) {
        const nr = r - dr * step, nc = c - dc * step;
        if (inBounds(nr, nc) && board[nr][nc] === player) cells.unshift([nr, nc]);
        else break;
      }
      if (cells.length >= 5) return cells.slice(0, 5);
    }
    return null;
  }

  // Exact 9-cell line classifier around (r, c) assuming board[r][c] is placed by `player`.
  // Returns category code:
  //   6 = FIVE (11111)
  //   5 = OPEN_FOUR (011110 or >=2 immediate winning cells on this line)
  //   4 = RUSH_FOUR (straight 211110 / 011112 OR jump 10111 / 11011 / 11101 -> 1 immediate winning cell)
  //   3 = LIVE_THREE (straight 011100/001110 OR jump 010110/011010 -> 1 more stone makes >=2 winning cells)
  //   2 = SLEEP_THREE (1 more stone makes a Rush Four, usable span >= 5)
  //   1 = LIVE_TWO (1 more stone makes a Live Three)
  //   0 = DEAD_OR_WEAK (usable span < 5 -> strictly 0!)
  const _lineBuf = new Uint8Array(9);

  function countWinCellsIn9(buf, player) {
    // Count how many distinct empty cells in buf[0..8] would complete a 5-in-a-row if filled by player
    let wins = 0;
    for (let i = 0; i < 9; i++) {
      if (buf[i] !== 0) continue;
      buf[i] = player;
      // Check if any 5-window covering i is all `player`
      let run = 0;
      let maxRun = 0;
      for (let k = 0; k < 9; k++) {
        if (buf[k] === player) {
          run++;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
      }
      buf[i] = 0;
      if (maxRun >= 5) wins++;
    }
    return wins;
  }

  function hasFiveIn9(buf, player) {
    let run = 0;
    for (let k = 0; k < 9; k++) {
      if (buf[k] === player) {
        if (++run >= 5) return true;
      } else {
        run = 0;
      }
    }
    return false;
  }

  function classifyAxis9(board, r, c, dr, dc, player) {
    const opp = 3 - player;
    // Extract 9 cells centered at (r, c)
    for (let d = -4; d <= 4; d++) {
      if (d === 0) {
        _lineBuf[4] = player;
      } else {
        const nr = r + dr * d;
        const nc = c + dc * d;
        _lineBuf[d + 4] = inBounds(nr, nc) ? board[nr][nc] : opp;
      }
    }

    // 1. Dead-line filter: compute contiguous non-opponent span containing center (index 4)
    let lo = 4;
    while (lo > 0 && _lineBuf[lo - 1] !== opp) lo--;
    let hi = 4;
    while (hi < 8 && _lineBuf[hi + 1] !== opp) hi++;
    if (hi - lo + 1 < 5) return 0; // Strictly dead line -> 0 points!

    // 2. Five-in-a-row check
    if (hasFiveIn9(_lineBuf, player)) return 6;

    // 3. Immediate winning cells check -> Open Four (>=2) or Straight/Jump Rush Four (==1)
    const winCells = countWinCellsIn9(_lineBuf, player);
    if (winCells >= 2) return 5; // OPEN_FOUR (011110 or double-jump 1011101)
    if (winCells === 1) return 4; // RUSH_FOUR (straight 211110/011112 OR jump 10111/11011/11101)

    // 4. One-move lookahead on this 9-cell axis for Live Three (straight/jump) & Sleep Three
    let makesOpenFour = false;
    let makesRushFour = false;
    let selfCount = 0;
    for (let i = lo; i <= hi; i++) {
      if (_lineBuf[i] === player) selfCount++;
    }
    if (selfCount >= 3) {
      for (let i = lo; i <= hi; i++) {
        if (_lineBuf[i] !== 0) continue;
        _lineBuf[i] = player;
        const w2 = countWinCellsIn9(_lineBuf, player);
        _lineBuf[i] = 0;
        if (w2 >= 2) {
          makesOpenFour = true;
          break;
        }
        if (w2 === 1) makesRushFour = true;
      }
      if (makesOpenFour) return 3; // TRUE LIVE_THREE (011100 / 001110 / 010110 / 011010)
      if (makesRushFour) return 2; // SLEEP_THREE
    }

    // 5. Live Two (straight or jump two with open space to form a live-3)
    if (selfCount >= 2 && (hi - lo + 1) >= 6) {
      // Check if 2 self stones sit within distance 3 of center with room to make live-3
      let nearSelf = 0;
      for (let i = Math.max(lo, 1); i <= Math.min(hi, 7); i++) {
        if (_lineBuf[i] === player) nearSelf++;
      }
      if (nearSelf >= 2 && _lineBuf[lo] === 0 && _lineBuf[hi] === 0) return 1;
    }

    return 0;
  }

  function evaluatePointDetailed(board, r, c, player) {
    let fives = 0;
    let openFours = 0;
    let rushFours = 0;
    let liveThrees = 0;
    let sleepThrees = 0;
    let liveTwos = 0;

    for (let d = 0; d < 4; d++) {
      const cls = classifyAxis9(board, r, c, DIRS[d][0], DIRS[d][1], player);
      if (cls === 6) fives++;
      else if (cls === 5) openFours++;
      else if (cls === 4) rushFours++;
      else if (cls === 3) liveThrees++;
      else if (cls === 2) sleepThrees++;
      else if (cls === 1) liveTwos++;
    }

    let score = 0;
    if (fives >= 1) score = 10000000;
    else if (openFours >= 1) score = 1500000;
    else if (rushFours >= 2) score = 1350000;                    // Double rush-4 (unstoppable!)
    else if (rushFours >= 1 && liveThrees >= 1) score = 1100000; // 4-3 killer!
    else if (liveThrees >= 2) score = 480000;                    // Double live-3 killer!
    else {
      score =
        rushFours * 58000 +
        liveThrees * 36000 +
        sleepThrees * 3200 +
        (liveTwos >= 2 ? 5200 : liveTwos * 1100);
    }

    return { score, fives, openFours, rushFours, liveThrees, sleepThrees, liveTwos };
  }

  // Fast full-board static evaluation across all 60 lines on 13x13 (<0.08ms)
  const ALL_LINES = (() => {
    const lines = [];
    // Horizontal & Vertical
    for (let i = 0; i < N; i++) {
      const h = [], v = [];
      for (let j = 0; j < N; j++) { h.push([i, j]); v.push([j, i]); }
      lines.push(h, v);
    }
    // Diagonals (length >= 5)
    for (let k = -(N - 5); k <= N - 5; k++) {
      const d1 = [], d2 = [];
      for (let r = 0; r < N; r++) {
        const c1 = r - k;
        if (c1 >= 0 && c1 < N) d1.push([r, c1]);
        const c2 = (N - 1 - r) - k;
        if (c2 >= 0 && c2 < N) d2.push([r, c2]);
      }
      if (d1.length >= 5) lines.push(d1);
      if (d2.length >= 5) lines.push(d2);
    }
    return lines;
  })();

  function scoreOneLineStats(arr, len, player) {
    const opp = 3 - player;
    let pts = 0;
    let fives = 0, openFours = 0, rushFours = 0, liveThrees = 0;
    let i = 0;
    while (i < len) {
      if (arr[i] === opp) { i++; continue; }
      const segStart = i;
      while (i < len && arr[i] !== opp) i++;
      const segLen = i - segStart;
      if (segLen < 5) continue; // Dead segment!

      let segSelf = 0;
      let maxRun = 0, curRun = 0;
      for (let k = segStart; k < i; k++) {
        if (arr[k] === player) {
          segSelf++;
          if (++curRun > maxRun) maxRun = curRun;
        } else {
          curRun = 0;
        }
      }
      if (segSelf === 0) continue;
      if (maxRun >= 5) {
        fives++;
        pts += 5000000;
        continue;
      }

      // Slide 5-window across live segment (captures BOTH straight & jump patterns!)
      let cnt = 0;
      let w4 = 0, w3 = 0, w2 = 0;
      for (let k = segStart; k < segStart + 5; k++) if (arr[k] === player) cnt++;
      if (cnt === 4) w4++; else if (cnt === 3) w3++; else if (cnt === 2) w2++;

      for (let k = segStart + 5; k < i; k++) {
        if (arr[k] === player) cnt++;
        if (arr[k - 5] === player) cnt--;
        if (cnt === 4) w4++; else if (cnt === 3) w3++; else if (cnt === 2) w2++;
      }

      if (w4 >= 2 && maxRun === 4) {
        openFours++;
        pts += 220000;
      } else if (w4 >= 1) {
        rushFours++;
        pts += 28000 * w4;
      } else if (w3 >= 2 && segLen >= 6) {
        liveThrees++;
        pts += 14000 + (w3 - 2) * 3500;
      } else if (w3 === 1) {
        pts += 1800;
      }

      if (w2 >= 2) pts += 680 + (w2 - 2) * 160;
      else if (w2 === 1) pts += 110;
    }
    return { pts, fives, openFours, rushFours, liveThrees };
  }

  const _scanBuf = new Uint8Array(N);

  function evaluateBoard(board, aiPlayer, nextTurn, atkBias = 1.06) {
    const opp = 3 - aiPlayer;
    let aiPts = 0, oppPts = 0;
    let aiFive = 0, aiO4 = 0, aiR4 = 0, aiL3 = 0;
    let opFive = 0, opO4 = 0, opR4 = 0, opL3 = 0;

    for (let l = 0; l < ALL_LINES.length; l++) {
      const line = ALL_LINES[l];
      const len = line.length;
      for (let k = 0; k < len; k++) _scanBuf[k] = board[line[k][0]][line[k][1]];
      const a = scoreOneLineStats(_scanBuf, len, aiPlayer);
      aiPts += a.pts; aiFive += a.fives; aiO4 += a.openFours; aiR4 += a.rushFours; aiL3 += a.liveThrees;
      const o = scoreOneLineStats(_scanBuf, len, opp);
      oppPts += o.pts; opFive += o.fives; opO4 += o.openFours; opR4 += o.rushFours; opL3 += o.liveThrees;
    }

    // Tempo-aware tactical resolution at leaf!
    if (aiFive > 0) return 9000000;
    if (opFive > 0) return -9000000;

    if (nextTurn === aiPlayer) {
      if (aiO4 > 0 || aiR4 > 0) return 3500000 + aiPts; // AI completes 5 immediately!
      if (opO4 > 0 || opR4 >= 2) return -2200000 - oppPts;
      if (aiL3 > 0 && opR4 === 0) aiPts += 320000 + (aiL3 >= 2 ? 250000 : 0);
      if (opL3 >= 2 && aiL3 === 0) oppPts += 260000;
    } else {
      if (opO4 > 0 || opR4 > 0) return -3500000 - oppPts; // Opponent completes 5 immediately!
      if (aiO4 > 0 || aiR4 >= 2) return 2200000 + aiPts;
      if (opL3 > 0 && aiR4 === 0) oppPts += 320000 + (opL3 >= 2 ? 250000 : 0);
      if (aiL3 >= 2 && opL3 === 0) aiPts += 260000;
    }

    return aiPts * atkBias - oppPts;
  }

  function generateCandidates(board, currentPlayer, maxCount = 12) {
    const opp = 3 - currentPlayer;
    const list = [];
    let hasStones = false;

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (board[r][c] !== 0) { hasStones = true; continue; }
        let near = false;
        for (let dr = -2; dr <= 2 && !near; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr, nc = c + dc;
            if (inBounds(nr, nc) && board[nr][nc] !== 0) { near = true; break; }
          }
        }
        if (!near) continue;

        const atk = evaluatePointDetailed(board, r, c, currentPlayer);
        const def = evaluatePointDetailed(board, r, c, opp);
        const centerBonus = Math.max(0, 12 - (Math.abs(r - 6) + Math.abs(c - 6))) * 6;
        const priority = atk.score * 1.10 + def.score * 1.04 + centerBonus;
        list.push({ r, c, priority, atk, def });
      }
    }

    if (!hasStones) return [{ r: 6, c: 6, priority: 100, atk: { score: 0 }, def: { score: 0 } }];
    list.sort((a, b) => b.priority - a.priority);
    return list.slice(0, maxCount);
  }

  function alphaBeta(board, depth, alpha, beta, maximizing, aiPlayer, deadlineMs, atkBias) {
    const curPlayer = maximizing ? aiPlayer : (3 - aiPlayer);
    if (depth <= 0 || performance.now() > deadlineMs) {
      return evaluateBoard(board, aiPlayer, curPlayer, atkBias);
    }

    const width = depth >= 3 ? 12 : (depth === 2 ? 10 : 8);
    const cands = generateCandidates(board, curPlayer, width);
    if (!cands.length) return 0;

    // Immediate tactical win cutoff (check ALL candidates, not just cands[0]!)
    if (cands.some((m) => m.atk.fives >= 1)) {
      return maximizing ? (8000000 + depth * 10000) : -(8000000 + depth * 10000);
    }

    // If opponent has an immediate 5-in-a-row threat, only consider moves that block it!
    let moves = cands;
    const oppFives = cands.filter((m) => m.def.fives >= 1);
    if (oppFives.length > 0) {
      moves = oppFives;
    }

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        board[m.r][m.c] = curPlayer;
        const val = alphaBeta(board, depth - 1, alpha, beta, false, aiPlayer, deadlineMs, atkBias);
        board[m.r][m.c] = 0;
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        board[m.r][m.c] = curPlayer;
        const val = alphaBeta(board, depth - 1, alpha, beta, true, aiPlayer, deadlineMs, atkBias);
        board[m.r][m.c] = 0;
        if (val < best) best = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function pickXiaofeiyuMove(board, difficulty = 'medium', aiPlayer = 2) {
    const t0 = performance.now();
    const opp = 3 - aiPlayer;
    const rootCands = generateCandidates(board, aiPlayer, 14);
    if (!rootCands.length) return { r: 6, c: 6, atk: { score: 0 }, def: { score: 0 }, elapsedMs: 0 };

    // 1. Instant Forced Tactical Checks (all difficulties respect immediate wins & critical blocks)
    // (a) Immediate AI 5-in-a-row win
    const aiWin = rootCands.find((m) => m.atk.fives >= 1);
    if (aiWin) return { ...aiWin, reason: 'win', elapsedMs: performance.now() - t0 };

    // (b) Must block opponent immediate 5-in-a-row (straight 4 OR jump-4 like 11011 / 10111!)
    const oppWin = rootCands.find((m) => m.def.fives >= 1);
    if (oppWin) return { ...oppWin, reason: 'block_five', elapsedMs: performance.now() - t0 };

    // Easy mode ("迷糊小肥鱼"): 1-ply with gentle top-3 randomness (still blocks 5-in-a-row!)
    if (difficulty === 'easy') {
      const oppOpen4 = rootCands.find((m) => m.def.openFours >= 1 || m.def.rushFours >= 2);
      if (oppOpen4 && Math.random() < 0.72) {
        return { ...oppOpen4, reason: 'block', elapsedMs: performance.now() - t0 };
      }
      const pool = rootCands.slice(0, Math.min(3, rootCands.length));
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      return { ...chosen, reason: 'easy', elapsedMs: performance.now() - t0 };
    }

    // (c) Immediate unstoppable AI attack (Open-4, Double Rush-4, or 4-3 Killer!)
    const aiKiller = rootCands.find((m) => m.atk.score >= 1000000);
    if (aiKiller) return { ...aiKiller, reason: 'killer', elapsedMs: performance.now() - t0 };

    // (d) Opponent threatens unstoppable Open-4 / Double-4 / 4-3 on next turn (e.g. from straight/jump live-3!)
    const oppKillers = rootCands.filter((m) => m.def.score >= 1000000);
    let searchPool = rootCands;
    if (oppKillers.length > 0) {
      // Only consider blocking the opponent's killer OR counter-attacking with a forcing Rush-4!
      const counterForcing = rootCands.filter((m) => m.atk.rushFours >= 1);
      const merged = [];
      const seen = new Set();
      for (const m of [...oppKillers, ...counterForcing]) {
        const key = m.r * N + m.c;
        if (!seen.has(key)) { seen.add(key); merged.push(m); }
      }
      searchPool = merged.slice(0, 10);
    }

    // 2. Pure-JS Alpha-Beta Search (Medium = 3-ply, Master = 4-ply, strict <42ms budget)
    const isMaster = difficulty === 'master';
    const depth = isMaster ? 4 : 3;
    const atkBias = isMaster ? 1.15 : 1.06;
    const deadlineMs = t0 + (isMaster ? 40 : 34);

    let bestMove = searchPool[0];
    let bestVal = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (let i = 0; i < searchPool.length; i++) {
      const m = searchPool[i];
      board[m.r][m.c] = aiPlayer;
      const val = alphaBeta(board, depth - 1, alpha, beta, false, aiPlayer, deadlineMs, atkBias);
      board[m.r][m.c] = 0;

      // Tiny tie-breaker favoring stronger immediate heuristic priority
      const totalVal = val + m.priority * 0.0005;
      if (totalVal > bestVal) {
        bestVal = totalVal;
        bestMove = m;
      }
      if (val > alpha) alpha = val;
      if (performance.now() > deadlineMs && i >= 3) break;
    }

    const reason = bestMove.def.score >= 30000 ? 'block' : (bestMove.atk.score >= 30000 ? 'threat' : 'normal');
    return { ...bestMove, reason, searchScore: bestVal, elapsedMs: performance.now() - t0 };
  }

  // =========================================================================
  // UPGRADED AIR HOCKEY 1v1 PHYSICS ENGINE (Corner Bumpers + Pinch-Escape + Watchdog)
  // =========================================================================
  const HK_W = 320;
  const HK_H = 440;
  const HK_WALL = 6;
  const HK_CORNER = 34; // 45-degree corner bumper inset (px)
  const HK_GOAL_W = 132; // Widened goal for friendlier scoring angles
  const HK_GOAL_LEFT = (HK_W - HK_GOAL_W) / 2;
  const HK_GOAL_RIGHT = HK_GOAL_LEFT + HK_GOAL_W;
  const SQRT1_2 = Math.SQRT1_2;

  function createHockeySimState(difficulty = 'easy') {
    const diff = HOCKEY_DIFF_CFG[difficulty] ? difficulty : 'easy';
    const cfg = HOCKEY_DIFF_CFG[diff];
    const dirX = Math.random() < 0.5 ? -1 : 1;
    return {
      w: HK_W,
      h: HK_H,
      difficulty: diff,
      playerScore: 0,
      fishScore: 0,
      winner: 0,
      matchCounted: false,
      bubble: diff === 'easy' ? HOCKEY_LINES.diffEasy : HOCKEY_LINES.start,
      puck: { x: HK_W / 2, y: HK_H / 2, vx: dirX * (1.4 + Math.random() * 0.5), vy: 2.0 + Math.random() * 0.4, r: 13 },
      player: { x: HK_W / 2, y: HK_H - 64, r: 26, targetX: HK_W / 2, targetY: HK_H - 64 },
      fish: { x: HK_W / 2, y: 54, r: cfg.fishR, strikeCooldown: 0 },
      trail: [],
      pauseFrames: 20,
      frameCount: 0,
      puckHist: [],
      predErr: 0,
      // 45-frame stuck watchdog ring buffer
      watchdogHist: [],
      slowFrames: 0,
      watchdogTriggers: 0,
      pinchEscapes: 0,
      lastHitSfxMs: 0,
      lastWallSfxMs: 0,
    };
  }

  // Exact wall-bounce X prediction for King difficulty interception!
  function predictPuckXAtY(p, targetY) {
    if (p.vy >= -0.25) return p.x;
    const t = (targetY - p.y) / p.vy;
    if (t <= 0 || t > 90) return p.x;
    const minX = HK_WALL + p.r;
    const maxX = HK_W - HK_WALL - p.r;
    const span = maxX - minX;
    let raw = (p.x - minX) + p.vx * t;
    // Reflect cleanly across [0, span]
    const period = span * 2;
    raw = ((raw % period) + period) % period;
    if (raw > span) raw = period - raw;
    return minX + raw;
  }

  function clampCircleToCorners(obj, reflectVel = false) {
    const r = obj.r;
    const minX = HK_WALL + r;
    const maxX = HK_W - HK_WALL - r;
    const minY = HK_WALL + r;
    const maxY = HK_H - HK_WALL - r;
    let touched = false;

    // 4 Corner 45-degree beveled bumpers:
    // For top-left corner: (x - WALL) + (y - WALL) >= CORNER + r * sqrt(2)
    const minSum = HK_CORNER + r * Math.SQRT2;
    const corners = [
      // Top-Left: inward normal (+s, +s)
      { val: (obj.x - HK_WALL) + (obj.y - HK_WALL), nx: SQRT1_2, ny: SQRT1_2 },
      // Top-Right: inward normal (-s, +s)
      { val: (HK_W - HK_WALL - obj.x) + (obj.y - HK_WALL), nx: -SQRT1_2, ny: SQRT1_2 },
      // Bottom-Left: inward normal (+s, -s)
      { val: (obj.x - HK_WALL) + (HK_H - HK_WALL - obj.y), nx: SQRT1_2, ny: -SQRT1_2 },
      // Bottom-Right: inward normal (-s, -s)
      { val: (HK_W - HK_WALL - obj.x) + (HK_H - HK_WALL - obj.y), nx: -SQRT1_2, ny: -SQRT1_2 },
    ];

    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      if (c.val < minSum) {
        const push = (minSum - c.val) * SQRT1_2 + 0.35;
        obj.x += c.nx * push;
        obj.y += c.ny * push;
        touched = true;
        if (reflectVel) {
          const vn = obj.vx * c.nx + obj.vy * c.ny;
          if (vn < 0) {
            obj.vx -= 1.92 * vn * c.nx;
            obj.vy -= 1.92 * vn * c.ny;
          }
          // Guarantee gentle outward roll so puck never lingers along corner rail
          const newVn = obj.vx * c.nx + obj.vy * c.ny;
          if (newVn < 2.2) {
            obj.vx += c.nx * (2.4 - newVn);
            obj.vy += c.ny * (2.4 - newVn);
          }
        }
      }
    }

    // Straight walls clamp (for paddles or non-goal puck clamp)
    if (!reflectVel) {
      if (obj.x < minX) { obj.x = minX; touched = true; }
      if (obj.x > maxX) { obj.x = maxX; touched = true; }
      if (obj.y < minY) { obj.y = minY; touched = true; }
      if (obj.y > maxY) { obj.y = maxY; touched = true; }
    }
    return touched;
  }

  function clampPuckWallsAndGoals(sim, checkGoals) {
    const p = sim.puck;
    let wallTouched = false;
    let goalScored = 0; // 1 = player scored (top goal), 2 = fish scored (bottom goal)

    // Left & Right walls
    if (p.x - p.r < HK_WALL) {
      p.x = HK_WALL + p.r;
      if (p.vx < 0) p.vx = -p.vx * 0.96;
      wallTouched = true;
    } else if (p.x + p.r > HK_W - HK_WALL) {
      p.x = HK_W - HK_WALL - p.r;
      if (p.vx > 0) p.vx = -p.vx * 0.96;
      wallTouched = true;
    }

    const inGoalX = p.x > HK_GOAL_LEFT + p.r * 0.35 && p.x < HK_GOAL_RIGHT - p.r * 0.35;

    // Top & Bottom walls / Goals
    if (p.y - p.r < HK_WALL) {
      if (checkGoals && inGoalX) {
        goalScored = 1;
      } else {
        p.y = HK_WALL + p.r;
        if (p.vy < 0) p.vy = -p.vy * 0.96;
        wallTouched = true;
      }
    } else if (p.y + p.r > HK_H - HK_WALL) {
      if (checkGoals && inGoalX) {
        goalScored = 2;
      } else {
        p.y = HK_H - HK_WALL - p.r;
        if (p.vy > 0) p.vy = -p.vy * 0.96;
        wallTouched = true;
      }
    }

    // 45° Corner Bumpers
    if (!goalScored) {
      if (clampCircleToCorners(p, true)) wallTouched = true;
      // Final hard safety guard so puck NEVER exits [WALL+r, W-WALL-r] or [WALL+r, H-WALL-r]
      if (p.x < HK_WALL + p.r) { p.x = HK_WALL + p.r; p.vx = Math.abs(p.vx); wallTouched = true; }
      if (p.x > HK_W - HK_WALL - p.r) { p.x = HK_W - HK_WALL - p.r; p.vx = -Math.abs(p.vx); wallTouched = true; }
      if (!inGoalX) {
        if (p.y < HK_WALL + p.r) { p.y = HK_WALL + p.r; p.vy = Math.abs(p.vy); wallTouched = true; }
        if (p.y > HK_H - HK_WALL - p.r) { p.y = HK_H - HK_WALL - p.r; p.vy = -Math.abs(p.vy); wallTouched = true; }
      }
    }
    return { wallTouched, goalScored };
  }

  function collidePaddle(puck, pad, padVx, padVy, maxSpd = 9.2, smashMul = 1.0) {
    const dx = puck.x - pad.x;
    const dy = puck.y - pad.y;
    const dist = Math.hypot(dx, dy);
    const minDist = puck.r + pad.r;
    if (dist >= minDist) return 0;

    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : (pad.y < HK_H / 2 ? 1 : -1);
    puck.x = pad.x + nx * (minDist + 0.5);
    puck.y = pad.y + ny * (minDist + 0.5);

    const rvx = puck.vx - padVx;
    const rvy = puck.vy - padVy;
    const relSpd = Math.hypot(rvx, rvy);
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      puck.vx -= 1.88 * vn * nx;
      puck.vy -= 1.88 * vn * ny;
    }
    puck.vx = (puck.vx + padVx * 0.48) * smashMul;
    puck.vy = (puck.vy + padVy * 0.48) * smashMul;

    const spd = Math.hypot(puck.vx, puck.vy);
    const minSpd = Math.min(2.6, maxSpd * 0.62);
    if (spd > maxSpd) {
      puck.vx = (puck.vx / spd) * maxSpd;
      puck.vy = (puck.vy / spd) * maxSpd;
    } else if (spd < minSpd) {
      puck.vx = nx * minSpd;
      puck.vy = ny * minSpd;
    }
    return Math.max(1.5, relSpd);
  }

  function serveHockeyPuck(sim, towardPlayer = true) {
    sim.puck.x = HK_W / 2;
    sim.puck.y = HK_H / 2;
    const dirX = Math.random() < 0.5 ? -1 : 1;
    sim.puck.vx = dirX * (1.4 + Math.random() * 0.5);
    sim.puck.vy = (towardPlayer ? 1 : -1) * (2.0 + Math.random() * 0.4);
    sim.trail = [];
    sim.puckHist = [];
    sim.watchdogHist = [];
    sim.slowFrames = 0;
    sim.pauseFrames = 20;
  }

  function stepHockeyPhysics(sim, onScoreChange = null, playSfx = false) {
    const p = sim.puck;
    const pl = sim.player;
    const fi = sim.fish;
    const cfg = HOCKEY_DIFF_CFG[sim.difficulty] || HOCKEY_DIFF_CFG.easy;
    fi.r = cfg.fishR;
    sim.frameCount = (sim.frameCount || 0) + 1;
    if (!sim.puckHist) sim.puckHist = [];
    sim.puckHist.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });
    if (sim.puckHist.length > 26) sim.puckHist.shift();

    // Refresh gentle prediction noise for King mode every ~20 frames (±15px)
    if (cfg.predictNoise > 0 && sim.frameCount % 20 === 1) {
      sim.predErr = (Math.random() * 2 - 1) * cfg.predictNoise;
    }

    // 1. Player paddle movement (clamped strictly inside lower half & corner bumpers)
    const prevPlX = pl.x, prevPlY = pl.y;
    pl.x += (pl.targetX - pl.x) * 0.52;
    pl.y += (pl.targetY - pl.y) * 0.52;
    pl.y = Math.max(HK_H * 0.53, Math.min(HK_H - HK_WALL - pl.r, pl.y));
    clampCircleToCorners(pl, false);
    const plVx = pl.x - prevPlX;
    const plVy = pl.y - prevPlY;

    // 2. Friendly 3-Tier Xiaofeiyu Air Hockey AI State Machine (RETREAT / STRIKE / DEFEND — NEVER chases corners!)
    const prevFiX = fi.x, prevFiY = fi.y;
    if (fi.strikeCooldown > 0) fi.strikeCooldown--;

    // Reaction inertia: read delayed puck snapshot according to difficulty
    const delayIdx = Math.max(0, sim.puckHist.length - 1 - (cfg.reactDelay || 0));
    const dp = sim.puckHist[delayIdx] || p;
    const wanderOffset = cfg.wanderAmp ? Math.sin(sim.frameCount * 0.045) * cfg.wanderAmp : 0;

    const puckInTopCorner = p.y < 92 && (p.x < 72 || p.x > HK_W - 72);
    const puckBehindFish = p.y < fi.y - 2;
    const puckInSafeStrikeZone = dp.y >= 72 && dp.y <= HK_H * cfg.strikeZoneMaxY && dp.x >= 60 && dp.x <= HK_W - 60;

    let wantX = HK_W * 0.5;
    let wantY = 48;
    let maxFishSpd = cfg.fishSpd;

    if (puckBehindFish || puckInTopCorner || fi.strikeCooldown > 0) {
      // RETREAT: step back cleanly to goalie stance, let corner bumper feed puck out!
      const trackX = cfg.predict ? (predictPuckXAtY(dp, 50) + (sim.predErr || 0)) : dp.x;
      wantX = HK_W * 0.5 + Math.max(-34, Math.min(34, (trackX - HK_W * 0.5) * 0.25)) + wanderOffset * 0.6;
      wantY = 44;
      maxFishSpd = cfg.retreatSpd;
    } else if (puckInSafeStrikeZone) {
      // STRIKE: intercept with difficulty-appropriate responsiveness
      wantX = cfg.predict
        ? (predictPuckXAtY(dp, Math.max(54, dp.y - 8)) + (sim.predErr || 0))
        : (dp.x + dp.vx * (sim.difficulty === 'easy' ? 0.3 : 1.8) + wanderOffset * 0.5);
      wantY = Math.min(HK_H * cfg.strikeZoneMaxY, dp.y - (sim.difficulty === 'king' ? 4 : 8));
      maxFishSpd = cfg.strikeSpd;
    } else {
      // DEFEND: relaxed goal coverage (wanderOffset prevents robotic center-line stonewalling!)
      const predX = cfg.predict
        ? (predictPuckXAtY(dp, 54) + (sim.predErr || 0))
        : (dp.x + dp.vx * (sim.difficulty === 'easy' ? 0.4 : 2.2));
      const blendedX = HK_W * 0.5 + (predX - HK_W * 0.5) * cfg.trackLerp + wanderOffset;
      wantX = Math.max(HK_GOAL_LEFT + 6, Math.min(HK_GOAL_RIGHT - 6, blendedX));
      wantY = sim.difficulty === 'king' ? 54 : 46;
      maxFishSpd = cfg.fishSpd;
    }

    wantX = Math.max(HK_WALL + fi.r + 22, Math.min(HK_W - HK_WALL - fi.r - 22, wantX));
    wantY = Math.max(HK_WALL + fi.r + 10, Math.min(HK_H * 0.46, wantY));

    const fdx = wantX - fi.x;
    const fdy = wantY - fi.y;
    const fd = Math.hypot(fdx, fdy);
    if (fd > 0.8) {
      const mv = Math.min(fd, maxFishSpd);
      fi.x += (fdx / fd) * mv;
      fi.y += (fdy / fd) * mv;
    }
    clampCircleToCorners(fi, false);
    const fiVx = fi.x - prevFiX;
    const fiVy = fi.y - prevFiY;

    if (sim.winner) return;
    if (sim.pauseFrames > 0) {
      sim.pauseFrames--;
      return;
    }

    // 3. Adaptive 2~3 substep integration (extra substep at high King speed for 0.00px clipping!)
    const curSpeed = Math.hypot(p.vx, p.vy);
    const substeps = curSpeed > 7.5 ? 3 : 2;
    const invSub = 1 / substeps;
    let scored = 0;
    const nowMs = playSfx ? performance.now() : 0;

    for (let sub = 0; sub < substeps; sub++) {
      p.x += p.vx * invSub;
      p.y += p.vy * invSub;
      p.vx *= Math.pow(0.997, invSub);
      p.vy *= Math.pow(0.997, invSub);

      // Pass 1: Wall & Corner collision
      const c1 = clampPuckWallsAndGoals(sim, true);
      if (c1.goalScored) { scored = c1.goalScored; break; }

      // Paddle collisions (velocity-scaled SFX + difficulty speed caps)
      const hitPlSpd = collidePaddle(p, pl, plVx, plVy, cfg.maxPuckSpd, 1.0);
      const hitFiSpd = collidePaddle(p, fi, fiVx, fiVy, cfg.maxPuckSpd, cfg.smashMul);
      if (hitFiSpd > 0) fi.strikeCooldown = sim.difficulty === 'king' ? 11 : 16;

      // Pass 2: MANDATORY post-paddle wall & corner clamp (0px border clipping even at King 11.5 speed!)
      const c2 = clampPuckWallsAndGoals(sim, true);
      if (c2.goalScored) { scored = c2.goalScored; break; }

      // SFX hooks (throttled cleanly across substeps)
      if (playSfx && window.__ROOM_AUDIO && window.__ROOM_AUDIO.sfx) {
        const hitSpd = Math.max(hitPlSpd, hitFiSpd);
        if (hitSpd > 0 && nowMs - sim.lastHitSfxMs > 45) {
          sim.lastHitSfxMs = nowMs;
          window.__ROOM_AUDIO.sfx.hockeyHit(hitSpd);
        } else if ((c1.wallTouched || c2.wallTouched) && nowMs - sim.lastWallSfxMs > 55) {
          sim.lastWallSfxMs = nowMs;
          window.__ROOM_AUDIO.sfx.hockeyBumper(Math.hypot(p.vx, p.vy));
        }
      }

      // Pinch-Escape Guarantee: puck simultaneously touched paddle & wall/corner -> eject toward center!
      if ((hitPlSpd > 0 || hitFiSpd > 0) && (c1.wallTouched || c2.wallTouched)) {
        const cx = HK_W * 0.5 - p.x;
        const cy = HK_H * 0.5 - p.y;
        const cl = Math.hypot(cx, cy) || 1;
        const nx = cx / cl;
        const ny = cy / cl;
        p.x += nx * 4.5;
        p.y += ny * 4.5;
        const escSpd = Math.min(4.0, cfg.maxPuckSpd * 0.85);
        p.vx = nx * escSpd + (Math.random() - 0.5) * 1.0;
        p.vy = ny * escSpd + (Math.random() - 0.5) * 1.0;
        clampPuckWallsAndGoals(sim, false);
        if (hitFiSpd > 0) fi.strikeCooldown = 20;
        sim.pinchEscapes++;
      }
    }

    if (scored === 1) {
      sim.playerScore++;
      if (playSfx && window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.hockeyGoal(true);
      if (sim.playerScore >= 5) {
        sim.winner = 1;
        sim.bubble = HOCKEY_LINES.playerWin;
      } else {
        sim.bubble = pick(HOCKEY_LINES.playerGoal);
        serveHockeyPuck(sim, false);
      }
      onScoreChange && onScoreChange();
      return;
    } else if (scored === 2) {
      sim.fishScore++;
      if (playSfx && window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.hockeyGoal(false);
      if (sim.fishScore >= 5) {
        sim.winner = 2;
        sim.bubble = HOCKEY_LINES.fishWin;
      } else {
        sim.bubble = pick(HOCKEY_LINES.fishGoal);
        serveHockeyPuck(sim, true);
      }
      onScoreChange && onScoreChange();
      return;
    }

    // 4. Stuck Watchdog (45 frames ≈ 0.75s): if displacement envelope < 16px or puck stalls -> eject to center!
    sim.watchdogHist.push([p.x, p.y]);
    if (sim.watchdogHist.length > 45) sim.watchdogHist.shift();

    const curSpd = Math.hypot(p.vx, p.vy);
    if (curSpd < 0.65) sim.slowFrames++;
    else sim.slowFrames = 0;

    let stuck = false;
    if (sim.watchdogHist.length >= 45) {
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (let i = 0; i < sim.watchdogHist.length; i++) {
        const hx = sim.watchdogHist[i][0], hy = sim.watchdogHist[i][1];
        if (hx < minX) minX = hx;
        if (hx > maxX) maxX = hx;
        if (hy < minY) minY = hy;
        if (hy > maxY) maxY = hy;
      }
      if (Math.max(maxX - minX, maxY - minY) < 16) stuck = true;
    }
    if (sim.slowFrames >= 24) stuck = true;

    if (stuck) {
      const cx = HK_W * 0.5 - p.x;
      const cy = HK_H * 0.5 - p.y;
      const cl = Math.hypot(cx, cy) || 1;
      const jitter = (Math.random() - 0.5) * 0.45;
      const ang = Math.atan2(cy / cl, cx / cl) + jitter;
      const ejectSpd = Math.min(4.2, cfg.maxPuckSpd * 0.88);
      p.vx = Math.cos(ang) * ejectSpd;
      p.vy = Math.sin(ang) * ejectSpd;
      p.x += Math.cos(ang) * 3.0;
      p.y += Math.sin(ang) * 3.0;
      clampPuckWallsAndGoals(sim, false);
      sim.watchdogHist = [];
      sim.slowFrames = 0;
      sim.watchdogTriggers++;
    }

    sim.trail.push([p.x, p.y]);
    if (sim.trail.length > 10) sim.trail.shift();
  }

  // =========================================================================
  // TV CONSOLE UI & CONTROLLERS
  // =========================================================================
  let backdrop = null;
  let modal = null;
  let bodyWrap = null;
  let activeGame = 'gomoku';
  let isOpenFlag = false;
  let boardResizeObs = null;

  const gState = {
    board: createEmptyBoard(),
    history: [],
    turn: 1,
    winner: 0,
    winLine: null,
    thinking: false,
    matchCounted: false,
    mailboxSent: false,
    difficulty: 'medium', // Default: 🐳 认真（适中）
    bubble: pick(GOMOKU_LINES.start),
    lastElapsedMs: 0,
    timer: null,
  };

  let hState = createHockeySimState('easy');
  let hockeyRaf = null;
  let hockeyRunning = false;

  function buildFishbowlMatchFeedback(game, winner) {
    const live = window.__FISHBOWL_HUD?.getLive?.() || null;
    const gameCn = game === 'hockey' ? '桌上冰球' : '五子棋';
    if (!live || !live.isAwake) {
      return `💤 希希睡着了（手机没开机），这局${gameCn}战绩已放进门口鱼邮筒，她醒来就看`;
    }
    if (live.effectiveState === 'playing_game' || live.effectiveState === 'browsing_social') {
      const gn = live.gameStatus?.gameName ? `《${live.gameStatus.gameName}》` : '手机';
      return `🎮 她正抱着手机打${gn}呢，这局${gameCn}战绩已塞进邮筒，这把打完她翻邮筒算账`;
    }
    if (live.effectiveState !== 'in_room_free') {
      return `📮 希希正忙着别的事，这局${gameCn}战绩已放进门口鱼邮筒，待会儿看`;
    }
    return winner === 1
      ? `📮 这局${gameCn}你赢了！战绩已塞进门口鱼邮筒，等她手机真回信～`
      : `📮 这局${gameCn}战绩已自动放进门口鱼邮筒，等她手机真回信～`;
  }

  function emitMatchResultToMailbox(game, sim) {
    if (!sim || !sim.winner || sim.mailboxSent) return;
    sim.mailboxSent = true;
    const fb = window.__FISHBOWL_HUD;
    if (!fb || !fb.submitMailboxEvent) return;
    if (game === 'gomoku') {
      const diffLabel = sim.difficulty === 'easy' ? '迷糊' : (sim.difficulty === 'master' ? '棋圣' : '认真');
      const moves = sim.history.length;
      const summary = sim.winner === 1
        ? `五子棋(${diffLabel}) ${moves} 步赢了小肥鱼`
        : (sim.winner === 2
          ? `五子棋(${diffLabel}) ${moves} 步惜败给小肥鱼`
          : `五子棋(${diffLabel}) ${moves} 步战平小肥鱼`);
      const detail = `难度：${diffLabel} · 总手数：${moves} 手 · 结果：${sim.winner === 1 ? '访客胜' : (sim.winner === 2 ? '小肥鱼胜' : '平局')}`;
      fb.submitMailboxEvent({
        kind: 'gomoku_result',
        summary,
        detail,
        payload: { game: 'gomoku', winner: sim.winner, difficulty: sim.difficulty, moves },
        silentToast: true,
      }).catch(() => {});
    } else if (game === 'hockey') {
      const diffLabel = sim.difficulty === 'easy' ? '迷糊' : (sim.difficulty === 'king' ? '球王' : '认真');
      const scoreText = `${sim.playerScore}:${sim.fishScore}`;
      const summary = sim.winner === 1
        ? `桌上冰球(${diffLabel}) ${scoreText} 赢了小肥鱼`
        : `桌上冰球(${diffLabel}) ${scoreText} 惜败给小肥鱼`;
      const detail = `难度：${diffLabel} · 比分：访客 ${sim.playerScore} ∶ ${sim.fishScore} 小肥鱼`;
      fb.submitMailboxEvent({
        kind: 'hockey_result',
        summary,
        detail,
        payload: { game: 'hockey', winner: sim.winner, difficulty: sim.difficulty, scoreText },
        silentToast: true,
      }).catch(() => {});
    }
  }

  function createPostMatchNoteRow(game, sim) {
    const row = el('div', { className: 'tv-note-drop-row', id: 'tvMatchNoteRow' });
    const input = el('input', {
      type: 'text',
      className: 'tv-note-input',
      id: 'tvMatchNoteInput',
      maxLength: 60,
      placeholder: '顺手附句战书/鼓励塞邮筒（可选）…',
    });
    const sendBtn = el('button', {
      type: 'button',
      className: 'sh-btn sm primary',
      id: 'tvMatchNoteBtn',
      onclick: async () => {
        const text = input.value.trim();
        if (!text) return;
        const fb = window.__FISHBOWL_HUD;
        if (!fb || !fb.submitMailboxEvent) return;
        sendBtn.disabled = true;
        try {
          const gameCn = game === 'hockey' ? '桌上冰球' : '五子棋';
          await fb.submitMailboxEvent({
            kind: sim.winner === 1 ? 'game_dare' : 'game_tip',
            summary: `${gameCn}赛后带话：「${text}」`,
            detail: `${gameCn}赛后给希希留话：${text}`,
            payload: { game, winner: sim.winner, note: text },
            silentToast: false,
          });
          input.value = '';
          sendBtn.textContent = '已塞进邮筒 ✓';
        } catch {
          sendBtn.disabled = false;
        }
      },
      textContent: '📮 附话塞邮筒',
    });
    row.append(input, sendBtn);
    return row;
  }

  function sync3DWallTV(on) {
    try {
      const r = window.__ROAM;
      if (r && r.interactions && r.interactions.tvGame && r.interactions.tvGame.setOn) {
        r.interactions.tvGame.setOn(!!on);
      }
    } catch {}
  }

  function triggerRewardRice(event) {
    close();
    if (window.__COMPANION_HUB && window.__COMPANION_HUB.feedRice) {
      window.__COMPANION_HUB.feedRice(event);
    }
  }

  function reportGamePlayOnce(game) {
    if (window.__COMPANION_HUB && window.__COMPANION_HUB.reportGamePlay) {
      window.__COMPANION_HUB.reportGamePlay(game);
    }
  }

  function fitActiveCanvas() {
    if (!isOpenFlag || !bodyWrap) return;
    const wrap = bodyWrap.querySelector('.tv-board-wrap');
    if (!wrap) return;
    const availW = Math.max(160, Math.floor(wrap.clientWidth) - 2);
    const availH = Math.max(160, Math.floor(wrap.clientHeight) - 2);
    if (activeGame === 'hockey') {
      const canvas = document.getElementById('tvHockeyCanvas');
      if (!canvas) return;
      const scale = Math.min(availW / HK_W, availH / HK_H, 1);
      const cssW = Math.max(140, Math.round(HK_W * scale));
      const cssH = Math.max(192, Math.round(HK_H * scale));
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';
    } else if (activeGame === 'gomoku') {
      const canvas = document.getElementById('tvGomokuCanvas');
      if (!canvas) return;
      // Leave 6px margin for 3px wood border on each side
      const size = Math.max(180, Math.floor(Math.min(availW - 6, availH - 6, 420)));
      canvas.style.width = size + 'px';
      canvas.style.height = size + 'px';
      drawGomokuBoard(canvas, size);
    }
  }

  function observeBoardWrap(wrap) {
    if (boardResizeObs) {
      try { boardResizeObs.disconnect(); } catch {}
      boardResizeObs = null;
    }
    if (typeof ResizeObserver !== 'undefined' && wrap) {
      boardResizeObs = new ResizeObserver(() => fitActiveCanvas());
      boardResizeObs.observe(wrap);
    }
  }

  function mountModal() {
    if (backdrop) return;
    bodyWrap = el('div', { className: 'tv-body', id: 'tvBody' });
    const header = el('div', { className: 'tv-header' }, [
      el('div', { className: 'tv-brand' }, [
        el('span', { className: 'tv-badge', textContent: '🎮' }),
        el('div', {}, [
          el('div', { className: 'tv-title', textContent: '海盐小屋电视游戏机' }),
          el('div', { className: 'tv-sub', textContent: '挑一款游戏，和小肥鱼玩一局吧！' }),
        ]),
      ]),
      el('div', { className: 'tv-cartridges' }, [
        el('button', {
          type: 'button',
          className: 'tv-cart-btn active',
          id: 'tvCartGomoku',
          onclick: () => switchGame('gomoku'),
          textContent: '🍚 五子棋 (0局)',
        }),
        el('button', {
          type: 'button',
          className: 'tv-cart-btn',
          id: 'tvCartHockey',
          onclick: () => switchGame('hockey'),
          textContent: '🏒 桌上冰球 (0局)',
        }),
      ]),
      el('button', {
        type: 'button',
        className: 'sh-close-btn',
        id: 'tvCloseBtn',
        onclick: close,
        textContent: '✕ 关电视',
      }),
    ]);

    modal = el('div', { id: 'tvModal', tabIndex: -1 }, [header, bodyWrap]);
    backdrop = el('div', { id: 'tvBackdrop' }, [modal]);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    for (const evt of ['wheel', 'mousedown', 'touchstart']) {
      backdrop.addEventListener(evt, (e) => e.stopPropagation());
    }
    document.body.appendChild(backdrop);

    window.addEventListener('resize', fitActiveCanvas);
    window.addEventListener('keydown', (e) => {
      if (!isOpenFlag) return;
      if (e.code === 'Escape') {
        close();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  function open(game = 'gomoku') {
    mountModal();
    if (window.__FISHBOWL_HUD && window.__FISHBOWL_HUD.closeMailbox) {
      window.__FISHBOWL_HUD.closeMailbox();
    }
    if (window.__COMPANION_HUB && window.__COMPANION_HUB.toggleStatsPopover) {
      window.__COMPANION_HUB.toggleStatsPopover(false);
    }
    if (window.__COMPANION_HUB && window.__COMPANION_HUB.close) {
      window.__COMPANION_HUB.close();
    }
    isOpenFlag = true;
    activeGame = game === 'hockey' ? 'hockey' : 'gomoku';
    document.body.classList.add('sh-modal-open');
    if (document.pointerLockElement) document.exitPointerLock();
    backdrop.classList.add('open');
    sync3DWallTV(true);
    if (window.__ROOM_AUDIO) {
      window.__ROOM_AUDIO.setArcadeMode(true);
      window.__ROOM_AUDIO.sfx.uiClick();
    }
    renderActiveGame();
  }

  function close() {
    isOpenFlag = false;
    stopHockeyLoop();
    if (boardResizeObs) {
      try { boardResizeObs.disconnect(); } catch {}
      boardResizeObs = null;
    }
    // Complete a pending reply even when the board is tucked away.
    sync3DWallTV(false);
    if (backdrop) backdrop.classList.remove('open');
    document.body.classList.remove('sh-modal-open');
    if (window.__ROOM_AUDIO) {
      window.__ROOM_AUDIO.setArcadeMode(false);
      window.__ROOM_AUDIO.sfx.uiClick();
    }
  }

  function switchGame(game) {
    stopHockeyLoop();
    activeGame = game === 'hockey' ? 'hockey' : 'gomoku';
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    renderActiveGame();
  }

  function syncCartridgeTabs() {
    const g = document.getElementById('tvCartGomoku');
    const h = document.getElementById('tvCartHockey');
    const stats = window.__COMPANION_HUB && window.__COMPANION_HUB.getStats ? window.__COMPANION_HUB.getStats() : null;
    const gp = (stats && stats.gamePlays) || { gomoku: 0, hockey: 0 };
    if (g) {
      g.classList.toggle('active', activeGame === 'gomoku');
      g.textContent = `🍚 五子棋 (${gp.gomoku || 0}局)`;
    }
    if (h) {
      h.classList.toggle('active', activeGame === 'hockey');
      h.textContent = `🏒 桌上冰球 (${gp.hockey || 0}局)`;
    }
  }

  // ---- GOMOKU UI ----
  function resetGomoku() {
    if (gState.timer) {
      clearTimeout(gState.timer);
      gState.timer = null;
    }
    gState.board = createEmptyBoard();
    gState.history = [];
    gState.turn = 1;
    gState.winner = 0;
    gState.winLine = null;
    gState.thinking = false;
    gState.matchCounted = false;
    gState.mailboxSent = false;
    gState.lastElapsedMs = 0;
    gState.bubble = pick(GOMOKU_LINES.start);
    renderGomokuView();
  }

  function undoGomoku() {
    if (gState.thinking || !gState.history.length) return;
    const last = gState.history.pop();
    if (last) gState.board[last.r][last.c] = 0;
    if (last && last.player === 2 && gState.history.length) {
      const prev = gState.history.pop();
      if (prev) gState.board[prev.r][prev.c] = 0;
    }
    gState.turn = 1;
    gState.winner = 0;
    gState.winLine = null;
    gState.bubble = pick(GOMOKU_LINES.undo);
    renderGomokuView();
  }

  function placeGomokuStone(r, c) {
    if (gState.winner || gState.thinking || gState.turn !== 1) return;
    if (!inBounds(r, c) || gState.board[r][c] !== 0) return;

    if (!gState.matchCounted) {
      gState.matchCounted = true;
      reportGamePlayOnce('gomoku');
    }

    gState.board[r][c] = 1;
    gState.history.push({ r, c, player: 1 });
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.gomokuStone(1);
    const win = checkWinnerAt(gState.board, r, c, 1);
    if (win) {
      gState.winner = 1;
      gState.winLine = win;
      gState.bubble = buildFishbowlMatchFeedback('gomoku', 1);
      emitMatchResultToMailbox('gomoku', gState);
      if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.gomokuWin();
      renderGomokuView();
      return;
    }
    if (gState.history.length >= N * N) {
      gState.winner = 3;
      gState.bubble = buildFishbowlMatchFeedback('gomoku', 3);
      emitMatchResultToMailbox('gomoku', gState);
      renderGomokuView();
      return;
    }

    gState.turn = 2;
    gState.thinking = true;
    gState.bubble = pick(GOMOKU_LINES.think);
    renderGomokuView();

    gState.timer = setTimeout(() => {
      gState.timer = null;
      const move = pickXiaofeiyuMove(gState.board, gState.difficulty, 2);
      gState.lastElapsedMs = Math.round(move.elapsedMs || 0);
      gState.board[move.r][move.c] = 2;
      gState.history.push({ r: move.r, c: move.c, player: 2 });
      gState.thinking = false;
      if (isOpenFlag && activeGame === 'gomoku') window.__ROOM_AUDIO?.sfx.gomokuStone(2);

      const fishWin = checkWinnerAt(gState.board, move.r, move.c, 2);
      if (fishWin) {
        gState.winner = 2;
        gState.winLine = fishWin;
        gState.bubble = buildFishbowlMatchFeedback('gomoku', 2);
        emitMatchResultToMailbox('gomoku', gState);
        if (isOpenFlag && activeGame === 'gomoku') window.__ROOM_AUDIO?.sfx.gomokuLose();
      } else if (gState.history.length >= N * N) {
        gState.winner = 3;
        gState.bubble = buildFishbowlMatchFeedback('gomoku', 3);
        emitMatchResultToMailbox('gomoku', gState);
      } else {
        gState.turn = 1;
        if (move.reason === 'block_five' || move.reason === 'block') {
          gState.bubble = pick(GOMOKU_LINES.blocked);
        } else if (move.reason === 'killer' || move.reason === 'threat') {
          gState.bubble = pick(GOMOKU_LINES.threat);
        } else {
          gState.bubble = pick(GOMOKU_LINES.normal);
        }
      }
      renderGomokuView();
    }, 320);
  }

  function drawGomokuBoard(canvas, explicitSize) {
    const size = Math.min(420, Math.max(180, Math.floor(explicitSize || canvas.clientWidth || 340)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#f8e6c4');
    grad.addColorStop(1, '#ecd09e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const pad = Math.round(size * 0.068);
    const cell = (size - pad * 2) / (N - 1);

    ctx.strokeStyle = 'rgba(116, 80, 42, 0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < N; i++) {
      const p = pad + i * cell;
      ctx.beginPath(); ctx.moveTo(pad, p); ctx.lineTo(size - pad, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, size - pad); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(104, 68, 32, 0.72)';
    for (const sr of [3, 6, 9]) {
      for (const sc of [3, 6, 9]) {
        ctx.beginPath();
        ctx.arc(pad + sc * cell, pad + sr * cell, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const lastMove = gState.history[gState.history.length - 1];
    const stoneR = cell * 0.43;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = gState.board[r][c];
        if (!v) continue;
        const x = pad + c * cell;
        const y = pad + r * cell;

        ctx.beginPath();
        ctx.arc(x + 1.2, y + 2, stoneR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(42, 34, 24, 0.24)';
        ctx.fill();

        if (v === 1) {
          const sg = ctx.createRadialGradient(x - stoneR * 0.3, y - stoneR * 0.3, 2, x, y, stoneR);
          sg.addColorStop(0, '#ffffff');
          sg.addColorStop(0.75, '#f6f8fc');
          sg.addColorStop(1, '#cdd8e8');
          ctx.beginPath();
          ctx.arc(x, y, stoneR, 0, Math.PI * 2);
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = '#9bb2d4';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.font = `${Math.round(stoneR * 1.1)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🍚', x, y + 1);
        } else {
          const sg = ctx.createRadialGradient(x - stoneR * 0.3, y - stoneR * 0.3, 2, x, y, stoneR);
          sg.addColorStop(0, '#8cc4ff');
          sg.addColorStop(0.6, '#4384df');
          sg.addColorStop(1, '#24529e');
          ctx.beginPath();
          ctx.arc(x, y, stoneR, 0, Math.PI * 2);
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = '#1d407c';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.font = `${Math.round(stoneR * 1.1)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🐳', x, y + 1);
        }

        if (lastMove && lastMove.r === r && lastMove.c === c) {
          ctx.beginPath();
          ctx.arc(x, y, stoneR + 2.4, 0, Math.PI * 2);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
      }
    }

    if (gState.winLine && gState.winLine.length >= 2) {
      const first = gState.winLine[0];
      const last = gState.winLine[gState.winLine.length - 1];
      ctx.beginPath();
      ctx.moveTo(pad + first[1] * cell, pad + first[0] * cell);
      ctx.lineTo(pad + last[1] * cell, pad + last[0] * cell);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    canvas._boardMetrics = { pad, cell, size };
  }

  function renderGomokuView() {
    if (!isOpenFlag || !bodyWrap || activeGame !== 'gomoku') return;
    bodyWrap.innerHTML = '';

    const boardCanvas = el('canvas', { className: 'tv-gomoku-canvas', id: 'tvGomokuCanvas' });
    boardCanvas.style.width = '200px';
    boardCanvas.style.height = '200px';
    let pressed = null;
    function aim(e) {
      const m = boardCanvas._boardMetrics;
      if (!m) return null;
      const rect = boardCanvas.getBoundingClientRect();
      const x = (e.clientX - rect.left - boardCanvas.clientLeft) * m.size / boardCanvas.clientWidth;
      const y = (e.clientY - rect.top - boardCanvas.clientTop) * m.size / boardCanvas.clientHeight;
      const c = Math.round((x-m.pad)/m.cell), r = Math.round((y-m.pad)/m.cell);
      if (!inBounds(r,c) || gState.board[r][c]) return null;
      return {r,c,x:m.pad+c*m.cell,y:m.pad+r*m.cell};
    }
    function preview(e) {
      if (pressed !== e.pointerId) return;
      const t = aim(e);
      drawGomokuBoard(boardCanvas);
      if (!t) return;
      const ctx = boardCanvas.getContext('2d');
      ctx.strokeStyle = '#ea6515';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(t.x,t.y,boardCanvas._boardMetrics.cell*.46,0,Math.PI*2);
      ctx.stroke();
    }
    boardCanvas.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || gState.thinking || gState.winner) return;
      pressed = e.pointerId;
      boardCanvas.setPointerCapture(e.pointerId);
      preview(e);
    });
    boardCanvas.addEventListener('pointermove', preview);
    boardCanvas.addEventListener('pointercancel', () => { pressed=null; drawGomokuBoard(boardCanvas); });
    boardCanvas.addEventListener('pointerup', e => {
      if (pressed !== e.pointerId) return;
      pressed = null;
      const t = aim(e);
      if (t) placeGomokuStone(t.r,t.c);
      else drawGomokuBoard(boardCanvas);
    });

    const statusText = gState.winner === 1
      ? '🎉 你获胜啦！（白饭五连珠）'
      : gState.winner === 2
        ? '🐳 小肥鱼获胜啦！（蓝鲸五连珠）'
        : gState.winner === 3
          ? '🤝 平局！'
          : gState.thinking
            ? '🐳 小肥鱼在想啦…'
            : `🍚 轮到你落子 · 已落 ${gState.history.length} 子`;

    const side = el('div', { className: 'tv-side' }, [
      el('div', { className: 'tv-npc-card' }, [
        el('img', {
          className: 'tv-npc-avatar',
          src: './assets/stickers/thumbs/cute_01.webp?v=thumb2',
          alt: '小肥鱼陪玩头像',
        }),
        el('div', { className: 'tv-npc-speech', id: 'tvGomokuBubble',
          textContent: gState.history.length ? gState.bubble : {
            easy:'本鱼有点困，陪我玩一局吧。按住瞄准，松手落子。',
            medium:'这局认真啦！按住瞄准，松手落子，先连五子就赢啦。',
            master:'今天让你见识一下棋圣的厉害！先连五子就赢啦。'
          }[gState.difficulty] }),
      ]),
      el('div', { className: 'tv-status-pill', id: 'tvGomokuStatus', textContent: statusText }),
      el('div', { className: 'tv-diff-row' }, [
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (gState.difficulty === 'easy' ? ' primary' : ''),
          id: 'tvDiffEasy',
          ariaPressed: String(gState.difficulty === 'easy'),
          onclick: () => { gState.difficulty = 'easy'; renderGomokuView(); },
          textContent: '🐟 迷糊·休闲',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (gState.difficulty === 'medium' ? ' primary' : ''),
          id: 'tvDiffMedium',
          ariaPressed: String(gState.difficulty === 'medium'),
          onclick: () => { gState.difficulty = 'medium'; renderGomokuView(); },
          textContent: '🐳 认真·适中',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (gState.difficulty === 'master' ? ' primary' : ''),
          id: 'tvDiffMaster',
          ariaPressed: String(gState.difficulty === 'master'),
          onclick: () => { gState.difficulty = 'master'; renderGomokuView(); },
          textContent: '👑 棋圣·挑战',
        }),
      ]),
      el('div', { className: 'tv-ctrl-row' }, [
        el('button', {
          type: 'button',
          className: 'sh-btn',
          id: 'tvGomokuUndo',
          disabled: gState.thinking || !gState.history.length,
          onclick: undoGomoku,
          textContent: '↩ 悔棋',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn primary',
          id: 'tvGomokuRestart',
          onclick: resetGomoku,
          textContent: gState.winner ? '再来一局' : '重新开局',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn warm',
          id: 'tvRewardRiceBtn',
          onclick: triggerRewardRice,
          textContent: '🍚 喂饭 (+1)',
        }),
      ]),
      gState.winner ? createPostMatchNoteRow('gomoku', gState) : null,
    ]);

    side.classList.toggle('settled', !!gState.winner);
    const boardWrap = el('div', { className: 'tv-board-wrap' }, [boardCanvas]);
    bodyWrap.appendChild(el('div', { className: 'tv-layout' }, [boardWrap, side]));
    observeBoardWrap(boardWrap);
    fitActiveCanvas();
    requestAnimationFrame(fitActiveCanvas);
  }

  // ---- AIR HOCKEY UI ----
  function stopHockeyLoop() {
    hockeyRunning = false;
    if (hockeyRaf) {
      cancelAnimationFrame(hockeyRaf);
      hockeyRaf = null;
    }
  }

  function resetHockey(diffOverride = null) {
    const d = diffOverride || (hState && hState.difficulty) || 'easy';
    hState = createHockeySimState(d);
    syncHockeyHud();
  }

  function setHockeyDifficulty(diff) {
    if (!HOCKEY_DIFF_CFG[diff]) return;
    hState.difficulty = diff;
    hState.fish.r = HOCKEY_DIFF_CFG[diff].fishR;
    hState.bubble = diff === 'easy'
      ? HOCKEY_LINES.diffEasy
      : (diff === 'king' ? HOCKEY_LINES.diffKing : HOCKEY_LINES.diffMedium);
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    for (const [key, id] of [['easy', 'tvHkDiffEasy'], ['medium', 'tvHkDiffMedium'], ['king', 'tvHkDiffKing']]) {
      const b = document.getElementById(id);
      if (b) b.classList.toggle('primary', key === diff);
    }
    syncHockeyHud();
  }

  function syncHockeyHud() {
    const sc = document.getElementById('tvHockeyScore');
    if (sc) {
      const winner = hState.winner ? (hState.winner === 1 ? '你赢了' : '小肥鱼赢了') : '先得 5 分';
      sc.textContent = `${winner} · 你 ${hState.playerScore} ∶ ${hState.fishScore} 小肥鱼`;
      const sideEl = sc.closest('.tv-side');
      if (sideEl) {
        sideEl.classList.toggle('settled', !!hState.winner);
        if (hState.winner && !document.getElementById('tvMatchNoteRow')) {
          sideEl.appendChild(createPostMatchNoteRow('hockey', hState));
        } else if (!hState.winner) {
          const oldRow = document.getElementById('tvMatchNoteRow');
          if (oldRow) oldRow.remove();
        }
      }
      document.getElementById('tvHockeyRestart').textContent = hState.winner ? '再来一局' : '重新开球';
    }
    if (hState.winner) {
      hState.bubble = buildFishbowlMatchFeedback('hockey', hState.winner);
      emitMatchResultToMailbox('hockey', hState);
    }
    const bb = document.getElementById('tvHockeyBubble');
    if (bb) bb.textContent = hState.matchCounted || hState.winner ? hState.bubble :
      '拖动下半场的饭碗开球。' + {easy:'对手守门慢，试试斜射。',medium:'对手会预判反弹。',king:'对手会主动出击。'}[hState.difficulty];
  }

  function drawHockeyRink(ctx, sim, dpr) {
    const W = sim.w, H = sim.h, WL = HK_WALL, C = HK_CORNER;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer frame background
    ctx.fillStyle = '#dceeff';
    ctx.fillRect(0, 0, W, H);

    // Octagonal rink interior with 45° beveled corner bumpers
    ctx.beginPath();
    ctx.moveTo(WL + C, WL);
    ctx.lineTo(W - WL - C, WL);
    ctx.lineTo(W - WL, WL + C);
    ctx.lineTo(W - WL, H - WL - C);
    ctx.lineTo(W - WL - C, H - WL);
    ctx.lineTo(WL + C, H - WL);
    ctx.lineTo(WL, H - WL - C);
    ctx.lineTo(WL, WL + C);
    ctx.closePath();

    ctx.fillStyle = '#f1f8ff';
    ctx.fill();
    ctx.strokeStyle = '#5a9be6';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Accentuate the 4 elastic corner bumpers visually
    ctx.strokeStyle = '#387ad2';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    const bumperSegs = [
      [WL + C, WL, WL, WL + C],
      [W - WL - C, WL, W - WL, WL + C],
      [WL, H - WL - C, WL + C, H - WL],
      [W - WL, H - WL - C, W - WL - C, H - WL],
    ];
    for (const [x1, y1, x2, y2] of bumperSegs) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Center line, center circle & goal creases
    ctx.strokeStyle = 'rgba(79, 147, 230, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(WL + 2, H / 2); ctx.lineTo(W - WL - 2, H / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, WL, HK_GOAL_W * 0.5, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H - WL, HK_GOAL_W * 0.5, Math.PI, Math.PI * 2); ctx.stroke();

    // Goals (widened to 132px)
    ctx.fillStyle = '#2f72d4';
    ctx.fillRect(HK_GOAL_LEFT, 0, HK_GOAL_W, 9);
    ctx.fillStyle = '#f2992e';
    ctx.fillRect(HK_GOAL_LEFT, H - 9, HK_GOAL_W, 9);

    // Puck trail
    const p = sim.puck;
    for (let i = 0; i < sim.trail.length; i++) {
      const [tx, ty] = sim.trail[i];
      ctx.beginPath();
      ctx.arc(tx, ty, p.r * (0.4 + 0.5 * (i / sim.trail.length)), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(79, 147, 230, ${(i / sim.trail.length) * 0.24})`;
      ctx.fill();
    }

    // Xiaofeiyu paddle (Top)
    const fi = sim.fish;
    ctx.beginPath();
    ctx.arc(fi.x, fi.y, fi.r, 0, Math.PI * 2);
    ctx.fillStyle = '#3b82f6';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.font = `${Math.round(fi.r * 0.86)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐳', fi.x, fi.y + 1);

    // Player paddle (Bottom)
    const pl = sim.player;
    ctx.beginPath();
    ctx.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.font = `${Math.round(pl.r * 0.84)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.fillText('🍚', pl.x, pl.y + 1);

    // Puck
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = '#1e3a6d';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#93c5fd';
    ctx.stroke();
  }

  function renderHockeyView() {
    if (!bodyWrap || activeGame !== 'hockey') return;
    bodyWrap.innerHTML = '';

    const canvas = el('canvas', { className: 'tv-hockey-canvas', id: 'tvHockeyCanvas' });
    canvas.style.width = '180px';
    canvas.style.height = '248px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = HK_W * dpr;
    canvas.height = HK_H * dpr;
    const ctx = canvas.getContext('2d');

    function movePlayerFromClient(clientX, clientY, isTouch = false, countPlay = false) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = ((clientX - rect.left) / rect.width) * HK_W;
      let y = ((clientY - rect.top) / rect.height) * HK_H;
      // Touch anti-occlusion offset: keep paddle 18px above thumb!
      if (isTouch) y -= 18;
      hState.player.targetX = Math.max(HK_WALL + hState.player.r, Math.min(HK_W - HK_WALL - hState.player.r, x));
      hState.player.targetY = Math.max(HK_H * 0.53, Math.min(HK_H - HK_WALL - hState.player.r, y));
      if (countPlay && !hState.matchCounted && !hState.winner) {
        hState.matchCounted = true;
        syncHockeyHud();
        reportGamePlayOnce('hockey');
      }
    }

    let dragging = null;
    let firstMousePos = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (hState.winner || dragging !== null) return;
      dragging = e.pointerId;
      canvas.classList.add('tracking');
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      }
      movePlayerFromClient(e.clientX, e.clientY, e.pointerType === 'touch', true);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragging === e.pointerId) {
        movePlayerFromClient(e.clientX, e.clientY, e.pointerType === 'touch', true);
      } else if (dragging === null && e.pointerType === 'mouse' && !hState.winner) {
        if (!firstMousePos) firstMousePos = [e.clientX, e.clientY];
        const movedEnough = Math.hypot(e.clientX - firstMousePos[0], e.clientY - firstMousePos[1]) > 8;
        movePlayerFromClient(e.clientX, e.clientY, false, movedEnough);
      }
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      canvas.addEventListener(event, e => {
        if (dragging !== e.pointerId) return;
        dragging = null;
        canvas.classList.remove('tracking');
      });
    }

    const side = el('div', { className: 'tv-side' }, [
      el('div', { className: 'tv-npc-card' }, [
        el('img', {
          className: 'tv-npc-avatar',
          src: './assets/stickers/thumbs/cute_02.webp?v=thumb2',
          alt: '小肥鱼冰球头像',
        }),
        el('div', { className: 'tv-npc-speech', id: 'tvHockeyBubble', textContent: hState.bubble }),
      ]),
      el('div', { className: 'tv-status-pill', id: 'tvHockeyScore', textContent: '🍚 你 0  :  0 小肥鱼 🐳' }),
      el('div', { className: 'tv-diff-row' }, [
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (hState.difficulty === 'easy' ? ' primary' : ''),
          id: 'tvHkDiffEasy',
          onclick: () => setHockeyDifficulty('easy'),
          textContent: '🐟 迷糊·休闲',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (hState.difficulty === 'medium' ? ' primary' : ''),
          id: 'tvHkDiffMedium',
          onclick: () => setHockeyDifficulty('medium'),
          textContent: '🐳 认真·适中',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn sm' + (hState.difficulty === 'king' ? ' primary' : ''),
          id: 'tvHkDiffKing',
          onclick: () => setHockeyDifficulty('king'),
          textContent: '👑 球王·挑战',
        }),
      ]),
      el('div', { className: 'tv-ctrl-row' }, [
        el('button', {
          type: 'button',
          className: 'sh-btn primary',
          id: 'tvHockeyRestart',
          onclick: () => { if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick(); resetHockey(); },
          textContent: '🔄 重新开球',
        }),
        el('button', {
          type: 'button',
          className: 'sh-btn warm',
          id: 'tvHockeyFeedBtn',
          onclick: triggerRewardRice,
          textContent: '🍚 回屋喂饭',
        }),
      ]),
      hState.winner ? createPostMatchNoteRow('hockey', hState) : null,
    ]);

    const boardWrap = el('div', { className: 'tv-board-wrap' }, [canvas]);
    bodyWrap.appendChild(el('div', { className: 'tv-layout' }, [boardWrap, side]));
    observeBoardWrap(boardWrap);
    fitActiveCanvas();
    requestAnimationFrame(fitActiveCanvas);

    syncHockeyHud();
    hockeyRunning = true;
    let last = performance.now(), remainder = 0;
    function loop(now) {
      if (!hockeyRunning) return;
      // The engine uses 60 Hz ticks. Bound catch-up on a slow or resumed tab.
      remainder += Math.min(100, now - last) * .06;
      last = now;
      while (remainder >= 1) {
        if (hState.matchCounted && !hState.winner) stepHockeyPhysics(hState, syncHockeyHud, true);
        remainder--;
      }
      drawHockeyRink(ctx, hState, dpr);
      hockeyRaf = requestAnimationFrame(loop);
    }
    hockeyRaf = requestAnimationFrame(loop);
  }

  function renderActiveGame() {
    syncCartridgeTabs();
    if (activeGame === 'gomoku') renderGomokuView();
    else renderHockeyView();
  }

  window.__TV_ARCADE = {
    open,
    close,
    switchGame,
    setHockeyDifficulty,
    syncCartridgeTabs,
    fitActiveCanvas,
    isOpen: () => isOpenFlag,
    getGomokuState: () => gState,
    placeGomokuStone,
    resetGomoku,
    getHockeyState: () => hState,
    // Pure engine hooks exposed for automated unit/stress verification
    _engine: {
      N,
      createEmptyBoard,
      checkWinnerAt,
      evaluatePointDetailed,
      pickXiaofeiyuMove,
      createHockeySimState,
      stepHockeyPhysics,
      HOCKEY_DIFF_CFG,
      HK_W,
      HK_H,
      HK_WALL,
      HK_CORNER,
      HK_GOAL_W,
    },
  };
})();
