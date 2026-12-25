import { GoogleGenAI } from '@google/genai';
import { Chess } from 'chess.js';

let aiClient: GoogleGenAI | null = null;

export function getServerAI(): GoogleGenAI | null {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();
  if (!key) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: key });
  }
  return aiClient;
}

export const VISION_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.8-flash'];

export async function generateVisionText(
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
    }
  }
  throw lastError || new Error('All configured Gemini Vision models failed to respond.');
}

export const VIDEO_TO_PGN_PROMPT = `You are the built-in Grandmaster Chess Vision AI inside Prof.Chess.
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

export function extractEmbeddedPgnMovesFromText(text: string): string[] {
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

export function buildValidatedPgnFromMoves(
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

  const safeEvent = (eventTitle || 'Video Input Analysis')
    .replace(/["\r\n]+/g, ' ')
    .trim()
    .slice(0, 80);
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

export function isSafeExternalHttpUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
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

export function extractYouTubeVideoId(url: URL): string | null {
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

export function extractYouTubeFullDescription(html: string): string {
  const match = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
  if (!match?.[1]) return '';
  try {
    return JSON.parse(`"${match[1].replace(/"/g, '\\"')}"`);
  } catch {
    return match[1].replace(/\\n/g, '\n').replace(/\\u0026/g, '&');
  }
}

export function extractLichessGameId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'lichess.org') return null;
  const match = url.pathname.match(/^\/([a-zA-Z0-9]{8})(?:\/|$)/);
  return match?.[1] || null;
}

export function parseJsonBody(req: any): any {
  if (!req?.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}
