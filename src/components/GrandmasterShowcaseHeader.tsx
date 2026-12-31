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
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#272e39]">
        <div className="flex items-center gap-1">
          <button
            id="tab-opening-theory"
            type="button"
            onClick={() => onSelectViewMode('repertoire')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              viewMode === 'repertoire'
                ? 'text-slate-100 border-[#2a9d8f]'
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
                ? 'text-slate-100 border-[#2a9d8f]'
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
            className="mb-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#191d24] border border-[#272e39] text-slate-200 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            Jump to Turning Point
          </button>
        )}
      </div>

      {/* Grandmaster Games List */}
      {viewMode === 'grandmaster' && games.length === 0 && (
        <div className="p-3 rounded-lg border border-[#272e39] bg-[#191d24] text-xs text-slate-400">
          No verified historical master games archived for this variation yet.
        </div>
      )}

      {viewMode === 'grandmaster' && games.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {games.map((g, idx) => {
            const isSelected = g.id === activeGame?.id;
            return (
              <button
                key={g.id}
                id={`btn-select-gm-game-${idx + 1}`}
                type="button"
                onClick={() => onSelectGame(g.id)}
                className={`min-w-[200px] max-w-[260px] p-2.5 rounded-lg border text-left transition-colors cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-[#212731] border-[#2a9d8f]'
                    : 'bg-[#191d24] border-[#272e39] hover:bg-[#212731]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="truncate">{g.event} ({g.year})</span>
                  <span className="font-mono font-semibold text-slate-200 ml-2">{g.result}</span>
                </div>
                <div className="text-xs font-medium text-slate-100 truncate">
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
