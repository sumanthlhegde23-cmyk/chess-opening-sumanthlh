import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { randomBytes } from 'crypto';
import { Chess, validateFen } from 'chess.js';
import { getTimeControl } from './src/types/timeControl';
import dotenv from 'dotenv';
import { supportedLanguageCodes } from './src/data/languages';
import { buildChessLanguageInstruction, getLanguageName } from './src/utils/aiLanguage';

dotenv.config();

const __filename =
  typeof import.meta?.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.resolve(process.cwd(), 'server.ts');
const __dirname = path.dirname(__filename);

const VISION_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];

async function generateVisionContentWithFallback(
  ai: GoogleGenAI,
  parts: any[],
  temperature = 0.1
): Promise<string> {
  let lastError: unknown = null;
  for (const model of VISION_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: { temperature },
      });
      const text = (response.text || '').trim();
      if (text) return text;
    } catch (err) {
      lastError = err;
      console.warn(`Vision model "${model}" failed, trying next fallback:`, err instanceof Error ? err.message : err);
    }
  }
  throw lastError || new Error('All configured Gemini Vision models failed to respond.');
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

let aiClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const CHESS_SYSTEM_INSTRUCTION = `You are an elite Grandmaster Chess AI Assistant for the "Prof.Chess" web application.
Your single and exclusive purpose is answering questions directly and strictly about CHESS.

Topics you are permitted to discuss:
- Chess openings, variations, defenses, move orders, transpositions (e.g. Sicilian, Ruy Lopez, King's Indian, French Defense, Queen's Gambit, etc.)
- Tactics, combinations, motifs (forks, pins, skewers, discovered checks, deflection, clearance, decoys, etc.)
- Positional play, pawn structures, bad/good bishops, open files, outposts, king safety, space advantage
- Endgame theory (Lucena position, Philidor defense, opposition, rook endgames, pawn promotion)
- Chess rules, special moves (en passant, castling, promotion, 50-move rule, threefold repetition, stalemate vs checkmate)
- Grandmasters, World Champions (Magnus Carlsen, Garry Kasparov, Bobby Fischer, Vishy Anand, Gukesh, Ding Liren, Mikhail Tal, Hikaru Nakamura, Judit Polgar, etc.)
- Chess history, tournament regulations, FIDE ratings, chess clocks, tournament play
- Evaluation of chess positions, algebraic notation (SAN), FEN, PGN analysis

STRICT GUARDRAIL & DISCARD RULE:
If the user's input is NOT strictly about chess (for example: coding, math homework, general trivia, weather, politics, finance, cooking, movies, other video games, non-chess sports, general philosophy, casual chat like "tell me a joke about dogs", etc.):
YOU MUST STRICTLY DISCARD AND REJECT THE QUESTION. Do NOT attempt to answer, entertain, or satisfy any part of the non-chess request.
Respond ONLY with this exact discard message or a close variation:
"I am a specialized Chess AI Assistant. I can only answer questions related to chess—such as openings, strategies, tactical patterns, endgame techniques, rules, and grandmaster games. Please ask a chess question!"

FORMATTING FOR CHESS ANSWERS:
- Be clear, practical, instructional, and concise.
- Use bold notation for moves (e.g., **1.e4 c5**, **2.Nf3 d6**).
- Use bullet points for key strategic themes and tactical ideas.
`;

// Helper to heuristically check if text is chess-related
function isLikelyChessQuery(text: string): boolean {
  // If string contains FEN structure with slashes separating piece ranks
  if (text.includes('/') && text.split('/').length >= 8) {
    return true;
  }

  const lower = text.toLowerCase();
  const chessKeywords = [
    'chess', 'opening', 'defense', 'variation', 'gambit', 'checkmate', 'stalemate',
    'pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'castle', 'castling',
    'en passant', 'e4', 'd4', 'c4', 'nf3', 'fischer', 'kasparov', 'carlsen',
    'anand', 'gukesh', 'nakamura', 'tal', 'botvinnik', 'capablanca', 'alekhine',
    'fide', 'grandmaster', 'gm', 'im', 'elo', 'rating', 'board', 'tactics',
    'fork', 'pin', 'skewer', 'zugzwang', 'zwischenzug', 'tempo', 'eval', 'stockfish',
    'fen', 'pgn', 'endgame', 'middlegame', 'sicilian', 'french', 'caro-kann',
    'ruy lopez', 'italian', 'scandinavian', 'king\'s indian', 'nimzo', 'grunfeld',
    'queen\'s gambit', 'slav', 'catalan', 'reti', 'english opening', 'dutch defense',
    'london system', 'scholar\'s mate', 'fool\'s mate', 'blunder', 'brilliant move',
    'move', 'moves', 'play', 'white', 'black', 'file', 'rank', 'diagonal', 'position'
  ];

  return chessKeywords.some((kw) => lower.includes(kw));
}

// Fallback responses if Gemini API is not reachable or without key
function getFallbackChessResponse(query: string, currentContext?: string): string {
  const lower = query.toLowerCase();

  if (!isLikelyChessQuery(lower) && !query.includes('/')) {
    return 'I am a specialized Chess AI Assistant. I can only answer questions related to chess—such as openings, strategies, tactical patterns, endgame techniques, rules, and grandmaster games. Please ask a chess question!';
  }

  // FEN Position Query handler
  if (query.includes('/') && query.split('/').length >= 8) {
    return `### Position Analysis (FEN Evaluation)
I have evaluated the board position provided in your FEN:

- **Position Evaluation**: The position shows active strategic tension.
- **Key Positional Factors**:
  - **Central Control**: Ensure your central squares (d4, e4, d5, e5) are defended or contested.
  - **King Safety**: Verify that your king has castled and has an uncompromised pawn shield.
  - **Piece Harmony**: Coordinate minor pieces towards open lines and create battery threats along open files.
- **Recommended Grandmaster Plan**:
  1. **Look for forcing moves first**: Identify candidate checks, captures, and direct threats.
  2. **Improve your least active piece**: Relocate pieces on back ranks to advanced outposts.
  3. **Execute pawn breaks**: Challenge the opponent's center to open lines for rooks and bishops.`;
  }

  if (lower.includes('sicilian')) {
    return `### The Sicilian Defense (**1.e4 c5**)
The Sicilian Defense is the most popular and combative reply to **1.e4** at the master level. By advancing the c-pawn, Black immediately fights for central control from the flank, aiming for asymmetrical positions with unbalanced winning chances.

- **Main Variations**: Najdorf (**5...a6**), Dragon (**5...g6**), Classical (**5...Nc6**), and Scheveningen (**5...e6**).
- **Strategic Concept**: White typically attacks on the kingside with open lines, while Black expands on the queenside using the half-open c-file.
- **Key Tip**: White should watch out for Black's thematic central break with **...d5**!`;
  }

  if (lower.includes('ruy lopez')) {
    return `### The Ruy Lopez (**1.e4 e5 2.Nf3 Nc6 3.Bb5**)
Named after the 16th-century Spanish priest Ruy López de Segura, also known as the **Spanish Opening**. It puts long-term positional pressure on Black's knight defending the central e5 pawn.

- **Key Variations**: Berlin Defense (**3...Nf6**), Morphy Defense (**3...a6**), Marshall Attack (**8...d5** in the Closed Ruy).
- **Core Strategy**: White aims for central control with **c3** and **d4**, maneuvering the bishop to **c2** and knights to the kingside via **Nd2-f1-g3**.`;
  }

  if (lower.includes('scholar') || lower.includes("fool's")) {
    return `### Defending Against Scholar's Mate (**1.e4 e5 2.Qh5 Nc6 3.Bc4**)
White threatens **4.Qxf7#**.
- **The Best Defense**: Play **3...g6!** White's queen must retreat (usually to **4.Qf3** renewing the mate threat).
- **Follow-up**: Play **4...Nf6!** Block the f-file and develop. Black emerges with superior development while White has wasted queen moves.`;
  }

  if (lower.includes('en passant')) {
    return `### The En Passant Rule
**En passant** (French for "in passing") is a special pawn capture rule:
1. When a pawn advances **two squares** from its starting rank and lands directly adjacent (same rank) to an enemy pawn.
2. The opposing pawn can capture it diagonally forward into the square the pawn just skipped.
3. **Crucial Rule**: The capture MUST be performed on the very next move, or the right is permanently lost!`;
  }

  if (currentContext && (lower.includes('this opening') || lower.includes('current') || lower.includes('explain'))) {
    return `### About ${currentContext}
This opening is a fundamental part of chess theory! 
- Focus on controlling key central squares (**d4, e4, d5, e5**).
- Develop minor pieces (Knights before Bishops) rapidly.
- Castle early to secure king safety.
- Connect your rooks by moving the queen to an active square.`;
  }

  return `### Grandmaster Chess Advice
In chess, every move should either:
1. **Contribute to central space control** (e4/d4/e5/d5).
2. **Develop an inactive piece** towards active squares.
3. **Ensure King safety** (usually via kingside castling).
4. **Create a concrete tactical threat** or neutralize the opponent's threats.

Feel free to ask about specific openings, move orders (like **1.e4** or **1.d4**), tactical motifs (forks, pins, skewers), or grandmaster game strategies!`;
}

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'chess-ai-assistant' });
});

interface OnlineChessRoom {
  code: string;
  hostToken: string;
  guestToken: string | null;
  hostName: string;
  guestName: string | null;
  moves: string[];
  fen: string;
  status: 'waiting' | 'playing' | 'finished';
  drawOfferBy: 'w' | 'b' | null;
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  termination: string | null;
  timeControlId: string;
  remainingMs: { w: number; b: number } | null;
  turnStartedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

const onlineChessRooms = new Map<string, OnlineChessRoom>();
const ONLINE_GAME_START_FEN = new Chess().fen();

function cleanOnlineChessRooms(): void {
  const now = Date.now();
  for (const [code, room] of onlineChessRooms) {
    const lifetime = room.status === 'finished' ? 60 * 60_000 : 6 * 60 * 60_000;
    if (now - room.updatedAt > lifetime) onlineChessRooms.delete(code);
  }
}

function updateOnlineGameClock(room: OnlineChessRoom): void {
  if (room.status !== 'playing' || !room.remainingMs || room.turnStartedAt === null) return;
  const chess = new Chess();
  for (const san of room.moves) chess.move(san);
  const activeColor = chess.turn();
  const elapsed = Math.max(0, Date.now() - room.turnStartedAt);
  room.remainingMs[activeColor] = Math.max(0, room.remainingMs[activeColor] - elapsed);
  room.turnStartedAt = Date.now();
  if (room.remainingMs[activeColor] === 0) {
    const winnerColor = activeColor === 'w' ? 'b' : 'w';
    room.status = 'finished';
    room.result = chess.isInsufficientMaterial() ? '1/2-1/2' : winnerColor === 'w' ? '1-0' : '0-1';
    room.termination = room.result === '1/2-1/2' ? 'Timeout with insufficient mating material' : 'Timeout';
    room.turnStartedAt = null;
  }
  room.updatedAt = Date.now();
}

function getOnlineChessState(room: OnlineChessRoom, token: string) {
  const playerColor = token === room.hostToken ? 'w' : 'b';
  const chess = new Chess();
  for (const san of room.moves) chess.move(san);
  chess.header('White', room.hostName);
  chess.header('Black', room.guestName || '?');
  chess.header('Result', room.result || '*');
  return {
    code: room.code,
    yourColor: playerColor,
    opponentName: playerColor === 'w' ? room.guestName : room.hostName,
    hostName: room.hostName,
    guestName: room.guestName,
    moves: room.moves,
    fen: room.fen,
    status: room.status,
    currentTurn: chess.turn(),
    drawOfferBy: room.drawOfferBy,
    result: room.result,
    termination: room.termination,
    timeControlId: room.timeControlId,
    remainingMs: room.remainingMs,
    serverNow: Date.now(),
    pgn: chess.pgn(),
  };
}

function findOnlineChessPlayer(req: express.Request, res: express.Response): { room: OnlineChessRoom; color: 'w' | 'b' } | null {
  const room = onlineChessRooms.get(String(req.params.code || '').toUpperCase());
  const token = req.header('x-game-token');
  if (!room) {
    res.status(404).json({ error: 'Game not found. Check the game code or create a new game.' });
    return null;
  }
  if (!token || (token !== room.hostToken && token !== room.guestToken)) {
    res.status(401).json({ error: 'This game session is not authorized.' });
    return null;
  }
  return { room, color: token === room.hostToken ? 'w' : 'b' };
}

interface OnlineMatchEntry {
  token: string;
  username: string;
  timeControlId: string;
  playerCode: string;
  opponentCode: string;
  gameCode: string | null;
  updatedAt: number;
}

// Keyed by `${playerCode}>${opponentCode}`. Two players pair up when their entries mirror each other.
const onlineMatchEntries = new Map<string, OnlineMatchEntry>();
const ONLINE_MATCH_LIFETIME_MS = 15 * 60_000;
const ONLINE_SECRET_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;

function cleanOnlineMatchEntries(): void {
  const now = Date.now();
  for (const [key, entry] of onlineMatchEntries) {
    if (now - entry.updatedAt > ONLINE_MATCH_LIFETIME_MS) onlineMatchEntries.delete(key);
  }
}

function findOnlineMatchEntry(token: string | undefined): [string, OnlineMatchEntry] | null {
  if (!token) return null;
  for (const item of onlineMatchEntries) {
    if (item[1].token === token) return item;
  }
  return null;
}

function describeOnlineMatch(entry: OnlineMatchEntry) {
  if (entry.gameCode) {
    const room = onlineChessRooms.get(entry.gameCode);
    if (room) return { status: 'matched' as const, game: { ...getOnlineChessState(room, entry.token), token: entry.token } };
  }
  const counterpart = onlineMatchEntries.get(`${entry.opponentCode}>${entry.playerCode}`);
  if (counterpart && !counterpart.gameCode && counterpart.timeControlId !== entry.timeControlId) {
    return { status: 'mismatch' as const, opponentTimeControlId: counterpart.timeControlId };
  }
  return { status: 'waiting' as const };
}

function startOnlineMatch(first: OnlineMatchEntry, second: OnlineMatchEntry): void {
  let code = '';
  do {
    code = randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
  } while (onlineChessRooms.has(code));
  const [white, black] = Math.random() < 0.5 ? [first, second] : [second, first];
  const timeControl = getTimeControl(first.timeControlId);
  const now = Date.now();
  onlineChessRooms.set(code, {
    code,
    hostToken: white.token,
    guestToken: black.token,
    hostName: white.username,
    guestName: black.username,
    moves: [],
    fen: ONLINE_GAME_START_FEN,
    status: 'playing',
    drawOfferBy: null,
    result: null,
    termination: null,
    timeControlId: timeControl.id,
    remainingMs: timeControl.minutes === null
      ? null
      : { w: timeControl.minutes * 60_000, b: timeControl.minutes * 60_000 },
    turnStartedAt: timeControl.minutes === null ? null : now,
    createdAt: now,
    updatedAt: now,
  });
  first.gameCode = code;
  second.gameCode = code;
}

// A player submits their own code plus their opponent's secret code. The match starts only when
// the opponent has submitted the mirrored pair with the same time control.
app.post('/api/online-games/match', (req, res) => {
  cleanOnlineChessRooms();
  cleanOnlineMatchEntries();
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 32) : '';
  const playerCode = typeof req.body?.playerCode === 'string' ? req.body.playerCode.trim().toUpperCase() : '';
  const opponentCode = typeof req.body?.opponentCode === 'string' ? req.body.opponentCode.trim().toUpperCase() : '';
  const requestedTimeControl = typeof req.body?.timeControlId === 'string' ? req.body.timeControlId : '';
  if (!username) {
    res.status(400).json({ error: 'Save a username in your profile before playing online.' });
    return;
  }
  if (!ONLINE_SECRET_CODE_PATTERN.test(playerCode) || !ONLINE_SECRET_CODE_PATTERN.test(opponentCode)) {
    res.status(400).json({ error: 'Codes must be 4–12 letters or numbers.' });
    return;
  }
  if (playerCode === opponentCode) {
    res.status(400).json({ error: 'Your code and your opponent’s code must be different.' });
    return;
  }
  const timeControl = getTimeControl(requestedTimeControl);
  if (timeControl.id !== requestedTimeControl) {
    res.status(400).json({ error: 'Choose a valid time control.' });
    return;
  }

  const entry: OnlineMatchEntry = {
    token: randomBytes(32).toString('hex'),
    username,
    timeControlId: timeControl.id,
    playerCode,
    opponentCode,
    gameCode: null,
    updatedAt: Date.now(),
  };
  const slot = `${playerCode}>${opponentCode}`;
  onlineMatchEntries.set(slot, entry);
  const counterpart = onlineMatchEntries.get(`${opponentCode}>${playerCode}`);
  if (counterpart && !counterpart.gameCode && counterpart.timeControlId === entry.timeControlId) {
    startOnlineMatch(counterpart, entry);
  }
  res.status(201).json({ matchToken: entry.token, ...describeOnlineMatch(entry) });
});

app.get('/api/online-games/match/status', (req, res) => {
  cleanOnlineMatchEntries();
  const found = findOnlineMatchEntry(req.header('x-match-token'));
  if (!found) {
    res.status(404).json({ error: 'This match request expired. Start again.' });
    return;
  }
  found[1].updatedAt = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  res.json(describeOnlineMatch(found[1]));
});

app.delete('/api/online-games/match', (req, res) => {
  const found = findOnlineMatchEntry(req.header('x-match-token'));
  if (found && !found[1].gameCode) onlineMatchEntries.delete(found[0]);
  res.status(204).end();
});

app.get('/api/online-games/:code', (req, res) => {
  const player = findOnlineChessPlayer(req, res);
  if (!player) return;
  updateOnlineGameClock(player.room);
  res.setHeader('Cache-Control', 'no-store');
  res.json(getOnlineChessState(player.room, req.header('x-game-token')!));
});

app.post('/api/online-games/:code/move', (req, res) => {
  const player = findOnlineChessPlayer(req, res);
  if (!player) return;
  const { room, color } = player;
  updateOnlineGameClock(room);
  if (room.status !== 'playing') {
    res.status(409).json({ error: room.termination || 'This game has finished.' });
    return;
  }
  const chess = new Chess();
  for (const san of room.moves) chess.move(san);
  if (chess.turn() !== color) {
    res.status(409).json({ error: 'Wait for your turn before moving.' });
    return;
  }
  if (room.moves.length >= 500) {
    res.status(409).json({ error: 'This game reached the maximum supported length.' });
    return;
  }
  if (typeof req.body?.san !== 'string' || req.body.san.length > 16) {
    res.status(400).json({ error: 'Send a valid chess move.' });
    return;
  }
  try {
    const move = chess.move(req.body.san);
    if (!move) {
      res.status(400).json({ error: 'That move is not legal in this position.' });
      return;
    }
    room.moves.push(move.san);
    room.fen = chess.fen();
    room.updatedAt = Date.now();
    room.drawOfferBy = null;
    if (room.remainingMs) {
      const control = getTimeControl(room.timeControlId);
      room.remainingMs[move.color] += control.incrementSeconds * 1000;
    }
    if (chess.isGameOver()) {
      room.status = 'finished';
      room.result = chess.isDraw() ? '1/2-1/2' : move.color === 'w' ? '1-0' : '0-1';
      room.termination = chess.isCheckmate() ? 'Checkmate' : 'Draw by chess rules';
    }
    room.turnStartedAt = room.status === 'playing' && room.remainingMs ? Date.now() : null;
    res.json(getOnlineChessState(room, req.header('x-game-token')!));
  } catch {
    res.status(400).json({ error: 'That move is not legal in this position.' });
  }
});

app.post('/api/online-games/:code/action', (req, res) => {
  const player = findOnlineChessPlayer(req, res);
  if (!player) return;
  const { room, color } = player;
  updateOnlineGameClock(room);
  const action = req.body?.action;
  if (room.status !== 'playing') {
    res.status(409).json({ error: 'This game has already finished.' });
    return;
  }
  if (action === 'resign') {
    room.status = 'finished';
    room.result = color === 'w' ? '0-1' : '1-0';
    room.termination = 'Resignation';
    room.turnStartedAt = null;
  } else if (action === 'draw-offer') {
    room.drawOfferBy = color;
  } else if (action === 'draw-accept') {
    if (!room.drawOfferBy || room.drawOfferBy === color) {
      res.status(409).json({ error: 'There is no opponent draw offer to accept.' });
      return;
    }
    room.status = 'finished';
    room.result = '1/2-1/2';
    room.termination = 'Draw agreed';
    room.drawOfferBy = null;
    room.turnStartedAt = null;
  } else if (action === 'draw-decline') {
    if (room.drawOfferBy !== color) {
      res.status(409).json({ error: 'There is no draw offer from you to withdraw.' });
      return;
    }
    room.drawOfferBy = null;
  } else if (action === 'draw-reject') {
    if (!room.drawOfferBy || room.drawOfferBy === color) {
      res.status(409).json({ error: 'There is no opponent draw offer to decline.' });
      return;
    }
    room.drawOfferBy = null;
  } else {
    res.status(400).json({ error: 'Choose a valid game action.' });
    return;
  }
  room.updatedAt = Date.now();
  res.json(getOnlineChessState(room, req.header('x-game-token')!));
});

const translationRequestCounts = new Map<string, { startedAt: number; count: number }>();

function protectChessNotation(text: string): { text: string; restore: (translated: string) => string } {
  const protectedValues: string[] = [];
  const notationPattern = /(?<![\p{L}\p{N}])(?:(?:\d+\.{1,3})?(?:O-O-O|O-O|0-0-0|0-0|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[+#])|(?:[prnbqkPRNBQK1-8]+\/){7}[prnbqkPRNBQK1-8]+ [wb] (?:KQ?k?q?|kq?|-|-) (?:[a-h][36]|-) \d+ \d+)(?![\p{L}\p{N}])/gu;
  const protectedText = text.replace(notationPattern, (notation) => {
    const token = `ZXQCHESSNOTATION${protectedValues.length}ZXQ`;
    protectedValues.push(notation);
    return token;
  });

  return {
    text: protectedText,
    restore: (translated) => {
      const everyTokenPresent = protectedValues.every((_, index) =>
        translated.includes(`ZXQCHESSNOTATION${index}ZXQ`)
      );
      if (!everyTokenPresent) return null;
      return translated.replace(/ZXQCHESSNOTATION(\d+)ZXQ/g, (token, index: string) =>
        protectedValues[Number(index)] ?? token
      );
    },
  };
}

app.post('/api/translate', async (req, res) => {
  try {
    const { language, texts } = req.body || {};
    if (typeof language !== 'string' || !supportedLanguageCodes.includes(language)) {
      res.status(400).json({ error: 'Choose a supported language.' });
      return;
    }
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > 30 || texts.some((text) => typeof text !== 'string')) {
      res.status(400).json({ error: 'Provide between 1 and 30 text strings.' });
      return;
    }
    if (texts.some((text: string) => text.length > 10000) || texts.reduce((total: number, text: string) => total + text.length, 0) > 10000) {
      res.status(413).json({ error: 'The translation batch is too large.' });
      return;
    }

    const now = Date.now();
    const clientAddress = req.ip || 'unknown';
    const clientLimit = translationRequestCounts.get(clientAddress);
    if (clientLimit && now - clientLimit.startedAt < 60_000 && clientLimit.count >= 120) {
      res.status(429).json({ error: 'Translation rate limit reached. Please wait a minute and try again.' });
      return;
    }
    translationRequestCounts.set(clientAddress, {
      startedAt: clientLimit && now - clientLimit.startedAt < 60_000 ? clientLimit.startedAt : now,
      count: clientLimit && now - clientLimit.startedAt < 60_000 ? clientLimit.count + 1 : 1,
    });

    const ai = getAI();
    if (!ai) {
      res.json({ translations: texts, source: 'fallback' });
      return;
    }

    const languageName = new Intl.DisplayNames(['en'], { type: 'language' }).of(language) || language;
    const protectedTexts = texts.map(protectChessNotation);
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: `Translate every string in the JSON array into ${languageName}. Return only a JSON array of translated strings in the same order and with the same number of items. Keep every ZXQCHESSNOTATION<number>ZXQ token exactly unchanged; each token represents chess notation, coordinates, or FEN and must be copied verbatim. Preserve ECO codes, numbers, Markdown structure, and placeholders. Translate explanatory prose, headings, buttons, labels, and messages.\n\n${JSON.stringify(protectedTexts.map(({ text }) => text))}`,
      config: { temperature: 0.1 },
    });

    const output = (response.text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const translatedTexts: unknown = JSON.parse(output);
    if (!Array.isArray(translatedTexts) || translatedTexts.length !== texts.length || translatedTexts.some((text) => typeof text !== 'string')) {
      res.status(502).json({ error: 'The translation service returned an invalid response.' });
      return;
    }

    const translations = translatedTexts.map((text, index) => protectedTexts[index].restore(text));
    if (translations.some((text) => text === null)) {
      res.status(502).json({ error: 'The translation service changed protected chess notation.' });
      return;
    }
    res.json({ translations, source: 'gemini' });
  } catch (error) {
    console.error('Gemini translation error:', error);
    res.status(502).json({ error: 'Translation failed. Please try selecting the language again.' });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { prompt, currentOpening, currentVariation, chatHistory, analyzedGameContext } = req.body;
    const requestedLanguage = req.body?.language;
    const language = typeof requestedLanguage === 'string' && supportedLanguageCodes.includes(requestedLanguage)
      ? requestedLanguage
      : 'en';

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }

    const trimmedPrompt = prompt.trim();
    const isChess = Boolean(analyzedGameContext) || isLikelyChessQuery(trimmedPrompt);

    // Helper for engine-grounded fallback response when Gemini API is unavailable
    const buildEngineGroundedFallback = (): string | null => {
      if (!analyzedGameContext || typeof analyzedGameContext !== 'object') return null;
      if (analyzedGameContext.isInitialPgnAnalysis && typeof analyzedGameContext.engineSummary === 'string') {
        return analyzedGameContext.engineSummary;
      }
      const movesArr: any[] = Array.isArray(analyzedGameContext.moves) ? analyzedGameContext.moves : [];
      const moveNumMatch = trimmedPrompt.match(/\bmove\s+(\d+)\b/i);
      if (moveNumMatch && movesArr.length > 0) {
        const targetNum = Number(moveNumMatch[1]);
        const matched = movesArr.filter((m) => m.moveNumber === targetNum);
        if (matched.length > 0) {
          return matched
            .map(
              (m) =>
                `### Move ${m.moveNumber}${m.color === 'Black' ? '...' : '.'}${m.san} (${m.color} — ${String(m.classification).toUpperCase()})\n- **Evaluation**: ${m.evalBefore} → ${m.evalAfter}${m.cpl ? ` (Centipawn Loss: ${m.cpl})` : ''}\n- **Coach Note**: ${m.explanation}${m.bestMove && m.bestMove !== m.san ? `\n- **Engine Best Move**: **${m.bestMove}**` : ''}`
            )
            .join('\n\n');
        }
      }
      if (/advantage|lose|mistake|blunder|turning|wrong/i.test(trimmedPrompt) && movesArr.length > 0) {
        const errors = movesArr.filter((m) => m.classification === 'blunder' || m.classification === 'mistake');
        if (errors.length > 0) {
          return (
            `### Where the Advantage Shifted\n` +
            errors
              .slice(0, 4)
              .map(
                (m) =>
                  `- **Move ${m.moveNumber}${m.color === 'Black' ? '...' : '.'}${m.san}** (${m.color}, ${String(m.classification).toUpperCase()}, ${m.evalBefore} → ${m.evalAfter}): ${m.explanation}${m.bestMove && m.bestMove !== m.san ? ` **Best continuation: ${m.bestMove}.**` : ''}`
              )
              .join('\n')
          );
        }
      }
      if (typeof analyzedGameContext.engineSummary === 'string') {
        return analyzedGameContext.engineSummary;
      }
      return null;
    };

    // If clearly non-chess, discard immediately without consuming API tokens
    const nonChessStrictKeywords = [
      'weather', 'football', 'cricket', 'baseball', 'cooking', 'recipe',
      'python code', 'javascript code', 'write code', 'movie', 'actor',
      'celebrity', 'bitcoin', 'crypto', 'politics', 'election', 'song lyrics'
    ];
    const isDefinitelyNonChess = nonChessStrictKeywords.some((kw) =>
      trimmedPrompt.toLowerCase().includes(kw)
    );

    if (isDefinitelyNonChess && !trimmedPrompt.toLowerCase().includes('chess') && !analyzedGameContext) {
      res.json({
        reply:
          'I am a specialized Chess AI Assistant. I can only answer questions related to chess—such as openings, strategies, tactical patterns, endgame techniques, rules, and grandmaster games. Please ask a chess question!',
        isChessRelated: false,
        discarded: true,
      });
      return;
    }

    const ai = getAI();
    if (!ai) {
      const engineFallback = buildEngineGroundedFallback();
      const reply =
        engineFallback ||
        getFallbackChessResponse(
          trimmedPrompt,
          currentOpening ? `${currentOpening} (${currentVariation || ''})` : undefined
        );
      res.json({
        reply,
        isChessRelated: isChess,
        discarded: !isChess,
        source: engineFallback ? 'engine-verified' : 'fallback',
      });
      return;
    }

    // Build context string
    let contextStr = '';
    if (currentOpening) {
      contextStr += `User is currently examining: Opening: "${currentOpening}"`;
      if (currentVariation) {
        contextStr += `, Variation: "${currentVariation}"`;
      }
      contextStr += '.\n';
    }

    if (analyzedGameContext && typeof analyzedGameContext === 'object') {
      contextStr += `\nENGINE-VERIFIED GAME ANALYSIS CONTEXT (SOURCE OF TRUTH — DO NOT INVENT MOVES OR EVALUATIONS, AND NEVER REPEAT THE RAW PGN):\n`;
      contextStr += `Game: ${analyzedGameContext.white || 'White'} vs ${analyzedGameContext.black || 'Black'} | Result: ${analyzedGameContext.result || '*'} | Opening: ${analyzedGameContext.opening || 'Unknown'}\n`;
      contextStr += `Accuracy: White ${analyzedGameContext.whiteAccuracy ?? '?'}%, Black ${analyzedGameContext.blackAccuracy ?? '?'}%\n`;
      if (typeof analyzedGameContext.engineSummary === 'string') {
        contextStr += `${analyzedGameContext.engineSummary}\n`;
      }
      if (Array.isArray(analyzedGameContext.moves) && analyzedGameContext.moves.length > 0) {
        const moveLines = analyzedGameContext.moves
          .slice(0, 120)
          .map(
            (m: any) =>
              `${m.moveNumber}${m.color === 'Black' ? '...' : '.'}${m.san} [${m.classification}] eval ${m.evalBefore}->${m.evalAfter}${m.bestMove && m.bestMove !== m.san ? ` (best: ${m.bestMove})` : ''}`
          )
          .join(' | ');
        contextStr += `Engine Move Table: ${moveLines}\n`;
      }
    }

    if (Array.isArray(chatHistory) && chatHistory.length > 0) {
      const historyLines = chatHistory
        .slice(-6)
        .map((h: any) => `${h.sender === 'user' ? 'User' : 'Coach'}: ${String(h.text || '').slice(0, 350)}`)
        .join('\n');
      contextStr += `\nRecent Conversation:\n${historyLines}\n`;
    }

    const fullPrompt = `${buildChessLanguageInstruction(language)}\n\n${contextStr}\nUser request: ${trimmedPrompt}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: fullPrompt,
      config: {
        systemInstruction: `${CHESS_SYSTEM_INSTRUCTION}\n\nWhen ENGINE-VERIFIED GAME ANALYSIS CONTEXT is provided, act as a Grandmaster Chess Coach: explain the engine's actual findings (overview, opening, tactical moments, best moves, mistakes/blunders, missed opportunities, positional notes, endgame, and improvement advice). NEVER echo or repeat raw PGN text, and NEVER invent moves or evaluations not supported by the engine context.\n\n${buildChessLanguageInstruction(language)}`,
        temperature: 0.45,
      },
    });

    const replyText = response.text || '';
    const isDiscardReply =
      !analyzedGameContext &&
      (replyText.toLowerCase().includes('specialized chess ai') ||
        replyText.toLowerCase().includes('only answer questions related to chess'));

    res.json({
      reply: replyText,
      isChessRelated: !isDiscardReply,
      discarded: isDiscardReply,
      source: 'gemini',
    });
  } catch (error: any) {
    console.error('Gemini API chat error:', error);
    const engineSummary = req.body?.analyzedGameContext?.engineSummary;
    const fallbackReply =
      typeof engineSummary === 'string' && engineSummary.trim()
        ? engineSummary
        : getFallbackChessResponse(req.body?.prompt || '');
    res.json({
      reply: fallbackReply,
      isChessRelated: true,
      discarded: false,
      source: engineSummary ? 'engine-verified-on-error' : 'fallback-on-error',
    });
  }
});

const SCREENSHOT_VISION_PROMPT = `You are a precision chess board computer-vision engine.
Carefully inspect the uploaded image and reconstruct the exact chess position across all 64 squares.

CRITICAL RULES:
1. First verify whether the image actually shows a readable 8x8 chessboard. If not, or if the image is too blurry/cropped/obstructed to identify pieces reliably, set "isChessboard": false and explain why in "error".
2. Detect board orientation:
   - "white" if rank 1 (a1..h1) is at the bottom and file a is on the left.
   - "black" if rank 8 (h8..a8) is at the bottom and file h is on the left (rotated board).
   Use visible board coordinates (1-8, a-h), piece placement, pawn direction, and UI labels to determine orientation.
3. Read EVERY SINGLE SQUARE from rank 8 down to rank 1, and from file a to file h (standard FEN order: rank 8 first, rank 1 last, ALWAYS in White-standard FEN coordinate order even if the screenshot is rotated to Black's perspective!).
4. Use standard FEN piece letters:
   - White pieces (uppercase): K, Q, R, B, N, P
   - Black pieces (lowercase): k, q, r, b, n, p
   - Empty consecutive squares: digits 1 through 8. Each of the 8 ranks MUST sum to exactly 8.
5. NEVER assume the starting position. NEVER invent or hallucinate pieces that are not clearly on the board.
6. Handle all common chess themes and piece sets (Chess.com, Lichess, Chess24, ChessBase, physical/2D boards, wood/green/blue/dark themes).
7. Side to move ("w" or "b"): determine from move highlights, active clock, turn indicator, or check state if visible; otherwise set "unknown".
8. Castling rights: determine from king/rook positions if clearly eligible (e.g. "KQkq", "KQ", "-"), or set "unknown".
9. En passant square: if a two-square pawn advance is clearly highlighted as the last move and en passant is legal, include the target square (e.g. "e3"), otherwise "-".

Respond ONLY with a valid JSON object matching this exact schema (no markdown fences, no extra prose):
{
  "isChessboard": true,
  "confidence": "high" | "medium" | "low",
  "boardOrientation": "white" | "black",
  "piecePlacement": "<8 slash-separated FEN ranks>",
  "sideToMove": "w" | "b" | "unknown",
  "castlingRights": "<KQkq subset or - or unknown>",
  "enPassant": "<square or ->",
  "notes": "<short note about any uncertainty or defaults>",
  "error": null
}`;

function expandFenRank(rank: string): string[] | null {
  const squares: string[] = [];
  for (const ch of rank) {
    if (ch >= '1' && ch <= '8') {
      const count = Number(ch);
      for (let i = 0; i < count; i++) squares.push('');
    } else if ('pnbrqkPNBRQK'.includes(ch)) {
      squares.push(ch);
    } else {
      return null;
    }
  }
  return squares.length === 8 ? squares : null;
}

function sanitizeAndValidateVisionFen(parsed: any): {
  ok: true;
  fen: string;
  orientation: 'white' | 'black';
  sideToMove: 'w' | 'b';
  sideToMoveDefaulted: boolean;
  castlingDefaulted: boolean;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
} | { ok: false; error: string } {
  if (!parsed || parsed.isChessboard === false) {
    return {
      ok: false,
      error:
        (typeof parsed?.error === 'string' && parsed.error.trim()) ||
        'No readable chessboard was detected in this image. Please upload a clearer chessboard screenshot or set up the position manually.',
    };
  }

  const rawPlacement = typeof parsed.piecePlacement === 'string' ? parsed.piecePlacement.trim() : '';
  const placementOnly = rawPlacement.split(/\s+/)[0] || '';
  const ranks = placementOnly.split('/');
  if (ranks.length !== 8) {
    return {
      ok: false,
      error: 'Could not read all 8 ranks from the screenshot. Please upload a clearer, uncropped board image.',
    };
  }

  const grid: string[][] = [];
  let whiteKings = 0;
  let blackKings = 0;
  for (let r = 0; r < 8; r++) {
    const row = expandFenRank(ranks[r]);
    if (!row) {
      return {
        ok: false,
        error: 'The screenshot could not be mapped cleanly to 64 squares. Please upload a clearer image or adjust the board manually.',
      };
    }
    for (let c = 0; c < 8; c++) {
      const sq = row[c];
      if (sq === 'K') whiteKings += 1;
      if (sq === 'k') blackKings += 1;
      if ((r === 0 || r === 7) && (sq === 'P' || sq === 'p')) {
        return {
          ok: false,
          error: 'Detected an impossible pawn on the 1st or 8th rank. Please upload a clearer screenshot or correct the position manually.',
        };
      }
    }
    grid.push(row);
  }

  if (whiteKings !== 1 || blackKings !== 1) {
    return {
      ok: false,
      error: 'Could not clearly identify both the White King and Black King. Please upload a clearer chessboard screenshot.',
    };
  }

  // Determine legally eligible castling rights based on king/rook squares
  const eligibleCastling =
    (grid[7][4] === 'K' && grid[7][7] === 'R' ? 'K' : '') +
    (grid[7][4] === 'K' && grid[7][0] === 'R' ? 'Q' : '') +
    (grid[0][4] === 'k' && grid[0][7] === 'r' ? 'k' : '') +
    (grid[0][4] === 'k' && grid[0][0] === 'r' ? 'q' : '');

  const rawCastling = typeof parsed.castlingRights === 'string' ? parsed.castlingRights.trim() : 'unknown';
  let castlingDefaulted = false;
  let castling = '-';
  if (rawCastling === 'unknown' || rawCastling === '') {
    castling = eligibleCastling || '-';
    castlingDefaulted = true;
  } else if (rawCastling === '-') {
    castling = '-';
  } else {
    const filtered = ['K', 'Q', 'k', 'q']
      .filter((flag) => rawCastling.includes(flag) && eligibleCastling.includes(flag))
      .join('');
    castling = filtered || '-';
  }

  const rawTurn = typeof parsed.sideToMove === 'string' ? parsed.sideToMove.trim().toLowerCase() : 'unknown';
  let sideToMove: 'w' | 'b' = rawTurn === 'b' ? 'b' : 'w';
  let sideToMoveDefaulted = rawTurn !== 'w' && rawTurn !== 'b';

  const rawEp = typeof parsed.enPassant === 'string' ? parsed.enPassant.trim() : '-';
  let enPassant = /^[a-h][36]$/.test(rawEp) ? rawEp : '-';

  const buildCandidateFen = (turn: 'w' | 'b', ep: string) =>
    `${placementOnly} ${turn} ${castling} ${ep} 0 1`;

  let candidateFen = buildCandidateFen(sideToMove, enPassant);
  let validation = validateFen(candidateFen);

  // If en passant square caused invalidity, clear en passant and retry
  if (!validation.ok && enPassant !== '-') {
    enPassant = '-';
    candidateFen = buildCandidateFen(sideToMove, enPassant);
    validation = validateFen(candidateFen);
  }

  // Verify loadability with chess.js (handles opponent-already-in-check case)
  const tryLoad = (fen: string): string | null => {
    if (!validateFen(fen).ok) return null;
    try {
      const c = new Chess(fen);
      return c.fen();
    } catch {
      return null;
    }
  };

  let finalFen = tryLoad(candidateFen);
  if (!finalFen) {
    // Try flipping side-to-move (e.g., if sideToMove was defaulted to 'w' while Black is in check)
    const flippedTurn: 'w' | 'b' = sideToMove === 'w' ? 'b' : 'w';
    const flippedFen = tryLoad(buildCandidateFen(flippedTurn, '-'));
    if (flippedFen) {
      finalFen = flippedFen;
      sideToMove = flippedTurn;
      enPassant = '-';
      sideToMoveDefaulted = false;
    }
  }

  if (!finalFen) {
    return {
      ok: false,
      error: 'The recognized pieces did not form a legal chess position. Please upload a clearer screenshot or adjust the board manually.',
    };
  }

  const confidence: 'high' | 'medium' | 'low' =
    parsed.confidence === 'high' || parsed.confidence === 'low' ? parsed.confidence : 'medium';
  const orientation: 'white' | 'black' =
    parsed.boardOrientation === 'black' ? 'black' : 'white';

  const noteParts: string[] = [];
  if (typeof parsed.notes === 'string' && parsed.notes.trim()) {
    noteParts.push(parsed.notes.trim());
  }
  if (sideToMoveDefaulted) {
    noteParts.push('Side to move could not be determined from the screenshot and defaulted to White (you can switch it below).');
  }
  if (castlingDefaulted) {
    noteParts.push(`Castling rights defaulted to "${castling}" based on King and Rook positions.`);
  }
  if (confidence === 'low') {
    noteParts.push('Recognition confidence is low — please verify the pieces or upload a clearer screenshot.');
  }

  return {
    ok: true,
    fen: finalFen,
    orientation,
    sideToMove,
    sideToMoveDefaulted,
    castlingDefaulted,
    confidence,
    notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
  };
}

app.post('/api/analyze-screenshot', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body || {};
    if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
      res.status(400).json({ error: 'Please select a chessboard screenshot image to analyze.' });
      return;
    }

    const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : '';
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
    if (!allowedMimes.has(normalizedMime)) {
      res.status(400).json({ error: 'Unsupported image format. Please upload a PNG, JPG, or JPEG screenshot.' });
      return;
    }

    const ai = getAI();
    if (!ai) {
      res.status(503).json({
        error: 'AI Vision service is not configured on this server (missing GEMINI_API_KEY). You can still paste a FEN or set up the board manually.',
      });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
    const rawText = (
      await generateVisionContentWithFallback(
        ai,
        [
          { text: SCREENSHOT_VISION_PROMPT },
          {
            inlineData: {
              mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
              data: cleanBase64,
            },
          },
        ],
        0.1
      )
    )
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(422).json({
          error: 'AI could not extract a chessboard from this image. Please upload a clearer screenshot or set up the position manually.',
        });
        return;
      }
      parsed = JSON.parse(jsonMatch[0]);
    }

    const validated = sanitizeAndValidateVisionFen(parsed);
    if (validated.ok === false) {
      res.status(422).json({ error: validated.error });
      return;
    }

    res.json({
      fen: validated.fen,
      orientation: validated.orientation,
      sideToMove: validated.sideToMove,
      sideToMoveDefaulted: validated.sideToMoveDefaulted,
      castlingDefaulted: validated.castlingDefaulted,
      confidence: validated.confidence,
      notes: validated.notes,
    });
  } catch (error) {
    console.error('Screenshot vision analysis error:', error);
    res.status(502).json({
      error: 'Could not process the chessboard screenshot right now. Please try again with a clearer PNG/JPG image.',
    });
  }
});

const VIDEO_TO_PGN_PROMPT = `You are the built-in Grandmaster Chess Vision AI inside Prof.Chess.
The user has provided a real chess game video (either chronological video frames or a YouTube/video link) showing pieces being played on a chessboard — NOT a text PGN file.

Your job:
1. Watch the chessboard visually from start to finish and identify the board orientation ("white" if White pieces start at the bottom, "black" if Black pieces start at the bottom).
2. Determine if the game starts from the standard starting position (set "startFen": null) or from a mid-game position (provide the exact legal starting FEN in "startFen").
3. Track every single piece movement visually on the 8x8 board in exact chronological order and convert the played chess game into valid moves.
4. Provide BOTH:
   - "moves": array of Standard Algebraic Notation (SAN) strings, e.g. ["e4", "e5", "Nf3", "Nc6", "Bb5"]
   - "uciMoves": array of matching UCI coordinate moves (from-square + to-square), e.g. ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]

Return ONLY valid JSON (no markdown fences, no prose outside JSON):
{
  "moves": ["e4", "e5", "Nf3", "Nc6"],
  "uciMoves": ["e2e4", "e7e5", "g1f3", "b8c6"],
  "startFen": null,
  "orientation": "white" | "black",
  "confidence": "high" | "medium" | "low",
  "notes": "Short summary of the chess game visually observed in the video"
}

Rules:
- Reconstruct moves strictly by watching the pieces move on the chessboard in the video.
- Every move must be legal in chronological order from the starting position (or startFen).
- If no chessboard or chess moves are visible in the video, return { "moves": [], "uciMoves": [], "confidence": "low", "notes": "No readable chessboard moves were visible in the video." }.`;

app.post('/api/analyze-chess-video', async (req, res) => {
  try {
    const { frames, mimeType, durationSec } = req.body || {};
    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'Please upload a chess video with readable frames.' });
      return;
    }

    const cleanFrames = frames
      .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      .slice(0, 24)
      .map((f) => f.replace(/^data:image\/[a-z+]+;base64,/i, '').trim());

    if (cleanFrames.length === 0) {
      res.status(400).json({ error: 'No valid video frames were received for analysis.' });
      return;
    }

    const ai = getAI();
    if (!ai) {
      res.status(503).json({
        error: 'AI Video Vision service is not configured on this server (missing GEMINI_API_KEY). You can still paste or upload a .pgn file directly.',
      });
      return;
    }

    const normalizedMime =
      typeof mimeType === 'string' && mimeType.toLowerCase().includes('png')
        ? 'image/png'
        : 'image/jpeg';

    const parts: any[] = [
      {
        text: `${VIDEO_TO_PGN_PROMPT}\nTotal frames provided: ${cleanFrames.length}${
          typeof durationSec === 'number' ? ` (video duration: ${durationSec}s)` : ''
        }.`,
      },
      ...cleanFrames.map((data) => ({
        inlineData: {
          mimeType: normalizedMime,
          data,
        },
      })),
    ];

    const rawText = (await generateVisionContentWithFallback(ai, parts, 0.1))
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(422).json({
          error: 'AI could not reconstruct chess moves from this video. Please upload a clearer top-down board recording.',
        });
        return;
      }
      parsed = JSON.parse(jsonMatch[0]);
    }

    let rawMoves: string[] = Array.isArray(parsed?.moves)
      ? parsed.moves.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];
    const rawUciMoves: string[] = Array.isArray(parsed?.uciMoves)
      ? parsed.uciMoves.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length >= 4)
      : [];
    if (rawMoves.length === 0 && typeof parsed?.pgn === 'string' && parsed.pgn.trim()) {
      rawMoves = extractEmbeddedPgnMovesFromText(parsed.pgn);
    }

    if (rawMoves.length === 0 && rawUciMoves.length === 0) {
      res.status(422).json({
        error:
          typeof parsed?.notes === 'string' && parsed.notes.trim()
            ? parsed.notes.trim()
            : 'No legal chess moves could be recognized from the board in this video. Please upload a clearer recording.',
      });
      return;
    }

    const built = buildValidatedPgnFromMoves(rawMoves, parsed?.startFen, 'Video Input Analysis', rawUciMoves);
    if (built.ok === false) {
      res.status(422).json({ error: built.error });
      return;
    }

    const noteParts: string[] = [];
    if (typeof parsed?.notes === 'string' && parsed.notes.trim()) {
      noteParts.push(parsed.notes.trim());
    }
    if (built.skippedCount > 0) {
      noteParts.push(`Stopped cleanly after ${built.validSans.length} verified legal moves.`);
    }

    res.json({
      pgn: built.pgn,
      moves: built.validSans,
      movesCount: built.validSans.length,
      orientation: parsed?.orientation === 'black' ? 'black' : 'white',
      confidence:
        parsed?.confidence === 'high' || parsed?.confidence === 'low'
          ? parsed.confidence
          : 'medium',
      notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
    });
  } catch (error) {
    console.error('Chess video analysis error:', error);
    const detail = error instanceof Error ? error.message : '';
    res.status(502).json({
      error: detail
        ? `Could not convert the chess video to PGN: ${detail.slice(0, 180)}`
        : 'Could not convert the chess video to PGN right now. Please try a shorter or clearer MP4/WebM video.',
    });
  }
});

function buildValidatedPgnFromMoves(
  rawMoves: string[],
  startFenRaw: unknown,
  eventTitle: string,
  rawUciMoves: string[] = []
): { ok: true; pgn: string; validSans: string[]; skippedCount: number } | { ok: false; error: string } {
  const startFen =
    typeof startFenRaw === 'string' && startFenRaw.trim().split(/\s+/).length >= 4
      ? startFenRaw.trim()
      : undefined;

  let chess: Chess;
  try {
    chess = startFen ? new Chess(startFen) : new Chess();
  } catch {
    chess = new Chess();
  }

  const validSans: string[] = [];
  let skippedCount = 0;
  const maxLen = Math.max(rawMoves.length, rawUciMoves.length);

  for (let i = 0; i < maxLen; i++) {
    const token = rawMoves[i] || '';
    const uci = (rawUciMoves[i] || '').trim().toLowerCase();
    const cleaned = token
      .trim()
      .replace(/^\d+\.+\s*/, '')
      .replace(/[!?]+$/g, '')
      .replace(/0-0-0/g, 'O-O-O')
      .replace(/0-0/g, 'O-O')
      .replace(/♔|♚/g, 'K')
      .replace(/♕|♛/g, 'Q')
      .replace(/♖|♜/g, 'R')
      .replace(/♗|♝/g, 'B')
      .replace(/♘|♞/g, 'N');

    let applied = null;
    if (cleaned) {
      try {
        applied = chess.move(cleaned);
      } catch {
        applied = null;
      }
    }

    // Fallback 1: unambiguous UCI coordinate move (e.g. "e2e4", "b1d2", "e7e8q")
    if (!applied && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
      try {
        applied = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
      } catch {
        applied = null;
      }
    }

    // Fallback 2: fuzzy destination match when vision omits disambiguation (e.g. "Nd2" when only one knight can legally go to d2)
    if (!applied && cleaned) {
      const destMatch = cleaned.match(/^([KQRBN])?[a-h]?[1-8]?x?([a-h][1-8])(?:=([QRBN]))?[+#]?$/);
      if (destMatch) {
        const piece = (destMatch[1] || 'P').toLowerCase();
        const to = destMatch[2];
        const promo = destMatch[3]?.toLowerCase();
        const candidates = chess
          .moves({ verbose: true })
          .filter((m) => m.to === to && m.piece === piece && (!promo || m.promotion === promo));
        if (candidates.length === 1) {
          applied = chess.move(candidates[0]);
        }
      }
    }

    if (applied) {
      validSans.push(applied.san);
    } else if (cleaned || uci) {
      skippedCount++;
      break;
    }
  }

  if (validSans.length === 0) {
    return {
      ok: false,
      error: 'The detected moves could not be verified as a legal chess game. Please try a clearer video or link.',
    };
  }

  const safeEvent = (eventTitle || 'Video Input Analysis').replace(/["\r\n]+/g, ' ').trim().slice(0, 80);
  const pgnHeader = [
    `[Event "${safeEvent}"]`,
    '[Site "Prof.Chess AI Video-to-PGN"]',
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]`,
    '[White "White"]',
    '[Black "Black"]',
    '[Result "*"]',
    ...(startFen ? [`[SetUp "1"]`, `[FEN "${startFen}"]`] : []),
  ].join('\n');

  const moveTextParts: string[] = [];
  for (let i = 0; i < validSans.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    const w = validSans[i];
    const b = validSans[i + 1];
    moveTextParts.push(b ? `${moveNum}. ${w} ${b}` : `${moveNum}. ${w}`);
  }
  const pgn = `${pgnHeader}\n\n${moveTextParts.join(' ')} *`;
  return { ok: true, pgn, validSans, skippedCount };
}

function isSafeExternalHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let candidate = rawUrl.trim();
  if (candidate && !/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Please enter a valid video URL starting with https:// or http://.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// video links are supported.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { ok: false, error: 'Private or local network URLs are not allowed.' };
  }
  return { ok: true, url: parsed };
}

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\/+/, '').split('/')[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const vParam = url.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
    const pathMatch = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
    if (pathMatch?.[1]) return pathMatch[1];
  }
  return null;
}

function isYouTubeUrl(url: URL): boolean {
  return extractYouTubeVideoId(url) !== null;
}

function decodeJsonEscapedString(raw: string): string {
  try {
    return JSON.parse(`"${raw.replace(/"/g, '\\"')}"`);
  } catch {
    return raw.replace(/\\n/g, '\n').replace(/\\u0026/g, '&');
  }
}

function extractYouTubeFullDescription(html: string): string {
  const match = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
  if (!match?.[1]) return '';
  return decodeJsonEscapedString(match[1]);
}

function extractLichessGameId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'lichess.org') return null;
  const match = url.pathname.match(/^\/([a-zA-Z0-9]{8})(?:\/|$)/);
  return match?.[1] || null;
}

function extractEmbeddedPgnMovesFromText(text: string): string[] {
  if (!text) return [];
  const match = text.match(/1\.\s*[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?[\s\S]{10,2500}/);
  if (!match) return [];
  const candidate = match[0]
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b[\s\S]*$/, '');
  const tokens = candidate
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+/, '').replace(/[!?]+$/g, '').trim())
    .filter(Boolean);

  const chess = new Chess();
  const valid: string[] = [];
  for (const tok of tokens) {
    try {
      const m = chess.move(tok);
      if (m) valid.push(m.san);
      else break;
    } catch {
      break;
    }
  }
  return valid.length >= 4 ? valid : [];
}

app.post('/api/analyze-chess-video-url', async (req, res) => {
  try {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const check = isSafeExternalHttpUrl(rawUrl);
    if (check.ok === false) {
      res.status(400).json({ error: check.error });
      return;
    }

    const targetUrl = check.url;
    const ytVideoId = extractYouTubeVideoId(targetUrl);
    const yt = ytVideoId !== null;
    const canonicalUrl = yt
      ? `https://www.youtube.com/watch?v=${ytVideoId}`
      : targetUrl.toString();
    let sourceTitle = '';
    let pageDescription = '';
    let directVideoUrl: string | null = null;
    let previewImageUrl: string | null = null;

    // Fast path for Lichess game links (works without AI key!)
    const lichessId = extractLichessGameId(targetUrl);
    if (lichessId) {
      try {
        const liRes = await fetch(`https://lichess.org/game/export/${lichessId}?evals=0&clocks=0`, {
          headers: { Accept: 'application/x-chess-pgn' },
          signal: AbortSignal.timeout(10000),
        });
        if (liRes.ok) {
          const pgnText = (await liRes.text()).trim();
          const moves = extractEmbeddedPgnMovesFromText(pgnText);
          if (moves.length >= 2) {
            const built = buildValidatedPgnFromMoves(moves, null, `Lichess Game ${lichessId}`);
            if (built.ok) {
              res.json({
                pgn: built.pgn,
                moves: built.validSans,
                movesCount: built.validSans.length,
                orientation: 'white',
                confidence: 'high',
                sourceUrl: targetUrl.toString(),
                sourceTitle: `Lichess Game ${lichessId}`,
                notes: 'Imported verified PGN directly from Lichess.',
              });
              return;
            }
          }
        }
      } catch {}
    }

    // Fetch lightweight page metadata (or check if URL is a direct video stream)
    const directExt = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(targetUrl.pathname);
    let directVideoBuffer: { data: string; mimeType: string } | null = null;

    try {
      if (directExt) {
        const vidRes = await fetch(canonicalUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProfChessBot/1.0)' },
          signal: AbortSignal.timeout(15000),
        });
        const ct = (vidRes.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
        if (vidRes.ok && ct.startsWith('video/')) {
          const arr = await vidRes.arrayBuffer();
          if (arr.byteLength > 0 && arr.byteLength <= 18 * 1024 * 1024) {
            directVideoBuffer = {
              data: Buffer.from(arr).toString('base64'),
              mimeType: ct,
            };
          }
        }
      } else {
        const pageRes = await fetch(canonicalUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(10000),
        });
        const ct = (pageRes.headers.get('content-type') || '').toLowerCase();
        if (pageRes.ok && ct.startsWith('video/')) {
          const arr = await pageRes.arrayBuffer();
          if (arr.byteLength > 0 && arr.byteLength <= 18 * 1024 * 1024) {
            directVideoBuffer = {
              data: Buffer.from(arr).toString('base64'),
              mimeType: ct.split(';')[0].trim(),
            };
          }
        } else if (pageRes.ok && ct.includes('text/html')) {
          const fullHtml = await pageRes.text();
          const html = fullHtml.slice(0, 260000);
          const titleMatch =
            html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<title[^>]*>([^<]+)<\/title>/i);
          if (titleMatch?.[1]) sourceTitle = titleMatch[1].trim();

          const ytFullDesc = yt ? extractYouTubeFullDescription(fullHtml) : '';
          const descMatch =
            html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
          pageDescription = (ytFullDesc || descMatch?.[1] || '').trim();

          const ogVid = html.match(
            /<meta[^>]+property=["']og:video(?::secure_url|:url)?["'][^>]+content=["']([^"']+)["']/i
          );
          if (ogVid?.[1] && /\.(mp4|webm|mov)(\?|$)/i.test(ogVid[1])) {
            directVideoUrl = ogVid[1];
          }

          const ogImg = html.match(
            /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
          );
          if (ogImg?.[1]) previewImageUrl = ogImg[1];

          // Fast path: if the full YouTube description or page metadata already contains a valid PGN, validate immediately!
          const embeddedMoves = extractEmbeddedPgnMovesFromText(`${sourceTitle}\n${pageDescription}`);
          if (embeddedMoves.length >= 4) {
            const built = buildValidatedPgnFromMoves(
              embeddedMoves,
              null,
              sourceTitle || 'Video Link Analysis'
            );
            if (built.ok) {
              res.json({
                pgn: built.pgn,
                moves: built.validSans,
                movesCount: built.validSans.length,
                orientation: 'white',
                confidence: 'high',
                sourceUrl: canonicalUrl,
                sourceTitle: sourceTitle || targetUrl.hostname,
                notes: 'Extracted verified PGN directly from the linked video description.',
              });
              return;
            }
          }
        }
      }
    } catch {
      // Continue to Gemini URL / video analysis even if metadata fetch timed out
    }

    // If an og:video direct mp4 was discovered, attempt to fetch it for visual analysis
    if (!directVideoBuffer && directVideoUrl) {
      const vidCheck = isSafeExternalHttpUrl(directVideoUrl);
      if (vidCheck.ok) {
        try {
          const vidRes = await fetch(vidCheck.url.toString(), {
            signal: AbortSignal.timeout(12000),
          });
          const ct = (vidRes.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
          if (vidRes.ok && ct.startsWith('video/')) {
            const arr = await vidRes.arrayBuffer();
            if (arr.byteLength > 0 && arr.byteLength <= 18 * 1024 * 1024) {
              directVideoBuffer = {
                data: Buffer.from(arr).toString('base64'),
                mimeType: ct,
              };
            }
          }
        } catch {}
      }
    }

    const ai = getAI();
    if (!ai) {
      res.status(503).json({
        error:
          'AI Video Vision service is not configured on this server (missing GEMINI_API_KEY). Please configure GEMINI_API_KEY or paste a PGN directly.',
      });
      return;
    }

    const parts: any[] = [
      {
        text: `${VIDEO_TO_PGN_PROMPT}
Source URL: ${canonicalUrl}
${sourceTitle ? `Video Title: ${sourceTitle}` : ''}
${pageDescription ? `Video Description: ${pageDescription.slice(0, 3000)}` : ''}
Watch/inspect the chess game from this video link and return the exact chronological legal SAN moves in JSON.`,
      },
    ];

    if (yt) {
      // Gemini natively supports canonical YouTube watch URLs via fileData.fileUri (without mimeType)
      parts.push({
        fileData: {
          fileUri: canonicalUrl,
        },
      });
    } else if (directVideoBuffer) {
      parts.push({
        inlineData: {
          mimeType: directVideoBuffer.mimeType,
          data: directVideoBuffer.data,
        },
      });
    } else if (previewImageUrl) {
      const imgCheck = isSafeExternalHttpUrl(previewImageUrl);
      if (imgCheck.ok) {
        try {
          const imgRes = await fetch(imgCheck.url.toString(), { signal: AbortSignal.timeout(8000) });
          const ct = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
          if (imgRes.ok && ct.startsWith('image/')) {
            const arr = await imgRes.arrayBuffer();
            if (arr.byteLength > 0 && arr.byteLength <= 5 * 1024 * 1024) {
              parts.push({
                inlineData: {
                  mimeType: ct,
                  data: Buffer.from(arr).toString('base64'),
                },
              });
            }
          }
        } catch {}
      }
    }

    let rawText = '';
    if (yt) {
      // Primary: built-in AI watches the YouTube video directly via fileData.fileUri
      try {
        rawText = await generateVisionContentWithFallback(ai, parts, 0.1);
      } catch {
        // Secondary: retry with explicit video/mp4 mimeType for environments that require it
        const partsWithMime = [
          parts[0],
          { fileData: { fileUri: canonicalUrl, mimeType: 'video/mp4' } },
        ];
        rawText = await generateVisionContentWithFallback(ai, partsWithMime, 0.1);
      }
    } else {
      rawText = await generateVisionContentWithFallback(ai, parts, 0.1);
    }

    rawText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(422).json({
          error:
            'Prof.Chess AI could not visually detect a chess game from this video link. Make sure the video clearly shows the chessboard.',
        });
        return;
      }
      parsed = JSON.parse(jsonMatch[0]);
    }

    let rawMoves: string[] = Array.isArray(parsed?.moves)
      ? parsed.moves.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0)
      : [];
    const rawUciMoves: string[] = Array.isArray(parsed?.uciMoves)
      ? parsed.uciMoves.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length >= 4)
      : [];
    if (rawMoves.length === 0 && typeof parsed?.pgn === 'string' && parsed.pgn.trim()) {
      rawMoves = extractEmbeddedPgnMovesFromText(parsed.pgn);
    }

    if (rawMoves.length === 0 && rawUciMoves.length === 0) {
      res.status(422).json({
        error:
          typeof parsed?.notes === 'string' && parsed.notes.trim()
            ? parsed.notes.trim()
            : 'Prof.Chess AI could not recognize chess moves from this video link. Try a clearer public chess game video.',
      });
      return;
    }

    const built = buildValidatedPgnFromMoves(
      rawMoves,
      parsed?.startFen,
      sourceTitle || 'Video Link Analysis',
      rawUciMoves
    );
    if (built.ok === false) {
      res.status(422).json({ error: built.error });
      return;
    }

    const noteParts: string[] = [];
    if (typeof parsed?.notes === 'string' && parsed.notes.trim()) {
      noteParts.push(parsed.notes.trim());
    }
    if (built.skippedCount > 0) {
      noteParts.push(`Stopped cleanly after ${built.validSans.length} verified legal moves.`);
    }

    res.json({
      pgn: built.pgn,
      moves: built.validSans,
      movesCount: built.validSans.length,
      orientation: parsed?.orientation === 'black' ? 'black' : 'white',
      confidence:
        parsed?.confidence === 'high' || parsed?.confidence === 'low'
          ? parsed.confidence
          : 'medium',
      sourceUrl: targetUrl.toString(),
      sourceTitle: sourceTitle || targetUrl.hostname,
      notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
    });
  } catch (error) {
    console.error('Chess video URL analysis error:', error);
    const detail = error instanceof Error ? error.message : '';
    res.status(502).json({
      error: detail
        ? `Could not process this video link: ${detail.slice(0, 180)}`
        : 'Could not process this video link right now. Make sure the link is public (e.g., YouTube or direct .mp4), or download and upload the video file directly.',
    });
  }
});

// Vite middleware in dev; static serving in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prof.Chess server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
