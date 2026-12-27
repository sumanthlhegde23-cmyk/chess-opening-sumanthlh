import React from 'react';
import { Trophy, BookOpen } from 'lucide-react';
import { GrandmasterGame } from '../types/chess';

interface GrandmasterShowcaseHeaderProps {
  viewMode: 'repertoire' | 'grandmaster';
  onSelectViewMode: (mode: 'repertoire' | 'grandmaster') => void;
  games: GrandmasterGame[];
  activeGameId: string | null;
  onSelectGame: (gameId: string) => void;
  onJumpToTurningPoint?: () => void;
}

export const GrandmasterShowcaseHeader: React.FC<GrandmasterShowcaseHeaderProps> = ({
  viewMode,
  onSelectViewMode,
  games,
  activeGameId,
  onSelectGame,
  onJumpToTurningPoint,
}) => {
  const activeGame = games.find((g) => g.id === activeGameId) || games[0];

  return (
    <div id="gm-showcase-header" className="space-y-2.5">
      {/* Slim Mode Switcher */}
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#383530]">
        <div className="flex items-center gap-1">
          <button
            id="tab-opening-theory"
            type="button"
            onClick={() => onSelectViewMode('repertoire')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              viewMode === 'repertoire'
                ? 'text-slate-100 border-[#3b9a9c]'
                : 'text-slate-400 border-transparent hover:text-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Opening Theory</span>
          </button>

          <button
            id="tab-grandmaster-showcase"
            type="button"
            onClick={() => {
              onSelectViewMode('grandmaster');
              if (!activeGameId && games.length > 0) {
                onSelectGame(games[0].id);
              }
            }}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              viewMode === 'grandmaster'
                ? 'text-slate-100 border-[#3b9a9c]'
                : 'text-slate-400 border-transparent hover:text-slate-100'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Master Games ({games.length})</span>
          </button>
        </div>

        {viewMode === 'grandmaster' && activeGame && onJumpToTurningPoint && (
          <button
            id="btn-jump-turning-point"
            type="button"
            onClick={onJumpToTurningPoint}
            className="mb-1 px-2.5 py-1 rounded text-xs font-medium bg-[#262421] border border-[#383530] text-[#eceae6] hover:bg-[#302e2c] transition-colors cursor-pointer"
          >
            Jump to Turning Point
          </button>
        )}
      </div>

      {/* Grandmaster Games List */}
      {viewMode === 'grandmaster' && games.length === 0 && (
        <div className="p-3 rounded border border-[#383530] bg-[#262421] text-xs text-[#a3a09a]">
          No verified historical master games archived for this variation yet.
        </div>
      )}

      {viewMode === 'grandmaster' && games.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {games.map((g, idx) => {
            const isSelected = g.id === activeGame?.id;
            return (
              <button
                key={g.id}
                id={`btn-select-gm-game-${idx + 1}`}
                type="button"
                onClick={() => onSelectGame(g.id)}
                className={`min-w-[210px] max-w-[270px] p-2.5 rounded border text-left transition-colors cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-[#262c34] border-[#3b9a9c]'
                    : 'bg-[#1e2228] border-[#2f3640] hover:bg-[#262c34]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-[#a3a09a] mb-1">
                  <span className="truncate">{g.event} ({g.year})</span>
                  <span className="font-mono font-semibold text-[#eceae6] ml-2">{g.result}</span>
                </div>
                <div className="text-xs font-medium text-white truncate">
                  {g.white} – {g.black}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
