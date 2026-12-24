import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { whiteOpeningsRaw } from './whiteOpenings.js';
import { blackOpeningsRaw } from './blackOpenings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const MIN_TARGET_PLIES = 20; // At least 10 full moves for EVERY variation
const TAIMANOV_TARGET_PLIES = 24; // 12 full moves for Taimanov Sicilian
const ENGINE_DEPTH = 10; // ~2700+ Elo with Stockfish 19 NNUE, super fast (~15-35ms/ply)

async function createStockfish() {
  const engineDir = path.resolve(__dirname, '../public/engine');
  const jsPath = path.join(engineDir, 'stockfish-19-lite-single.js');
  const wasmPath = path.join(engineDir, 'stockfish.wasm');
  const code = fs.readFileSync(jsPath, 'utf8');

  const mod = { exports: {} };
  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) {\n${code}\n})`,
    { filename: jsPath }
  );
  fn(mod.exports, require, mod, jsPath, engineDir);

  const factory = mod.exports;
  if (typeof factory !== 'function') {
    throw new Error('Failed to load Stockfish 19 factory function');
  }

  let currentResolve = null;
  let lastScoreCp = 0;

  const sf = await factory()({
    locateFile: (file) => (file.endsWith('.wasm') ? wasmPath : path.join(engineDir, file)),
    listener: (line) => {
      if (typeof line !== 'string') return;
      const scoreMatch = line.match(/score (cp|mate) (-?\d+)/);
      if (scoreMatch) {
        const type = scoreMatch[1];
        const val = parseInt(scoreMatch[2], 10);
        lastScoreCp = type === 'mate' ? (val > 0 ? 10000 : -10000) : val;
      }
      if (line.startsWith('bestmove ') && currentResolve) {
        const bestMoveUci = line.split(/\s+/)[1];
        const res = currentResolve;
        currentResolve = null;
        res({ bestMoveUci, scoreCp: lastScoreCp });
      }
    },
  });

  const send = (cmd) => sf.ccall('command', null, ['string'], [cmd]);
  send('uci');
  send('setoption name Hash value 32');
  send('setoption name Threads value 1');
  send('ucinewgame');

  const getBestMove = (fen, depth = ENGINE_DEPTH) =>
    new Promise((resolve) => {
      lastScoreCp = 0;
      currentResolve = resolve;
      send(`position fen ${fen}`);
      send(`go depth ${depth}`);
    });

  return { getBestMove, send };
}

function uciToSan(chess, uci) {
  if (!uci || uci === '(none)' || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? uci[4] : undefined;
  const copy = new Chess(chess.fen());
  try {
    const move = copy.move({ from, to, promotion });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

// Evaluate whether a variation has any blatantly immature move (unforced piece blunder > 320cp after ply 6)
async function auditAndExtendVariation(sf, op, v) {
  const isGambit = /gambit|trap|attack|fried liver|traxler|halloween|blackburne|stafford|englund/i.test(
    `${op.name} ${v.name}`
  );
  const targetPlies = v.id === 'sicilian-taimanov' ? TAIMANOV_TARGET_PLIES : MIN_TARGET_PLIES;

  const chess = new Chess();
  const cleanMoves = [];
  let fixedImmature = false;

  for (let i = 0; i < v.moves.length; i++) {
    const san = v.moves[i];
    const fenBefore = chess.fen();

    // Check for obvious immature blunders after ply 7 on non-gambit lines
    if (!isGambit && i >= 7) {
      const beforeEval = await sf.getBestMove(fenBefore, 8);
      const testChess = new Chess(fenBefore);
      const moveObj = testChess.move(san);
      if (!moveObj) {
        // Illegal move — replace with Stockfish best
        const bestSan = uciToSan(chess, beforeEval.bestMoveUci);
        if (bestSan) {
          chess.move(bestSan);
          cleanMoves.push(bestSan);
          fixedImmature = true;
          break;
        }
      }
      const afterEval = await sf.getBestMove(testChess.fen(), 8);
      // afterEval.scoreCp is from opponent's POV; mover's eval after = -afterEval.scoreCp
      const dropCp = beforeEval.scoreCp - (-afterEval.scoreCp);
      if (dropCp > 350 && Math.abs(beforeEval.scoreCp) < 400) {
        const bestSan = uciToSan(chess, beforeEval.bestMoveUci);
        if (bestSan && bestSan !== san) {
          console.log(
            `  [FIXED IMMATURE MOVE] ${op.name} -> ${v.name} (ply ${i + 1}): replaced ${san} (drop -${dropCp}cp) with ${bestSan}`
          );
          chess.move(bestSan);
          cleanMoves.push(bestSan);
          fixedImmature = true;
          break; // Extend cleanly from this sound move
        }
      }
    }

    const applied = chess.move(san);
    if (!applied) {
      fixedImmature = true;
      break;
    }
    cleanMoves.push(applied.san);
  }

  // Extend to targetPlies using Stockfish 19 NNUE best moves
  const extendedCount = Math.max(0, targetPlies - cleanMoves.length);
  while (cleanMoves.length < targetPlies && !chess.isGameOver()) {
    const { bestMoveUci } = await sf.getBestMove(chess.fen(), ENGINE_DEPTH);
    const san = uciToSan(chess, bestMoveUci);
    if (!san) break;
    chess.move(san);
    cleanMoves.push(san);
  }

  return {
    moves: cleanMoves,
    wasExtended: extendedCount > 0 || cleanMoves.length > v.moves.length,
    fixedImmature,
    oldLen: v.moves.length,
    newLen: cleanMoves.length,
  };
}

function serializeOpeningsModule(exportName, data) {
  return `// Auto-audited & extended with Stockfish 19 NNUE for deep, legally verified Grandmaster opening lines\nexport const ${exportName} = ${JSON.stringify(data, null, 2)};\n`;
}

async function main() {
  console.log('Loading Stockfish 19 NNUE engine...');
  const sf = await createStockfish();
  console.log('Stockfish 19 NNUE ready! Auditing & extending all 384 variations...\n');

  let extendedTotal = 0;
  let immatureFixedTotal = 0;

  const processList = async (list) => {
    for (const op of list) {
      for (const v of op.variations) {
        const res = await auditAndExtendVariation(sf, op, v);
        v.moves = res.moves;
        if (res.wasExtended) extendedTotal++;
        if (res.fixedImmature) immatureFixedTotal++;
        if (v.id === 'sicilian-taimanov') {
          console.log(
            `  [TAIMANOV SICILIAN] Extended ${res.oldLen} -> ${res.newLen} plies: ${v.moves.join(' ')}`
          );
        }
      }
    }
  };

  await processList(whiteOpeningsRaw);
  await processList(blackOpeningsRaw);

  fs.writeFileSync(
    path.join(__dirname, 'whiteOpenings.js'),
    serializeOpeningsModule('whiteOpeningsRaw', whiteOpeningsRaw),
    'utf8'
  );
  fs.writeFileSync(
    path.join(__dirname, 'blackOpenings.js'),
    serializeOpeningsModule('blackOpeningsRaw', blackOpeningsRaw),
    'utf8'
  );

  console.log(`\nAudit complete!`);
  console.log(`- Variations extended to >= ${MIN_TARGET_PLIES} plies: ${extendedTotal}`);
  console.log(`- Immature/blunder moves corrected: ${immatureFixedTotal}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
