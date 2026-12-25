import {
  buildValidatedPgnFromMoves,
  extractEmbeddedPgnMovesFromText,
  generateVisionText,
  getServerAI,
  parseJsonBody,
  VIDEO_TO_PGN_PROMPT,
} from './_videoPgnHelper.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const { frames, mimeType, durationSec } = parseJsonBody(req);
    if (!Array.isArray(frames) || frames.length === 0) {
      res.status(400).json({ error: 'Please upload a chess video with readable frames.' });
      return;
    }

    const cleanFrames = frames
      .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      .slice(0, 20)
      .map((f) => f.replace(/^data:image\/[a-z+]+;base64,/i, '').trim());

    if (cleanFrames.length === 0) {
      res.status(400).json({ error: 'No valid video frames were received for analysis.' });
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

    const normalizedMime =
      typeof mimeType === 'string' && mimeType.toLowerCase().includes('png')
        ? 'image/png'
        : 'image/jpeg';

    const parts: any[] = [
      {
        text: `${VIDEO_TO_PGN_PROMPT}\nTotal chronological frames provided: ${cleanFrames.length}${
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

    const rawText = (await generateVisionText(ai, parts, 0.1))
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
            'Prof.Chess AI could not visually reconstruct chess moves from this video. Please try a clearer recording of the chessboard.',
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
            : 'No legal chess moves could be recognized from the chessboard in this video.',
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

    res.status(200).json({
      pgn: built.pgn,
      moves: built.validSans,
      movesCount: built.validSans.length,
      orientation: parsed?.orientation === 'black' ? 'black' : 'white',
      confidence:
        parsed?.confidence === 'high' || parsed?.confidence === 'low' ? parsed.confidence : 'medium',
      notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
    });
  } catch (error) {
    console.error('Vercel /api/analyze-chess-video error:', error);
    const detail = error instanceof Error ? error.message : '';
    res.status(502).json({
      error: detail
        ? `Could not convert the chess video to PGN: ${detail.slice(0, 180)}`
        : 'Could not convert the chess video to PGN right now. Please try again.',
    });
  }
}
