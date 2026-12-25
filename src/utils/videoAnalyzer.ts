import { Chess } from 'chess.js';
import { parsePgnGame } from './pgnParser';

export interface VideoAnalysisProgress {
  stage: 'loading' | 'extracting' | 'converting' | 'validating';
  percent: number;
  message: string;
}

export interface VideoToPgnResponse {
  pgn: string;
  moves: string[];
  movesCount: number;
  orientation: 'white' | 'black';
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
  framesAnalyzed: number;
  sourceUrl?: string;
  sourceTitle?: string;
}

const SUPPORTED_VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogg']);
const MAX_VIDEO_SIZE_BYTES = 120 * 1024 * 1024; // 120 MB
const MAX_KEY_FRAMES = 10;
const SAMPLE_CANDIDATES = 24;

function computeFrameDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (a.length !== b.length || a.length === 0) return 1;
  let diffSum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 16) {
    diffSum +=
      Math.abs(a[i] - b[i]) +
      Math.abs(a[i + 1] - b[i + 1]) +
      Math.abs(a[i + 2] - b[i + 2]);
    count += 3;
  }
  return count > 0 ? diffSum / (count * 255) : 0;
}

async function extractKeyBoardFrames(
  file: File,
  maxFrames: number,
  maxDim: number,
  jpegQuality: number,
  onProgress?: (progress: VideoAnalysisProgress) => void
): Promise<{ frames: string[]; durationSec: number }> {
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const isVideoMime = file.type.toLowerCase().startsWith('video/');
  if (!isVideoMime && !SUPPORTED_VIDEO_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported video format. Please upload an MP4, WebM, or MOV chess video.');
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error('Video file is too large (max 120 MB). Please upload a shorter or compressed clip.');
  }

  onProgress?.({
    stage: 'loading',
    percent: 8,
    message: 'Loading chess video metadata...',
  });

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error('Timed out while loading video. Please try an MP4 or WebM file.'));
      }, 20000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Could not decode this video in the browser. Please use an MP4 or WebM file.'));
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (duration <= 0.1) {
      throw new Error('The selected video appears to be empty or corrupted.');
    }

    const scale = Math.min(1, maxDim / Math.max(video.videoWidth || maxDim, video.videoHeight || maxDim));
    const width = Math.max(160, Math.round((video.videoWidth || maxDim) * scale));
    const height = Math.max(160, Math.round((video.videoHeight || Math.round(maxDim * 0.6)) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for video frame extraction.');
    }

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = 64;
    diffCanvas.height = 64;
    const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });

    const sampleCount = Math.min(SAMPLE_CANDIDATES, Math.max(6, Math.ceil(duration * 1.2)));
    const candidateFrames: { base64: string; diffScore: number }[] = [];
    let prevPixels: Uint8ClampedArray | null = null;

    for (let i = 0; i < sampleCount; i++) {
      const targetTime =
        sampleCount === 1
          ? 0
          : Math.min(duration - 0.05, (i / (sampleCount - 1)) * Math.max(0.1, duration - 0.08));

      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        const timer = window.setTimeout(done, 1800);
        video.onseeked = () => {
          window.clearTimeout(timer);
          done();
        };
        try {
          video.currentTime = Math.max(0, targetTime);
        } catch {
          window.clearTimeout(timer);
          done();
        }
      });

      ctx.drawImage(video, 0, 0, width, height);

      let diffScore = 1;
      if (diffCtx) {
        diffCtx.drawImage(video, 0, 0, 64, 64);
        const curPixels = diffCtx.getImageData(0, 0, 64, 64).data;
        if (prevPixels) {
          diffScore = computeFrameDiff(prevPixels, curPixels);
        }
        prevPixels = new Uint8ClampedArray(curPixels);
      }

      const isEdge = i === 0 || i === sampleCount - 1;
      if (isEdge || diffScore >= 0.008) {
        const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
        const base64 = dataUrl.split(',')[1] || '';
        if (base64) {
          candidateFrames.push({ base64, diffScore });
        }
      }

      onProgress?.({
        stage: 'extracting',
        percent: 10 + Math.round(((i + 1) / sampleCount) * 40),
        message: `Extracting board frames (${i + 1}/${sampleCount})...`,
      });
    }

    if (candidateFrames.length === 0) {
      throw new Error('Could not extract any readable frames from this video.');
    }

    let selected: string[];
    if (candidateFrames.length <= maxFrames) {
      selected = candidateFrames.map((f) => f.base64);
    } else {
      selected = [];
      for (let k = 0; k < maxFrames; k++) {
        const idx = Math.round((k / (maxFrames - 1)) * (candidateFrames.length - 1));
        selected.push(candidateFrames[idx].base64);
      }
    }

    return { frames: selected, durationSec: duration };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Fallback: if multi-frame video endpoint is unreachable (e.g., 404/413 proxy limit),
 * recognize each key frame via the existing /api/analyze-screenshot endpoint and
 * reconstruct legal chess moves between consecutive board placements using chess.js.
 */
async function reconstructPgnViaFrameScreenshots(
  frames: string[],
  onProgress?: (progress: VideoAnalysisProgress) => void
): Promise<VideoToPgnResponse | null> {
  const placements: { placement: string; fen: string; orientation: 'white' | 'black' }[] = [];
  const sampleFrames = frames.slice(0, 8);

  for (let i = 0; i < sampleFrames.length; i++) {
    onProgress?.({
      stage: 'converting',
      percent: 62 + Math.round(((i + 1) / sampleFrames.length) * 24),
      message: `Analyzing board frame ${i + 1}/${sampleFrames.length} with Prof.Chess AI...`,
    });
    try {
      const res = await fetch('/api/analyze-screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: sampleFrames[i], mimeType: 'image/jpeg' }),
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      if (typeof data?.fen === 'string' && data.fen.trim()) {
        const placement = data.fen.trim().split(/\s+/)[0];
        if (placements.length === 0 || placements[placements.length - 1].placement !== placement) {
          placements.push({
            placement,
            fen: data.fen.trim(),
            orientation: data.orientation === 'black' ? 'black' : 'white',
          });
        }
      }
    } catch {
      // Skip unreadable frame
    }
  }

  if (placements.length < 2) return null;

  const startFen = placements[0].fen;
  let chess: Chess;
  try {
    chess = new Chess(startFen);
  } catch {
    chess = new Chess();
  }

  const moves: string[] = [];
  for (let i = 1; i < placements.length; i++) {
    const targetPlacement = placements[i].placement;
    const legal1 = chess.moves({ verbose: true });
    let matched = false;

    // 1-ply search
    for (const m1 of legal1) {
      const c1 = new Chess(chess.fen());
      c1.move(m1);
      if (c1.fen().split(/\s+/)[0] === targetPlacement) {
        chess.move(m1);
        moves.push(m1.san);
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // 2-ply search (when a frame skipped one half-move)
    outer2: for (const m1 of legal1) {
      const c1 = new Chess(chess.fen());
      c1.move(m1);
      for (const m2 of c1.moves({ verbose: true })) {
        const c2 = new Chess(c1.fen());
        c2.move(m2);
        if (c2.fen().split(/\s+/)[0] === targetPlacement) {
          chess.move(m1);
          chess.move(m2);
          moves.push(m1.san, m2.san);
          matched = true;
          break outer2;
        }
      }
    }
  }

  if (moves.length === 0) return null;

  const isStandardStart =
    startFen.split(/\s+/)[0] === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const header = [
    '[Event "Video Input Analysis"]',
    '[Site "Prof.Chess AI Video-to-PGN"]',
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]`,
    '[White "White"]',
    '[Black "Black"]',
    '[Result "*"]',
    ...(!isStandardStart ? [`[SetUp "1"]`, `[FEN "${startFen}"]`] : []),
  ].join('\n');

  const moveParts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const num = Math.floor(i / 2) + 1;
    moveParts.push(moves[i + 1] ? `${num}. ${moves[i]} ${moves[i + 1]}` : `${num}. ${moves[i]}`);
  }
  const pgn = `${header}\n\n${moveParts.join(' ')} *`;

  return {
    pgn,
    moves,
    movesCount: moves.length,
    orientation: placements[0].orientation,
    confidence: 'medium',
    framesAnalyzed: sampleFrames.length,
    notes: 'Reconstructed moves frame-by-frame with Prof.Chess Vision AI.',
  };
}

async function postVideoFramesToServer(
  frames: string[],
  durationSec: number
): Promise<{ ok: true; payload: any } | { ok: false; status: number; error: string }> {
  const response = await fetch('/api/analyze-chess-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      frames,
      mimeType: 'image/jpeg',
      durationSec: Number(durationSec.toFixed(1)),
    }),
  });

  const rawText = await response.text().catch(() => '');
  let payload: any = {};
  try {
    payload = rawText ? JSON.parse(rawText) : {};
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const msg =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Server returned HTTP ${response.status}${rawText && !rawText.trim().startsWith('<') ? `: ${rawText.slice(0, 120)}` : ''}`;
    return { ok: false, status: response.status, error: msg };
  }

  return { ok: true, payload };
}

export async function analyzeChessVideoToPgn(
  file: File,
  onProgress?: (progress: VideoAnalysisProgress) => void
): Promise<VideoToPgnResponse> {
  // Compact 10-frame payload (~220-350 KB total) so it passes cleanly through every reverse proxy
  const { frames, durationSec } = await extractKeyBoardFrames(file, MAX_KEY_FRAMES, 384, 0.62, onProgress);

  onProgress?.({
    stage: 'converting',
    percent: 60,
    message: `Prof.Chess AI is watching ${frames.length} board frames and converting to PGN...`,
  });

  let attempt = await postVideoFramesToServer(frames, durationSec);

  // Auto-retry with ultra-compact 6 frames if proxy rejected payload size or timed out (413/502/504)
  if (attempt.ok === false && (attempt.status === 413 || attempt.status === 502 || attempt.status === 504)) {
    onProgress?.({
      stage: 'converting',
      percent: 68,
      message: 'Optimizing video frames and retrying with Prof.Chess AI...',
    });
    const compact = await extractKeyBoardFrames(file, 6, 320, 0.58);
    attempt = await postVideoFramesToServer(compact.frames, compact.durationSec);
  }

  // Fallback to frame-by-frame /api/analyze-screenshot + chess.js move reconstruction if /api/analyze-chess-video failed
  if (attempt.ok === false) {
    const fallbackResult = await reconstructPgnViaFrameScreenshots(frames, onProgress);
    if (fallbackResult) {
      onProgress?.({
        stage: 'validating',
        percent: 100,
        message: `Extracted ${fallbackResult.movesCount} legal moves — launching Stockfish analysis!`,
      });
      return fallbackResult;
    }
    throw new Error(attempt.error);
  }

  const payload = attempt.payload;

  onProgress?.({
    stage: 'validating',
    percent: 90,
    message: 'Validating extracted PGN moves...',
  });

  const pgn = typeof payload?.pgn === 'string' ? payload.pgn.trim() : '';
  const parsed = parsePgnGame(pgn);
  if (parsed.ok === false) {
    throw new Error(
      parsed.error || 'No legal chess moves could be reconstructed from this video.'
    );
  }
  if (parsed.game.moves.length === 0) {
    throw new Error('No legal chess moves could be reconstructed from this video.');
  }

  onProgress?.({
    stage: 'validating',
    percent: 100,
    message: `Extracted ${parsed.game.moves.length} legal moves — launching Stockfish analysis!`,
  });

  return {
    pgn,
    moves: parsed.game.moves.map((m) => m.san),
    movesCount: parsed.game.moves.length,
    orientation: payload.orientation === 'black' ? 'black' : 'white',
    confidence:
      payload.confidence === 'high' || payload.confidence === 'low' ? payload.confidence : 'medium',
    notes: typeof payload.notes === 'string' ? payload.notes : undefined,
    framesAnalyzed: frames.length,
  };
}

export async function analyzeChessVideoUrlToPgn(
  rawUrl: string,
  onProgress?: (progress: VideoAnalysisProgress) => void
): Promise<VideoToPgnResponse> {
  let trimmed = rawUrl.trim();
  if (trimmed && !/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error('Please paste a valid video link (e.g. https://youtube.com/watch?v=... or a direct video URL).');
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('Only http:// and https:// video links are supported.');
  }

  onProgress?.({
    stage: 'loading',
    percent: 20,
    message: `Opening video link (${parsedUrl.hostname})...`,
  });

  onProgress?.({
    stage: 'converting',
    percent: 55,
    message: 'Prof.Chess AI is watching the linked chess video and converting moves to PGN...',
  });

  const response = await fetch('/api/analyze-chess-video-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: trimmed }),
  });

  const rawText = await response.text().catch(() => '');
  let payload: any = {};
  try {
    payload = rawText ? JSON.parse(rawText) : {};
  } catch {
    payload = {};
  }

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Could not analyze this video link (HTTP ${response.status}). Make sure the server is updated and the link is public.`
    );
  }

  onProgress?.({
    stage: 'validating',
    percent: 90,
    message: 'Validating extracted PGN moves...',
  });

  const pgn = typeof payload?.pgn === 'string' ? payload.pgn.trim() : '';
  const parsed = parsePgnGame(pgn);
  if (parsed.ok === false) {
    throw new Error(
      parsed.error || 'No legal chess moves could be reconstructed from this video link.'
    );
  }
  if (parsed.game.moves.length === 0) {
    throw new Error('No legal chess moves could be reconstructed from this video link.');
  }

  onProgress?.({
    stage: 'validating',
    percent: 100,
    message: `Extracted ${parsed.game.moves.length} legal moves — launching Stockfish analysis!`,
  });

  return {
    pgn,
    moves: parsed.game.moves.map((m) => m.san),
    movesCount: parsed.game.moves.length,
    orientation: payload.orientation === 'black' ? 'black' : 'white',
    confidence:
      payload.confidence === 'high' || payload.confidence === 'low' ? payload.confidence : 'medium',
    notes: typeof payload.notes === 'string' ? payload.notes : undefined,
    framesAnalyzed: 0,
    sourceUrl: typeof payload.sourceUrl === 'string' ? payload.sourceUrl : trimmed,
    sourceTitle: typeof payload.sourceTitle === 'string' ? payload.sourceTitle : parsedUrl.hostname,
  };
}
