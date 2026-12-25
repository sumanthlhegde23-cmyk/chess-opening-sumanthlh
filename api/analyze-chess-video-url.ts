import {
  buildValidatedPgnFromMoves,
  extractEmbeddedPgnMovesFromText,
  extractLichessGameId,
  extractYouTubeFullDescription,
  extractYouTubeVideoId,
  generateVisionText,
  getServerAI,
  isSafeExternalHttpUrl,
  parseJsonBody,
  VIDEO_TO_PGN_PROMPT,
} from './_videoPgnHelper.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = parseJsonBody(req);
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    const check = isSafeExternalHttpUrl(rawUrl);
    if (check.ok === false) {
      res.status(400).json({ error: check.error });
      return;
    }

    const targetUrl = check.url;
    const ytVideoId = extractYouTubeVideoId(targetUrl);
    const yt = ytVideoId !== null;
    const canonicalUrl = yt ? `https://www.youtube.com/watch?v=${ytVideoId}` : targetUrl.toString();
    let sourceTitle = '';
    let pageDescription = '';
    let directVideoUrl: string | null = null;
    let previewImageUrl: string | null = null;

    // Fast path for Lichess game URLs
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
              res.status(200).json({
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
          if (arr.byteLength > 0 && arr.byteLength <= 16 * 1024 * 1024) {
            directVideoBuffer = { data: Buffer.from(arr).toString('base64'), mimeType: ct };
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
          if (arr.byteLength > 0 && arr.byteLength <= 16 * 1024 * 1024) {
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

          const embeddedMoves = extractEmbeddedPgnMovesFromText(`${sourceTitle}\n${pageDescription}`);
          if (embeddedMoves.length >= 4) {
            const built = buildValidatedPgnFromMoves(
              embeddedMoves,
              null,
              sourceTitle || 'Video Link Analysis'
            );
            if (built.ok) {
              res.status(200).json({
                pgn: built.pgn,
                moves: built.validSans,
                movesCount: built.validSans.length,
                orientation: 'white',
                confidence: 'high',
                sourceUrl: canonicalUrl,
                sourceTitle: sourceTitle || targetUrl.hostname,
                notes: 'Extracted verified game moves from the linked video.',
              });
              return;
            }
          }
        }
      }
    } catch {}

    if (!directVideoBuffer && directVideoUrl) {
      const vidCheck = isSafeExternalHttpUrl(directVideoUrl);
      if (vidCheck.ok) {
        try {
          const vidRes = await fetch(vidCheck.url.toString(), { signal: AbortSignal.timeout(12000) });
          const ct = (vidRes.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
          if (vidRes.ok && ct.startsWith('video/')) {
            const arr = await vidRes.arrayBuffer();
            if (arr.byteLength > 0 && arr.byteLength <= 16 * 1024 * 1024) {
              directVideoBuffer = { data: Buffer.from(arr).toString('base64'), mimeType: ct };
            }
          }
        } catch {}
      }
    }

    const ai = getServerAI();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in Vercel Environment Variables yet. Add GEMINI_API_KEY in Vercel Project Settings → Environment Variables and redeploy.',
      });
      return;
    }

    const parts: any[] = [
      {
        text: `${VIDEO_TO_PGN_PROMPT}
Source URL: ${canonicalUrl}
${sourceTitle ? `Video Title: ${sourceTitle}` : ''}
${pageDescription ? `Video Description: ${pageDescription.slice(0, 3000)}` : ''}
Watch/inspect the chess game from this video link and return the exact chronological legal SAN & UCI moves in JSON.`,
      },
    ];

    if (yt) {
      parts.push({ fileData: { fileUri: canonicalUrl } });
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
                inlineData: { mimeType: ct, data: Buffer.from(arr).toString('base64') },
              });
            }
          }
        } catch {}
      }
    }

    let rawText = '';
    if (yt) {
      try {
        rawText = await generateVisionText(ai, parts, 0.1);
      } catch {
        rawText = await generateVisionText(
          ai,
          [parts[0], { fileData: { fileUri: canonicalUrl, mimeType: 'video/mp4' } }],
          0.1
        );
      }
    } else {
      rawText = await generateVisionText(ai, parts, 0.1);
    }

    rawText = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');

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
            : 'Prof.Chess AI could not recognize chess moves from this video link.',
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

    res.status(200).json({
      pgn: built.pgn,
      moves: built.validSans,
      movesCount: built.validSans.length,
      orientation: parsed?.orientation === 'black' ? 'black' : 'white',
      confidence:
        parsed?.confidence === 'high' || parsed?.confidence === 'low' ? parsed.confidence : 'medium',
      sourceUrl: canonicalUrl,
      sourceTitle: sourceTitle || targetUrl.hostname,
      notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
    });
  } catch (error) {
    console.error('Vercel /api/analyze-chess-video-url error:', error);
    const detail = error instanceof Error ? error.message : '';
    res.status(502).json({
      error: detail
        ? `Could not process this video link: ${detail.slice(0, 180)}`
        : 'Could not process this video link right now. Please try again.',
    });
  }
}
