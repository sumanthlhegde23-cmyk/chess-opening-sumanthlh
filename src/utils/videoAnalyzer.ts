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
const MAX_KEY_FRAMES = 14;
const SAMPLE_CANDIDATES = 28;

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

    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth || 512, video.videoHeight || 512));
    const width = Math.max(160, Math.round((video.videoWidth || 512) * scale));
    const height = Math.max(160, Math.round((video.videoHeight || 288) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for video frame extraction.');
    }

    // Small thumbnail canvas for fast change-detection deduplication
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = 64;
    diffCanvas.height = 64;
    const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });

    const sampleCount = Math.min(SAMPLE_CANDIDATES, Math.max(6, Math.ceil(duration * 1.5)));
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

      // Keep first frame, last frame, and frames where the board visually changed
      const isEdge = i === 0 || i === sampleCount - 1;
      if (isEdge || diffScore >= 0.008) {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1] || '';
        if (base64) {
          candidateFrames.push({ base64, diffScore });
        }
      }

      onProgress?.({
        stage: 'extracting',
        percent: 10 + Math.round(((i + 1) / sampleCount) * 42),
        message: `Extracting board frames (${i + 1}/${sampleCount})...`,
      });
    }

    if (candidateFrames.length === 0) {
      throw new Error('Could not extract any readable frames from this video.');
    }

    // Evenly subsample if more than MAX_KEY_FRAMES were captured
    let selected: string[];
    if (candidateFrames.length <= MAX_KEY_FRAMES) {
      selected = candidateFrames.map((f) => f.base64);
    } else {
      selected = [];
      for (let k = 0; k < MAX_KEY_FRAMES; k++) {
        const idx = Math.round((k / (MAX_KEY_FRAMES - 1)) * (candidateFrames.length - 1));
        selected.push(candidateFrames[idx].base64);
      }
    }

    return { frames: selected, durationSec: duration };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function analyzeChessVideoToPgn(
  file: File,
  onProgress?: (progress: VideoAnalysisProgress) => void
): Promise<VideoToPgnResponse> {
  const { frames, durationSec } = await extractKeyBoardFrames(file, onProgress);

  onProgress?.({
    stage: 'converting',
    percent: 62,
    message: `Converting ${frames.length} board frames into PGN with AI Vision...`,
  });

  const response = await fetch('/api/analyze-chess-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      frames,
      mimeType: 'image/jpeg',
      durationSec: Number(durationSec.toFixed(1)),
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'Could not convert this chess video into PGN. Please upload a clearer top-down board recording.'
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
    message: 'Analyzing linked chess video and converting moves to PGN...',
  });

  const response = await fetch('/api/analyze-chess-video-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: trimmed }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'Could not extract a chess game from this video link. Try a public YouTube chess video or upload the video file directly.'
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
