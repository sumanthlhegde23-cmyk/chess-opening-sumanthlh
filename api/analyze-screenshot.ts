import { Chess, validateFen } from 'chess.js';
import { generateVisionText, getServerAI, parseJsonBody } from './_videoPgnHelper.js';

const SCREENSHOT_PROMPT = `You are a precision chess board vision recognizer.
Analyze the chessboard image and return ONLY valid JSON (no markdown fences):
{
  "piecePlacement": "<8-rank FEN piece placement from rank 8 to rank 1>",
  "sideToMove": "w" | "b",
  "castling": "KQkq" | "-",
  "boardOrientation": "white" | "black",
  "confidence": "high" | "medium" | "low",
  "notes": "optional brief note"
}`;

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const { imageBase64, mimeType } = parseJsonBody(req);
    if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
      res.status(400).json({ error: 'Please select a chessboard screenshot image to analyze.' });
      return;
    }

    const ai = getServerAI();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in Vercel Environment Variables yet. Add GEMINI_API_KEY in Vercel Project Settings → Environment Variables and redeploy.',
      });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
    const normMime =
      typeof mimeType === 'string' && mimeType.toLowerCase().includes('png')
        ? 'image/png'
        : 'image/jpeg';

    const rawText = (
      await generateVisionText(
        ai,
        [{ text: SCREENSHOT_PROMPT }, { inlineData: { mimeType: normMime, data: cleanBase64 } }],
        0.1
      )
    )
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const m = rawText.match(/\{[\s\S]*\}/);
      if (!m) {
        res.status(422).json({ error: 'Could not extract a chessboard from this screenshot.' });
        return;
      }
      parsed = JSON.parse(m[0]);
    }

    const placement = typeof parsed?.piecePlacement === 'string' ? parsed.piecePlacement.trim() : '';
    const side = parsed?.sideToMove === 'b' ? 'b' : 'w';
    const castling = typeof parsed?.castling === 'string' && /^[KQkq-]+$/.test(parsed.castling) ? parsed.castling : '-';
    const fen = `${placement} ${side} ${castling} - 0 1`;

    if (!validateFen(fen).ok) {
      res.status(422).json({ error: 'Recognized position was not a legal chess FEN.' });
      return;
    }

    const chess = new Chess(fen);
    res.status(200).json({
      fen: chess.fen(),
      orientation: parsed?.boardOrientation === 'black' ? 'black' : 'white',
      sideToMove: side,
      sideToMoveDefaulted: parsed?.sideToMove !== 'w' && parsed?.sideToMove !== 'b',
      castlingDefaulted: castling === '-',
      confidence:
        parsed?.confidence === 'high' || parsed?.confidence === 'low' ? parsed.confidence : 'medium',
      notes: typeof parsed?.notes === 'string' ? parsed.notes : undefined,
    });
  } catch (error) {
    console.error('Vercel /api/analyze-screenshot error:', error);
    res.status(502).json({ error: 'Could not process the chessboard screenshot right now.' });
  }
}
