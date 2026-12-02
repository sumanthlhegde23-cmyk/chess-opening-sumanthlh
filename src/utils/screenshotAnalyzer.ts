import { Chess, validateFen } from 'chess.js';

export interface ScreenshotAnalysisResponse {
  fen: string;
  orientation: 'white' | 'black';
  sideToMove: 'w' | 'b';
  sideToMoveDefaulted: boolean;
  castlingDefaulted: boolean;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
}

export const SUPPORTED_SCREENSHOT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

export function validateChessFen(fen: string): { valid: boolean; error?: string; normalizedFen?: string } {
  const trimmed = (fen || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'FEN string is empty.' };
  }

  const check = validateFen(trimmed);
  if (!check.ok) {
    return { valid: false, error: check.error || 'Invalid FEN notation.' };
  }

  try {
    const chess = new Chess(trimmed);
    return { valid: true, normalizedFen: chess.fen() };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Position is not a legal chess FEN.',
    };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Downscales very large phone screenshots to keep uploads fast and reliable on mobile devices,
 * while preserving crisp piece detail for vision recognition.
 */
async function prepareScreenshotPayload(file: File): Promise<{ base64: string; mimeType: string }> {
  const rawMime = file.type.toLowerCase();
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const inferredMime =
    rawMime === 'image/png' || ext === 'png'
      ? 'image/png'
      : rawMime === 'image/jpeg' || rawMime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : '';

  if (!inferredMime || !SUPPORTED_SCREENSHOT_MIME_TYPES.has(inferredMime)) {
    throw new Error('Unsupported image format. Please upload a PNG, JPG, or JPEG screenshot.');
  }

  const dataUrl = await readFileAsDataUrl(file);

  // Resize only if running in a browser with canvas support and image is very large (> 1400px)
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Invalid image file.'));
        image.src = dataUrl;
      });

      const maxDim = 1400;
      if (img.width > maxDim || img.height > maxDim) {
        const scale = Math.min(maxDim / img.width, maxDim / img.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const outMime = inferredMime === 'image/png' ? 'image/png' : 'image/jpeg';
          const resizedUrl = canvas.toDataURL(outMime, 0.92);
          const base64 = resizedUrl.split(',')[1] || '';
          if (base64) {
            return { base64, mimeType: outMime };
          }
        }
      }
    } catch {
      // Fall through to original data URL
    }
  }

  const base64 = dataUrl.split(',')[1] || '';
  if (!base64) {
    throw new Error('Could not encode the selected image.');
  }
  return { base64, mimeType: inferredMime };
}

export async function analyzeChessScreenshot(file: File): Promise<ScreenshotAnalysisResponse> {
  const { base64, mimeType } = await prepareScreenshotPayload(file);

  const response = await fetch('/api/analyze-screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: base64,
      mimeType,
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'Could not recognize a chess position from this screenshot. Please try a clearer image.'
    );
  }

  const fenCheck = validateChessFen(payload?.fen);
  if (!fenCheck.valid || !fenCheck.normalizedFen) {
    throw new Error(
      fenCheck.error ||
        'The recognized position was not a valid chess board. Please upload a clearer screenshot or adjust manually.'
    );
  }

  return {
    fen: fenCheck.normalizedFen,
    orientation: payload.orientation === 'black' ? 'black' : 'white',
    sideToMove: payload.sideToMove === 'b' ? 'b' : 'w',
    sideToMoveDefaulted: Boolean(payload.sideToMoveDefaulted),
    castlingDefaulted: Boolean(payload.castlingDefaulted),
    confidence:
      payload.confidence === 'high' || payload.confidence === 'low' ? payload.confidence : 'medium',
    notes: typeof payload.notes === 'string' ? payload.notes : undefined,
  };
}
