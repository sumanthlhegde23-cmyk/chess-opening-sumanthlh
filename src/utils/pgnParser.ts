import { Chess, Color, Square } from 'chess.js';

export interface PgnHeaders {
  Event?: string;
  Site?: string;
  Date?: string;
  Round?: string;
  White?: string;
  Black?: string;
  Result?: string;
  WhiteElo?: string;
  BlackElo?: string;
  TimeControl?: string;
  Termination?: string;
  ECO?: string;
  Opening?: string;
  FEN?: string;
  SetUp?: string;
  [key: string]: string | undefined;
}

export interface ParsedPgnMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  comment?: string;
  nags?: string[];
  variations?: string[];
}

export interface ParsedPgnGame {
  headers: PgnHeaders;
  initialFen: string;
  moves: ParsedPgnMove[];
  fens: string[]; // length = moves.length + 1
  result: string;
  rawPgn: string;
}

export type PgnParseOutcome =
  | { ok: true; game: ParsedPgnGame }
  | { ok: false; error: string };

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Detects whether a pasted/uploaded string is likely a PGN game (headers or move-numbered SAN sequence).
 */
export function isLikelyPgn(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return false;

  // Standard PGN header tag e.g. [Event "..."] [White "..."]
  if (/^\s*\[(Event|Site|Date|Round|White|Black|Result|ECO|WhiteElo|BlackElo)\s+"[^"]*"\]/im.test(trimmed)) {
    return true;
  }

  // Move-numbered SAN sequence with at least 2 full moves (e.g. "1. e4 e5 2. Nf3 Nc6")
  const moveNumberMatches = trimmed.match(/\b\d+\.\s*[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|\b\d+\.\s*O-O(?:-O)?/g);
  if (moveNumberMatches && moveNumberMatches.length >= 2) {
    // Make sure it's not a short natural-language question with 2 numbers
    const words = trimmed.split(/\s+/).length;
    const hasQuestionMark = trimmed.endsWith('?') && !/\d\.\s*\S+\?/.test(trimmed);
    if (!hasQuestionMark || trimmed.length > 60 || moveNumberMatches.length >= 3) {
      return words >= 4;
    }
  }

  return false;
}

/**
 * Parses a PGN string including headers, move numbers, SAN moves, comments ({...} and ;...),
 * NAGs ($1..$99), nested variations (...), and game results.
 * Validates every move sequentially with chess.js and returns exact parsing errors if invalid.
 */
export function parsePgnGame(rawInput: string): PgnParseOutcome {
  const rawPgn = (rawInput || '').trim();
  if (!rawPgn) {
    return { ok: false, error: 'PGN input is empty. Please paste a PGN or upload a .pgn file.' };
  }

  const headers: PgnHeaders = {};
  const lines = rawPgn.split(/\r?\n/);
  const moveTextLines: string[] = [];

  for (const line of lines) {
    const headerMatch = line.trim().match(/^\[([A-Za-z0-9_]+)\s+"(.*)"\]$/);
    if (headerMatch) {
      headers[headerMatch[1]] = headerMatch[2].replace(/\\"/g, '"');
    } else {
      // Strip semicolon line comments
      const semiIdx = line.indexOf(';');
      moveTextLines.push(semiIdx >= 0 ? line.slice(0, semiIdx) : line);
    }
  }

  const moveText = moveTextLines.join(' ').trim();
  if (!moveText) {
    return {
      ok: false,
      error: 'No chess moves were found in this PGN. Make sure the PGN includes the move list (e.g. 1. e4 e5 2. Nf3 ...).',
    };
  }

  // Initialize chess.js with custom starting FEN if provided
  let initialFen = START_FEN;
  if (headers.FEN) {
    try {
      const check = new Chess(headers.FEN);
      initialFen = check.fen();
    } catch {
      return {
        ok: false,
        error: `Invalid starting [FEN "${headers.FEN}"] header in PGN.`,
      };
    }
  }

  // Tokenize move text while preserving comments {...}, variations (...), NAGs ($n), and tokens
  interface RawMoveToken {
    san: string;
    comment?: string;
    nags: string[];
    variations: string[];
  }

  const tokens: RawMoveToken[] = [];
  let detectedResult = headers.Result || '*';
  let i = 0;
  const n = moveText.length;

  while (i < n) {
    // Skip whitespace
    while (i < n && /\s/.test(moveText[i])) i++;
    if (i >= n) break;

    const ch = moveText[i];

    // Brace comment { ... }
    if (ch === '{') {
      const end = moveText.indexOf('}', i + 1);
      const comment = end >= 0 ? moveText.slice(i + 1, end).trim() : moveText.slice(i + 1).trim();
      if (tokens.length > 0 && comment) {
        const last = tokens[tokens.length - 1];
        last.comment = last.comment ? `${last.comment} ${comment}` : comment;
      }
      i = end >= 0 ? end + 1 : n;
      continue;
    }

    // Nested variation ( ... )
    if (ch === '(') {
      let depth = 1;
      const start = i + 1;
      i++;
      while (i < n && depth > 0) {
        if (moveText[i] === '(') depth++;
        else if (moveText[i] === ')') depth--;
        else if (moveText[i] === '{') {
          const closeBrace = moveText.indexOf('}', i + 1);
          i = closeBrace >= 0 ? closeBrace : n - 1;
        }
        i++;
      }
      const variationText = moveText.slice(start, i - 1).trim();
      if (tokens.length > 0 && variationText) {
        tokens[tokens.length - 1].variations.push(variationText);
      }
      continue;
    }

    // Read normal word token
    const start = i;
    while (i < n && !/[\s{}()]/.test(moveText[i])) i++;
    const word = moveText.slice(start, i);
    if (!word) continue;

    // Result token
    if (word === '1-0' || word === '0-1' || word === '1/2-1/2' || word === '*') {
      detectedResult = word;
      continue;
    }

    // NAG annotation e.g. $1, $2
    if (/^\$\d+$/.test(word)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1].nags.push(word);
      }
      continue;
    }

    // Pure move number token e.g. "1.", "12...", "1..."
    if (/^\d+\.+$/.test(word) || word === '...') {
      continue;
    }

    // Move number attached directly to SAN e.g. "1.e4" or "12...Nf6"
    const attachedMatch = word.match(/^\d+\.+(.+)$/);
    const cleanWord = attachedMatch ? attachedMatch[1] : word;

    // Strip trailing inline glyphs like !, ?, !!, ?!, ?? while preserving check/mate (+, #)
    const san = cleanWord.replace(/[!?]+$/g, '');
    if (!san) continue;

    tokens.push({
      san,
      nags: [],
      variations: [],
    });
  }

  if (tokens.length === 0) {
    return {
      ok: false,
      error: 'Could not extract any valid SAN moves from the PGN text.',
    };
  }

  // Validate and replay every move using chess.js
  const chess = new Chess(initialFen);
  const parsedMoves: ParsedPgnMove[] = [];
  const fens: string[] = [initialFen];

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    const fenBefore = chess.fen();
    const color = chess.turn();
    const moveNumber = Math.floor(idx / 2) + 1;

    try {
      // Normalize 0-0 / 0-0-0 castling notation to standard O-O / O-O-O
      const normalizedSan = tok.san.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
      const applied = chess.move(normalizedSan);
      if (!applied) {
        return {
          ok: false,
          error: `Illegal move "${tok.san}" at move ${moveNumber}${color === 'b' ? '...' : '.'} (ply ${idx + 1}).`,
        };
      }

      const fenAfter = chess.fen();
      parsedMoves.push({
        ply: idx + 1,
        moveNumber,
        color,
        san: applied.san,
        from: applied.from as Square,
        to: applied.to as Square,
        fenBefore,
        fenAfter,
        comment: tok.comment,
        nags: tok.nags.length > 0 ? tok.nags : undefined,
        variations: tok.variations.length > 0 ? tok.variations : undefined,
      });
      fens.push(fenAfter);
    } catch {
      return {
        ok: false,
        error: `Illegal or unrecognized move "${tok.san}" at move ${moveNumber}${color === 'b' ? '...' : '.'} (ply ${idx + 1}).`,
      };
    }
  }

  // Infer result from checkmate if header omitted it
  if (detectedResult === '*' && chess.isCheckmate()) {
    detectedResult = chess.turn() === 'w' ? '0-1' : '1-0';
  } else if (detectedResult === '*' && chess.isDraw()) {
    detectedResult = '1/2-1/2';
  }

  return {
    ok: true,
    game: {
      headers: {
        ...headers,
        Result: headers.Result || detectedResult,
      },
      initialFen,
      moves: parsedMoves,
      fens,
      result: headers.Result || detectedResult,
      rawPgn,
    },
  };
}
