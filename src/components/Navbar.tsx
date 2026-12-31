import React from 'react';
import {
  Repeat,
  Volume2,
  VolumeX,
  Palette,
  HelpCircle,
  MessageSquare,
  Crown,
  Moon,
  Sun,
  Settings,
  Check,
  Search,
  GraduationCap,
  BookOpen,
  UserRound,
  Flame,
  Globe,
  Sliders,
  ChevronRight,
  ArrowLeft,
  Swords,
  Play,
  Home,
  Cpu,
  LineChart,
} from 'lucide-react';
import { boardThemes, BoardTheme } from '../utils/boardThemes';
import { PaidPlanTier } from '../utils/pricingLocks';
import { languages } from '../data/languages';
import { chessAudio, SOUND_SYSTEMS, SoundSystemDefinition } from '../utils/sound';
import { StreakFlameBadge, getStreakTierVisual } from './StreakFlameBadge';

export type LanguageCode = string;

interface NavbarProps {
  activeScreen?: 'home' | 'openings' | 'variations' | 'study' | 'analysis';
  onNavigateScreen?: (screen: 'home' | 'openings' | 'variations' | 'study' | 'analysis') => void;
  onOpenPractice?: () => void;
  onOpenOnline?: () => void;
  flipped: boolean;
  onToggleFlip: () => void;
  colorMode: 'dark' | 'light';
  onToggleColorMode: () => void;
  boardTheme: string;
  onChangeBoardTheme: (theme: string) => void;
  language: LanguageCode;
  onChangeLanguage: (language: LanguageCode) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  soundSystem?: string;
  onChangeSoundSystem?: (system: string) => void;
  onOpenHelp: () => void;
  onOpenPremium: () => void;
  onReplayAppTour: () => void;
  onReplayChessBasics: () => void;
  onOpenChatAi?: () => void;
  isPremium?: boolean;
  userTier?: PaidPlanTier;
  translationStatus?: string | null;
  username: string;
  avatarDataUrl: string | null;
  currentStreak?: number;
  onOpenProfile: () => void;
}

type MenuScreen = 'main' | 'language' | 'board_root' | 'board_theme' | 'sound_setting';

export const Navbar: React.FC<NavbarProps> = ({
  activeScreen = 'home',
  onNavigateScreen,
  onOpenPractice,
  onOpenOnline,
  flipped,
  onToggleFlip,
  colorMode,
  onToggleColorMode,
  boardTheme,
  onChangeBoardTheme,
  language,
  onChangeLanguage,
  soundEnabled,
  onToggleSound,
  soundSystem: propSoundSystem,
  onChangeSoundSystem,
  onOpenHelp,
  onOpenPremium,
  onReplayAppTour,
  onReplayChessBasics,
  onOpenChatAi,
  translationStatus,
  username,
  avatarDataUrl,
  currentStreak = 0,
  onOpenProfile,
}) => {
  const languageMenuRef = React.useRef<HTMLDetailsElement>(null);
  const [menuScreen, setMenuScreen] = React.useState<MenuScreen>('main');
  const [languageSearch, setLanguageSearch] = React.useState('');
  const [panelPlacement, setPanelPlacement] = React.useState<React.CSSProperties>({});
  const [activeSoundSystemId, setActiveSoundSystemId] = React.useState<string>(
    () => propSoundSystem || chessAudio.getCurrentSoundSystem()
  );

  React.useEffect(() => {
    if (propSoundSystem) {
      setActiveSoundSystemId(propSoundSystem);
    }
  }, [propSoundSystem]);

  const filteredLanguages = React.useMemo(() => {
    const query = languageSearch.trim().toLowerCase();
    if (!query) return languages;
    return languages.filter((option) =>
      `${option.name} ${option.nativeName} ${option.code}`.toLowerCase().includes(query)
    );
  }, [languageSearch]);

  const currentLanguageObj = React.useMemo(() => {
    return languages.find((l) => l.code === language) || languages[0];
  }, [language]);

  const currentBoardThemeObj = React.useMemo(() => {
    return boardThemes[boardTheme] || boardThemes.maple;
  }, [boardTheme]);

  const currentSoundSystemObj = React.useMemo(() => {
    return SOUND_SYSTEMS.find((s) => s.id === activeSoundSystemId) || SOUND_SYSTEMS[0];
  }, [activeSoundSystemId]);

  const updatePanelPlacement = React.useCallback(() => {
    if (!languageMenuRef.current?.open) return;
    const summary = languageMenuRef.current.querySelector('summary');
    if (!summary) return;

    const rect = summary.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const margin = 8;

    const availableWidth = Math.max(200, vw - margin * 2);
    const panelWidth = Math.min(320, availableWidth);

    let left = rect.right - panelWidth;
    if (left < margin) left = margin;
    if (left + panelWidth > vw - margin) {
      left = Math.max(margin, vw - margin - panelWidth);
    }

    let top = rect.bottom + 6;
    const spaceBelow = vh - top - margin;
    const spaceAbove = rect.top - margin - 6;
    let maxHeight = spaceBelow;

    if (spaceBelow < 280 && spaceAbove > spaceBelow) {
      const desiredHeight = Math.min(500, spaceAbove);
      top = Math.max(margin, rect.top - desiredHeight - 6);
      maxHeight = desiredHeight;
    } else {
      maxHeight = Math.min(520, spaceBelow);
    }

    setPanelPlacement({
      position: 'fixed',
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${Math.round(panelWidth)}px`,
      maxWidth: `calc(100vw - ${margin * 2}px)`,
      maxHeight: `${Math.round(Math.max(260, maxHeight))}px`,
      zIndex: 100,
    });
  }, []);

  React.useEffect(() => {
    const handleReposition = () => {
      if (languageMenuRef.current?.open) {
        updatePanelPlacement();
      }
    };
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [updatePanelPlacement]);

  React.useEffect(() => {
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        languageMenuRef.current?.open &&
        !languageMenuRef.current.contains(event.target as Node)
      ) {
        languageMenuRef.current.open = false;
        setMenuScreen('main');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, []);

  const closeMenu = () => {
    if (languageMenuRef.current) {
      languageMenuRef.current.open = false;
    }
    setMenuScreen('main');
  };

  const handleSelectSoundSystem = (sysId: string) => {
    setActiveSoundSystemId(sysId);
    chessAudio.setSoundSystem(sysId);
    if (onChangeSoundSystem) {
      onChangeSoundSystem(sysId);
    }
    chessAudio.playMove(sysId);
  };

  const navLinkClass = (isActive: boolean) =>
    `px-3 h-full inline-flex items-center text-[13px] font-medium tracking-wide uppercase transition-colors border-b-2 cursor-pointer ${
      isActive
        ? 'text-slate-100 border-[#2a9d8f]'
        : 'text-slate-400 border-transparent hover:text-slate-100 hover:bg-[#212731]'
    }`;

  return (
    <header
      id="app-navbar"
      className="bg-[#191d24] border-b border-[#272e39] sticky top-0 z-40"
    >
      <div className="max-w-[1360px] mx-auto px-3 sm:px-5 h-13 flex items-center justify-between gap-2">
        {/* Left: Brand + Primary Navigation */}
        <div className="flex items-center h-full gap-1 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigateScreen?.('home')}
            className="flex items-center gap-2 pr-2 text-left cursor-pointer group shrink-0"
            title="Prof.Chess Home"
          >
            <svg
              viewBox="0 0 32 32"
              className="w-6 h-6 text-teal-300 group-hover:text-teal-400 transition-colors"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M9 26h14v2H9v-2zm1.5-3h11l-.8-3.2c1.8-1.4 2.8-3.6 2.8-6.3 0-4.2-3.2-7.5-7.5-7.5-1.1 0-2.1.2-3 .6L11.2 5 9.8 6.4l1.1 1.4C9.1 9.2 8 11.2 8 13.5c0 2.5 1.1 4.8 2.9 6.3L10.5 23zm5.5-14.5c2.6 0 4.6 2 4.6 4.7 0 2.1-1.1 3.7-2.8 4.4H14c-1.5-.8-2.6-2.4-2.6-4.4 0-2.7 2-4.7 4.6-4.7z" />
            </svg>
            <span className="text-[17px] font-semibold tracking-tight text-slate-100">
              Prof<span className="text-slate-400 font-normal">.Chess</span>
            </span>
          </button>

          {/* Top Navigation Tabs (Desktop) */}
          <nav aria-label="Primary" className="hidden md:flex items-center h-full">
            <button
              type="button"
              onClick={() => onNavigateScreen?.('home')}
              className={navLinkClass(activeScreen === 'home')}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigateScreen?.('openings')}
              className={navLinkClass(activeScreen === 'openings' || activeScreen === 'variations' || activeScreen === 'study')}
            >
              Openings
            </button>
            <button
              type="button"
              onClick={() => onNavigateScreen?.('analysis')}
              className={navLinkClass(activeScreen === 'analysis')}
            >
              Analysis
            </button>
            {onOpenPractice && (
              <button
                type="button"
                onClick={onOpenPractice}
                className={navLinkClass(false)}
              >
                Practice
              </button>
            )}
            {onOpenOnline && (
              <button
                type="button"
                onClick={onOpenOnline}
                className={navLinkClass(false)}
              >
                Online
              </button>
            )}
          </nav>
        </div>

        {/* Right: Clean Utility Controls */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {/* AI Coach Button */}
          {onOpenChatAi && (
            <button
              id="navbar-chat-with-ai-btn"
              type="button"
              onClick={onOpenChatAi}
              title="Ask AI Chess Coach"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-teal-400" />
              <span className="hidden lg:inline">Coach</span>
            </button>
          )}

          {/* Flip Board */}
          <button
            id="navbar-flip-board-btn"
            type="button"
            onClick={onToggleFlip}
            title={flipped ? 'Flip to White Perspective' : 'Flip to Black Perspective'}
            className="hidden sm:inline-flex p-2 rounded text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            <Repeat className="w-4 h-4" />
          </button>

          {/* Sound Toggle */}
          <button
            id="navbar-sound-toggle-btn"
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Sound & Voice: ON' : 'Sound & Voice: OFF'}
            className={`hidden sm:inline-flex p-2 rounded transition-colors cursor-pointer ${
              soundEnabled
                ? 'text-slate-200 hover:bg-[#212731]'
                : 'text-slate-500 hover:text-slate-400 hover:bg-[#212731]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Dark / Light Mode Toggle */}
          <button
            id="navbar-color-mode-toggle"
            type="button"
            onClick={onToggleColorMode}
            title={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} theme`}
            aria-label={`Switch to ${colorMode === 'dark' ? 'light' : 'dark'} theme`}
            className="p-2 rounded text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            {colorMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Help */}
          <button
            id="navbar-help-btn"
            type="button"
            onClick={onOpenHelp}
            title="Study Guide"
            className="hidden sm:inline-flex p-2 rounded text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Subtle Upgrade / Pro Icon */}
          <button
            id="navbar-go-premium-btn"
            type="button"
            onClick={onOpenPremium}
            title="Upgrade Plan"
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium text-teal-400 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            <Crown className="w-4 h-4" />
            <span className="hidden xl:inline">Pro</span>
          </button>

          {/* Settings Menu */}
          <details
            ref={languageMenuRef}
            id="navbar-language-menu"
            className="relative"
            onToggle={(event) => {
              if (event.currentTarget.open) {
                setMenuScreen('main');
                updatePanelPlacement();
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && languageMenuRef.current?.open) {
                closeMenu();
                languageMenuRef.current.querySelector('summary')?.focus();
                event.preventDefault();
              }
            }}
          >
            <summary
              aria-label="Open settings and options menu"
              aria-controls="navbar-language-menu-panel"
              title="Settings"
              className="flex list-none cursor-pointer items-center justify-center rounded p-2 text-slate-400 transition-colors hover:text-slate-100 hover:bg-[#212731] [&::-webkit-details-marker]:hidden"
            >
              <Settings className="h-4 w-4" />
            </summary>
            <div
              id="navbar-language-menu-panel"
              style={panelPlacement}
              className="rounded-lg border border-[#272e39] bg-[#191d24] text-slate-100 p-2 shadow-2xl overflow-hidden flex flex-col select-none"
            >
              {/* SCREEN 1: MAIN MENU */}
              {menuScreen === 'main' && (
                <div className="flex flex-col gap-1">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-[#272e39] pb-1.5 mb-0.5">
                    Preferences
                  </div>

                  {/* Quick toggles on mobile */}
                  <div className="grid grid-cols-2 gap-1.5 sm:hidden pb-1.5 mb-0.5 border-b border-[#272e39]">
                    <button
                      type="button"
                      onClick={onToggleFlip}
                      className="flex items-center justify-center gap-1.5 rounded-md border border-[#272e39] bg-[#12151a] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#212731] cursor-pointer"
                    >
                      <Repeat className="h-3.5 w-3.5 text-teal-400" />
                      <span>Flip Board</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className="flex items-center justify-center gap-1.5 rounded-md border border-[#272e39] bg-[#12151a] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#212731] cursor-pointer"
                    >
                      {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-teal-400" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
                      <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
                    </button>
                  </div>

                  <button
                    id="menu-btn-language-setting"
                    type="button"
                    onClick={() => setMenuScreen('language')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Globe className="h-4 w-4 text-slate-400" />
                      <div>
                        <div className="text-xs font-medium text-slate-100">Language</div>
                        <div className="text-[11px] text-slate-400">
                          {currentLanguageObj.nativeName}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>

                  <button
                    id="menu-btn-board-setting"
                    type="button"
                    onClick={() => setMenuScreen('board_root')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Sliders className="h-4 w-4 text-slate-400" />
                      <div>
                        <div className="text-xs font-medium text-slate-100">Board & Sound</div>
                        <div className="text-[11px] text-slate-400">
                          {currentBoardThemeObj.name} · {currentSoundSystemObj.name}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>

                  <div className="my-1 border-t border-[#272e39]" />

                  <button
                    type="button"
                    onClick={() => {
                      onOpenHelp();
                      closeMenu();
                    }}
                    className="flex sm:hidden w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <HelpCircle className="h-4 w-4 text-slate-400" />
                      <span className="text-xs font-medium text-slate-100">Study Guide</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>

                  <button
                    id="menu-btn-app-tour"
                    type="button"
                    onClick={() => {
                      onReplayAppTour();
                      closeMenu();
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <GraduationCap className="h-4 w-4 text-slate-400" />
                      <span className="text-xs font-medium text-slate-100">App Tour</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>

                  <button
                    id="menu-btn-chess-basics"
                    type="button"
                    onClick={() => {
                      onReplayChessBasics();
                      closeMenu();
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-slate-400" />
                      <span className="text-xs font-medium text-slate-100">Chess Basics</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>
                </div>
              )}

              {/* SCREEN 2: LANGUAGE SETTING */}
              {menuScreen === 'language' && (
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="shrink-0 pb-2 border-b border-[#272e39]">
                    <div className="flex items-center justify-between mb-2">
                      <button
                        type="button"
                        onClick={() => setMenuScreen('main')}
                        className="flex items-center gap-1 text-xs font-medium text-teal-400 hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Back</span>
                      </button>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Language ({languages.length})
                      </span>
                    </div>

                    <label className="relative block">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                      <input
                        type="search"
                        value={languageSearch}
                        onChange={(event) => setLanguageSearch(event.target.value)}
                        placeholder="Search languages..."
                        aria-label="Search languages"
                        className="w-full rounded-md border border-[#272e39] bg-[#12151a] py-1.5 pl-8 pr-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#2a9d8f]"
                      />
                    </label>
                    {translationStatus && (
                      <p role="status" aria-live="polite" className="mt-1.5 rounded border border-[#272e39] bg-[#12151a] p-1.5 text-[10px] text-slate-300">
                        {translationStatus}
                      </p>
                    )}
                  </div>

                  <div className="overflow-y-auto overscroll-contain flex-1 pt-1.5 pr-0.5 space-y-0.5" style={{ maxHeight: '320px' }}>
                    {filteredLanguages.map((option) => (
                      <button
                        key={option.code}
                        type="button"
                        onClick={() => {
                          onChangeLanguage(option.code);
                          setLanguageSearch('');
                          closeMenu();
                        }}
                        aria-current={language === option.code ? 'true' : undefined}
                        aria-pressed={language === option.code}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                          language === option.code
                            ? 'bg-[#2a9d8f]/20 text-white font-semibold'
                            : 'text-slate-200 hover:bg-[#212731]'
                        }`}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span data-no-translate="true" className="truncate font-medium">{option.nativeName}</span>
                          {option.nativeName !== option.name && (
                            <span data-no-translate="true" className="truncate text-[10px] text-slate-400">{option.name}</span>
                          )}
                        </span>
                        {language === option.code && <Check className="h-3.5 w-3.5 text-teal-400 shrink-0" />}
                      </button>
                    ))}
                    {filteredLanguages.length === 0 && (
                      <p className="px-2 py-4 text-center text-xs text-slate-500">No languages found</p>
                    )}
                  </div>
                </div>
              )}

              {/* SCREEN 3: BOARD SETTING ROOT */}
              {menuScreen === 'board_root' && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between border-b border-[#272e39] pb-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuScreen('main')}
                      className="flex items-center gap-1 text-xs font-medium text-teal-400 hover:underline cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back</span>
                    </button>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Board & Sound
                    </span>
                  </div>

                  <button
                    id="menu-btn-sub-board-setting"
                    type="button"
                    onClick={() => setMenuScreen('board_theme')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2.5 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Palette className="h-4 w-4 text-slate-400" />
                      <div>
                        <div className="text-xs font-medium text-slate-100">Board Theme</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span>{currentBoardThemeObj.name}</span>
                          <span className="inline-flex rounded-xs overflow-hidden border border-[#323a46]">
                            <span className={`w-2.5 h-2.5 ${currentBoardThemeObj.lightSquare}`} />
                            <span className={`w-2.5 h-2.5 ${currentBoardThemeObj.darkSquare}`} />
                          </span>
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>

                  <button
                    id="menu-btn-sub-sound-setting"
                    type="button"
                    onClick={() => setMenuScreen('sound_setting')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2.5 text-left transition-colors hover:bg-[#212731] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Volume2 className="h-4 w-4 text-slate-400" />
                      <div>
                        <div className="text-xs font-medium text-slate-100">Sound Theme</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {currentSoundSystemObj.name}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  </button>
                </div>
              )}

              {/* SCREEN 4: BOARD THEME PICKER */}
              {menuScreen === 'board_theme' && (
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="shrink-0 pb-2 border-b border-[#272e39] flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setMenuScreen('board_root')}
                      className="flex items-center gap-1 text-xs font-medium text-teal-400 hover:underline cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back</span>
                    </button>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Board Theme
                    </span>
                  </div>

                  <div className="overflow-y-auto overscroll-contain flex-1 pt-1.5 pr-0.5 space-y-1" style={{ maxHeight: '320px' }}>
                    {Object.values(boardThemes).map((theme: BoardTheme) => {
                      const isSelected = boardTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => {
                            onChangeBoardTheme(theme.id);
                            chessAudio.playMove();
                          }}
                          className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                            isSelected ? 'bg-[#2a9d8f]/20 text-white font-semibold' : 'text-slate-200 hover:bg-[#212731]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-xs border border-[#323a46] overflow-hidden flex flex-wrap shrink-0">
                              <div className={`w-3 h-3 ${theme.lightSquare}`} />
                              <div className={`w-3 h-3 ${theme.darkSquare}`} />
                              <div className={`w-3 h-3 ${theme.darkSquare}`} />
                              <div className={`w-3 h-3 ${theme.lightSquare}`} />
                            </div>
                            <span>{theme.name}</span>
                          </div>
                          {isSelected && <Check className="h-4 w-4 text-teal-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SCREEN 5: SOUND SYSTEMS */}
              {menuScreen === 'sound_setting' && (
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="shrink-0 pb-2 border-b border-[#272e39]">
                    <div className="flex items-center justify-between mb-1.5">
                      <button
                        type="button"
                        onClick={() => setMenuScreen('board_root')}
                        className="flex items-center gap-1 text-xs font-medium text-teal-400 hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Back</span>
                      </button>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Sound Theme
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-md px-2.5 py-1.5 bg-[#12151a] border border-[#272e39]">
                      <span className="text-xs font-medium text-slate-200">Audio Output</span>
                      <button
                        type="button"
                        onClick={onToggleSound}
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded cursor-pointer ${
                          soundEnabled ? 'bg-[#248277] text-white' : 'bg-[#212731] text-slate-400'
                        }`}
                      >
                        {soundEnabled ? 'On' : 'Muted'}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-y-auto overscroll-contain flex-1 pt-1.5 pr-0.5 space-y-1.5" style={{ maxHeight: '320px' }}>
                    {SOUND_SYSTEMS.map((sys: SoundSystemDefinition) => {
                      const isSelected = activeSoundSystemId === sys.id;
                      return (
                        <div
                          key={sys.id}
                          onClick={() => handleSelectSoundSystem(sys.id)}
                          className={`rounded-md border p-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#2a9d8f] bg-[#2a9d8f]/15'
                              : 'border-[#272e39] hover:bg-[#212731]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-semibold text-slate-100">{sys.name}</span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-teal-400" />}
                          </div>
                          <p className="text-[10px] text-slate-400 mb-1.5 leading-snug">{sys.description}</p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                chessAudio.playMove(sys.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#12151a] border border-[#272e39] hover:bg-[#212731] text-[10px] text-slate-200 cursor-pointer"
                            >
                              <Play className="h-2.5 w-2.5" /> Move
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                chessAudio.playCapture(sys.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#12151a] border border-[#272e39] hover:bg-[#212731] text-[10px] text-slate-200 cursor-pointer"
                            >
                              <Swords className="h-2.5 w-2.5" /> Capture
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </details>

          <div className="h-5 w-px bg-[#272e39] mx-1 hidden sm:block" />

          {/* Streak Counter */}
          <button
            id="navbar-streak-counter"
            data-testid="streak-counter"
            type="button"
            onClick={onOpenProfile}
            title={`${currentStreak} day streak (${getStreakTierVisual(currentStreak).label})`}
            aria-label={`Current streak: ${currentStreak} days`}
            className={`flex items-center gap-1 rounded px-2 py-1.5 text-xs font-semibold tabular-nums hover:bg-[#212731] transition-colors cursor-pointer ${getStreakTierVisual(currentStreak).textColorClass}`}
          >
            <StreakFlameBadge streak={currentStreak} size="sm" />
            <span id="streak-counter-value-nav" data-testid="streak-counter-value">{currentStreak}</span>
          </button>

          {/* Player Profile */}
          <button
            id="navbar-player-profile-btn"
            type="button"
            onClick={onOpenProfile}
            title="Open your player profile"
            aria-label={`Open profile for ${username || 'Chess Player'}`}
            className="flex min-w-0 items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-[#212731] cursor-pointer"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded bg-[#212731] border border-[#323a46]">
              {avatarDataUrl ? (
                <img src={avatarDataUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <UserRound className="h-4 w-4 text-slate-400" />
              )}
            </span>
            <span className="hidden sm:inline max-w-28 truncate text-xs font-medium text-slate-200">
              {username || 'Sign in'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (thumb-friendly) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#272e39] bg-[#161a21]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => onNavigateScreen?.('home')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              activeScreen === 'home' ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activeScreen === 'home' && <span className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-[#2a9d8f]" />}
            <Home className="w-4 h-4" />
            <span>Home</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateScreen?.('openings')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              activeScreen === 'openings' || activeScreen === 'variations' || activeScreen === 'study'
                ? 'text-teal-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {(activeScreen === 'openings' || activeScreen === 'variations' || activeScreen === 'study') && (
              <span className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-[#2a9d8f]" />
            )}
            <BookOpen className="w-4 h-4" />
            <span>Openings</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateScreen?.('analysis')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              activeScreen === 'analysis' ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activeScreen === 'analysis' && <span className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-[#2a9d8f]" />}
            <LineChart className="w-4 h-4" />
            <span>Analysis</span>
          </button>
          {onOpenPractice ? (
            <button
              type="button"
              onClick={onOpenPractice}
              className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <Cpu className="w-4 h-4" />
              <span>Practice</span>
            </button>
          ) : (
            <span />
          )}
          {onOpenOnline ? (
            <button
              type="button"
              onClick={onOpenOnline}
              className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>Online</span>
            </button>
          ) : (
            <span />
          )}
        </div>
      </nav>
    </header>
  );
};
