import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Chess } from 'chess.js';
import { openings, getOpeningById } from './data/openings';
import { BadMoveRefutation, Variation } from './types/chess';
import { Chessboard } from './components/Chessboard';
import { MoveExplanationPanel } from './components/MoveExplanationPanel';
import { AllOpeningsScreen, OpeningVariationsScreen } from './components/OpeningNavigationScreens';
import { AnalysisBoardScreen } from './components/AnalysisBoardScreen';
import { DeviationRefutationCard } from './components/DeviationRefutationCard';
import { analyzeDeviation, DeviationAnalysis } from './utils/deviationAnalyzer';
import { Navbar, type LanguageCode } from './components/Navbar';
import { OnboardingExperience } from './components/OnboardingExperience';
import { isRightToLeftLanguage, isSupportedLanguage } from './data/languages';
import { startLiveTranslation } from './utils/liveTranslation';
import { LanguageSetup } from './components/LanguageSetup';
import { HelpModal } from './components/HelpModal';
import { PremiumModal } from './components/PremiumModal';
import { LockedVariationModal } from './components/LockedVariationModal';
import { PracticeModeModal } from './components/PracticeModeModal';
import { ChatWithAiWindow } from './components/ChatWithAiWindow';
import { chessAudio } from './utils/sound';
import { aiVoiceCoach } from './utils/aiVoiceCoach';
import { getGamesForVariation } from './data/grandmasterGames';
import { getGrandmasterGameExplanations } from './utils/gameExplainer';
import { GrandmasterShowcaseHeader } from './components/GrandmasterShowcaseHeader';
import { OpeningCinematic } from './components/OpeningCinematic';
import { UserProfileModal } from './components/UserProfileModal';
import { StreakRewardModal, DailyReward } from './components/StreakRewardModal';
import { VariationUnlockModal } from './components/VariationUnlockModal';
import { OnlineChessGameModal } from './components/OnlineChessGameModal';
import { CelebrationOverlay } from './components/CelebrationOverlay';
import { getCompletedVariationIds, markVariationCompleted } from './utils/celebrationHelpers';
import { loadUserProfile, saveUserProfile, UserProfile } from './utils/userProfile';
import { calculateStreakUpdate, StreakData, saveStreakData } from './utils/streakManager';
import {
  PaidPlanTier,
  UserRole,
  getStoredPaidPlan,
  saveStoredPaidPlan,
  getStoredUserRole,
  saveStoredUserRole,
  isVariationLocked,
  isOpeningLocked,
} from './utils/pricingLocks';
import {
  BookOpen,
  Sparkles,
  Info,
  Shield,
  Swords,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  RotateCcw,
  AlertTriangle,
  X,
  Cpu,
  Lock,
  Crown,
  Repeat
} from 'lucide-react';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface ActiveRefutationState {
  refutation: BadMoveRefutation;
  fenBefore: string;
  stepIndex: number;
  fens: string[];
  movesPlayed: { from: string; to: string; san: string }[];
}

interface UserDeviationState {
  analysis: DeviationAnalysis;
  fenBefore: string;
  userMove: { from: string; to: string; san: string };
  stepIndex: number; // 0 = position after user's move, 1 = after 1st engine reply, etc.
  fens: string[];
  moves: { from: string; to: string; san: string; turn: 'White' | 'Black' }[];
  isAutoPlaying: boolean;
}

export default function App() {
  const [isLanguageSetupComplete, setIsLanguageSetupComplete] = useState(() =>
    Boolean(localStorage.getItem('chess-openings-language-setup') || localStorage.getItem('chess-openings-language'))
  );
  const [showOpeningCinematic, setShowOpeningCinematic] = useState(false);
  const [homeSideFilter, setHomeSideFilter] = useState<'all' | 'white' | 'black'>('all');
  const [onboardingMode, setOnboardingMode] = useState<'tour' | 'basics' | null>(null);
  const [selectedOpeningId, setSelectedOpeningId] = useState<string>('ruy-lopez');
  const [selectedVariationId, setSelectedVariationId] = useState<string>('ruy-lopez-berlin');
  const [navigationScreen, setNavigationScreen] = useState<'home' | 'openings' | 'variations' | 'study' | 'analysis'>('home');
  const [currentMoveIndex, setCurrentMoveIndex] = useState<number>(-1); // -1 = start position
  const [viewMode, setViewMode] = useState<'repertoire' | 'grandmaster'>('repertoire');
  const [activeGmGameId, setActiveGmGameId] = useState<string | null>(null);
  const [gmMoveIndex, setGmMoveIndex] = useState<number>(-1);
  const [activeRefutation, setActiveRefutation] = useState<ActiveRefutationState | null>(null);
  const [userDeviation, setUserDeviation] = useState<UserDeviationState | null>(null);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [boardTheme, setBoardTheme] = useState<string>(() => {
    return localStorage.getItem('chess-openings-board-theme') || 'maple';
  });
  const [soundSystem, setSoundSystem] = useState<string>(() => chessAudio.getCurrentSoundSystem());
  const [colorMode, setColorMode] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('chess-openings-color-mode') === 'light' ? 'light' : 'dark'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => aiVoiceCoach.isEnabled());
  const [language, setLanguage] = useState<LanguageCode>(() => {
    const storedLanguage = localStorage.getItem('chess-openings-language');
    return isSupportedLanguage(storedLanguage) ? storedLanguage : 'en';
  });
  const [translationAttempt, setTranslationAttempt] = useState(0);
  const [translationStatus, setTranslationStatus] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeed] = useState<number>(2200); // 2.2s interval
  const [trainingMode, setTrainingMode] = useState<boolean>(false);
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [isPremiumOpen, setIsPremiumOpen] = useState<boolean>(false);
  const [isPracticeOpen, setIsPracticeOpen] = useState<boolean>(false);
  const [practiceSessionKey, setPracticeSessionKey] = useState<number>(0);
  const [isChatAiOpen, setIsChatAiOpen] = useState<boolean>(false);
  const [chatAiInitialFen, setChatAiInitialFen] = useState<string | undefined>(undefined);
  const [paidPlanTier, setPaidPlanTier] = useState<PaidPlanTier>(() => getStoredPaidPlan());
  const [userRole, setUserRole] = useState<UserRole>(() => getStoredUserRole());
  const [isLockedVariationModalOpen, setIsLockedVariationModalOpen] = useState<boolean>(false);
  const [lockedVariationTarget, setLockedVariationTarget] = useState<Variation | null>(null);
  const [premiumInitialPlan, setPremiumInitialPlan] = useState<'999' | '699'>('999');
  const [userProfile, setUserProfile] = useState<UserProfile>(() => loadUserProfile());
  const [isUserProfileOpen, setIsUserProfileOpen] = useState(!userProfile.username);
  const [dailyReward, setDailyReward] = useState<DailyReward | null>(null);
  const [isVariationUnlocksOpen, setIsVariationUnlocksOpen] = useState(false);
  const [isOnlineChessGameOpen, setIsOnlineChessGameOpen] = useState(false);
  const [completedVariationIds, setCompletedVariationIds] = useState<string[]>(() =>
    getCompletedVariationIds()
  );
  const [variationCelebration, setVariationCelebration] = useState<{
    openingName: string;
    variationName: string;
    movesLearned: number;
    finalFen: string;
    lastMove: { from: string; to: string } | null;
  } | null>(null);
  const onboardingReturnScreenRef = useRef<'home' | 'openings' | 'variations' | 'study' | 'analysis'>('home');
  const practiceExitedProgrammaticallyRef = useRef(false);
  const isPracticeOpenRef = useRef(false);
  const sessionTickRef = useRef<number | null>(null);

  // Keys that may hold any practice-session state across reloads — always cleared on mount and exit
  const PRACTICE_STORAGE_KEYS = [
    'chess-openings-practice-state',
    'chess-openings-practice-active',
    'practice-mode-state',
    'practice-mode-subview',
    'practice-active-session',
  ];

  const clearPracticeStateStorage = () => {
    PRACTICE_STORAGE_KEYS.forEach((key) => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
  };

  useEffect(() => {
    // On every cold mount/reload, wipe any stale practice state and ensure we land on home
    clearPracticeStateStorage();
    setIsPracticeOpen(false);
    isPracticeOpenRef.current = false;

    // Strip any leftover #practice hash and lock the initial history entry to home
    const cleanUrl = window.location.href.replace(/#practice\b/g, '');
    window.history.replaceState({ chessAppScreen: 'home', navigationScreen: 'home' }, '', cleanUrl);

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as {
        chessAppPractice?: boolean;
        chessAppScreen?: string;
        navigationScreen?: 'home' | 'openings' | 'variations' | 'study' | 'analysis';
      } | null;

      // If the user is currently inside Practice Mode and presses back, always close
      // practice and land on home — never restore a mid-practice history entry.
      if (isPracticeOpenRef.current) {
        isPracticeOpenRef.current = false;
        setIsPracticeOpen(false);
        setPracticeSessionKey((prev) => prev + 1);
        clearPracticeStateStorage();
        // Strip #practice from whatever URL the history entry has
        const url = (event.state as { url?: string } | null)?.url ?? window.location.href;
        const cleanedUrl = url.replace(/#practice\b/g, '');
        window.history.replaceState({ chessAppScreen: 'home', navigationScreen: 'home' }, '', cleanedUrl);
        setNavigationScreen('home');
        setShowOpeningCinematic(false);
        return;
      }

      // Skip the synthetic popstate fired right after programmatic history.back() in closePractice
      if (practiceExitedProgrammaticallyRef.current) {
        practiceExitedProgrammaticallyRef.current = false;
        return;
      }

      // For non-practice history entries restore their screen normally
      if (state?.chessAppScreen === 'main-menu' || state?.chessAppScreen === 'home') {
        const screen = state.navigationScreen;
        setNavigationScreen(
          screen === 'openings' || screen === 'variations' || screen === 'study' || screen === 'analysis' ? screen : 'home'
        );
        setShowOpeningCinematic(false);
        return;
      }

      setShowOpeningCinematic(false);
      setNavigationScreen('home');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('chess-openings-board-theme', boardTheme);
    } catch {}
  }, [boardTheme]);

  useEffect(() => {
    localStorage.setItem('chess-openings-color-mode', colorMode);
    document.documentElement.setAttribute('data-color-mode', colorMode);
  }, [colorMode]);

  useEffect(() => {
    try {
      saveUserProfile(userProfile);
    } catch (error) {
      console.error('Could not save the player profile to this browser.', error);
    }
  }, [userProfile]);

  // Ref to pass reward details out of React's async setUserProfile updater
  const pendingRewardRef = useRef<DailyReward | null>(null);

  /**
   * recordQualifyingActivity — call ONLY when the user completes a genuine activity:
   *   • Opening/studying a variation (entering study view)
   *   • Completing an engine game
   *   • Completing an online game
   *   • Sending a message to the AI chat
   *
   * Never call on passive browsing (e.g. simply clicking through screens).
   * Opening the app alone must NOT award a streak.
   */
  const recordQualifyingActivity = useCallback(() => {
    setUserProfile((prevProfile) => {
      const currentStreakData: StreakData = {
        currentStreak: prevProfile.currentStreak,
        longestStreak: prevProfile.longestStreak,
        lastActiveDate: prevProfile.lastActiveDate,
      };

      const result = calculateStreakUpdate(currentStreakData);

      // Already recorded today — keep current streak count the same, no duplicate reward
      if (!result.isNewActivityToday) {
        return prevProfile;
      }

      const pointsEarned = 4;
      const nextProfile: UserProfile = {
        ...prevProfile,
        currentStreak: result.nextStreak.currentStreak,
        longestStreak: result.nextStreak.longestStreak,
        lastActiveDate: result.nextStreak.lastActiveDate,
        totalPoints: prevProfile.totalPoints + pointsEarned,
      };

      // Persist streak and profile immediately into localStorage
      saveStreakData(result.nextStreak);
      try {
        saveUserProfile(nextProfile);
      } catch (err) {
        console.error('Could not save user profile on activity:', err);
      }

      // Stash reward so the effect below can fire setDailyReward safely
      pendingRewardRef.current = {
        streak: result.nextStreak.currentStreak,
        totalPoints: nextProfile.totalPoints,
        milestone: [10, 11, 26, 50, 100, 200, 300, 400, 500, 600, 700].includes(result.nextStreak.currentStreak),
      };

      return nextProfile;
    });
  }, []);

  // After recordQualifyingActivity updates the profile, show the reward toast
  // We use a ref + effect combo to safely bridge the async updater boundary
  useEffect(() => {
    if (pendingRewardRef.current) {
      setDailyReward(pendingRewardRef.current);
      pendingRewardRef.current = null;
    }
  }, [userProfile.lastActiveDate]);

  useEffect(() => {
    const recordVisibleTime = () => {
      if (sessionTickRef.current === null) return;
      const now = Date.now();
      const elapsedSeconds = Math.min(60, Math.floor((now - sessionTickRef.current) / 1000));
      sessionTickRef.current = now;
      if (elapsedSeconds > 0) {
        setUserProfile((profile) => ({ ...profile, totalSeconds: profile.totalSeconds + elapsedSeconds }));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordVisibleTime();
        sessionTickRef.current = null;
      } else {
        sessionTickRef.current = Date.now();
      }
    };

    sessionTickRef.current = document.visibilityState === 'visible' ? Date.now() : null;
    const timer = window.setInterval(recordVisibleTime, 15000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', recordVisibleTime);
    return () => {
      recordVisibleTime();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', recordVisibleTime);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('chess-openings-language', language);
    document.documentElement.lang = language;
    document.documentElement.dir = isRightToLeftLanguage(language) ? 'rtl' : 'ltr';
    setTranslationStatus(null);
    return startLiveTranslation(language, setTranslationStatus);
  }, [language, translationAttempt]);

  const handleChangeLanguage = useCallback((nextLanguage: LanguageCode) => {
    setTranslationStatus(null);
    if (nextLanguage === language) {
      setTranslationAttempt((attempt) => attempt + 1);
    } else {
      setLanguage(nextLanguage);
    }
  }, [language]);

  const handleLanguageSetupContinue = useCallback((countryCode: string, nextLanguage: LanguageCode) => {
    localStorage.setItem('chess-openings-country', countryCode);
    localStorage.setItem('chess-openings-language-setup', 'complete');
    setLanguage(nextLanguage);
    setIsLanguageSetupComplete(true);
  }, []);

  const isOwner = userRole === 'owner';
  const isPremiumUser = isOwner || paidPlanTier !== 'none';

  const openPractice = useCallback(() => {
    // Reset session key so Practice Mode is guaranteed to mount fresh on its own Home Screen
    setPracticeSessionKey((prev) => prev + 1);
    const practiceUrl = window.location.href.replace(/#.*$/, '') + '#practice';
    window.history.pushState(
      { chessAppScreen: 'practice', navigationScreen: 'home', chessAppPractice: true, url: practiceUrl },
      '',
      practiceUrl
    );
    isPracticeOpenRef.current = true;
    setIsPracticeOpen(true);
  }, []);

  const closePractice = useCallback(() => {
    isPracticeOpenRef.current = false;
    setIsPracticeOpen(false);
    clearPracticeStateStorage();
    setPracticeSessionKey((prev) => prev + 1);
    // If we're on the #practice URL, navigate back to home without leaving #practice in the stack
    if (window.location.hash === '#practice') {
      practiceExitedProgrammaticallyRef.current = true;
      window.history.back();
    }
    setNavigationScreen('home');
  }, []);

  const startOnboarding = useCallback((mode: 'tour' | 'basics') => {
    onboardingReturnScreenRef.current = navigationScreen;
    setShowOpeningCinematic(false);
    closePractice();
    setOnboardingMode(mode);
  }, [navigationScreen, closePractice]);

  const finishOnboarding = useCallback((skipped: boolean) => {
    localStorage.setItem('chess-openings-onboarding-status', skipped ? 'skipped' : 'completed');
    setOnboardingMode(null);
    closePractice();
    setNavigationScreen(onboardingReturnScreenRef.current);
  }, []);

  const handleActivateTier = useCallback((tier: PaidPlanTier) => {
    saveStoredPaidPlan(tier);
    setPaidPlanTier(tier);
  }, []);

  const handleUnlockVariation = useCallback((variationId: string): boolean => {
    const variationTarget = openings
      .flatMap((opening) => opening.variations.map((variation, index) => ({ openingId: opening.id, variation, index })))
      .find(({ variation }) => variation.id === variationId);
    const pointCost = variationTarget?.variation.pointUnlockCost || 100;
    if (
      isPremiumUser ||
      !variationTarget ||
      !variationTarget.variation.isPointUnlockable ||
      !isVariationLocked(variationTarget.index, paidPlanTier, isOwner, variationTarget.openingId) ||
      userProfile.unlockedVariationIds.includes(variationId) ||
      userProfile.totalPoints < pointCost
    ) return false;
    setUserProfile((profile) => {
      if (profile.unlockedVariationIds.includes(variationId) || profile.totalPoints < pointCost) return profile;
      const unlockedVariationIds = [...profile.unlockedVariationIds, variationId];
      return {
        ...profile,
        totalPoints: profile.totalPoints - pointCost,
        unlockedVariationIds,
        totalVariationsUnlocked: unlockedVariationIds.length,
      };
    });
    return true;
  }, [isOwner, isPremiumUser, paidPlanTier, userProfile.totalPoints, userProfile.unlockedVariationIds]);

  const handleProceedToPay999FromVariation = useCallback(() => {
    setIsLockedVariationModalOpen(false);
    setPremiumInitialPlan('999');
    setIsPremiumOpen(true);
  }, []);

  const handleProceedToPay699FromVariation = useCallback(() => {
    setIsLockedVariationModalOpen(false);
    setPremiumInitialPlan('699');
    setIsPremiumOpen(true);
  }, []);

  const handleOpenPremiumModal = useCallback((plan: '999' | '699' = '999') => {
    setPremiumInitialPlan(plan);
    setIsPremiumOpen(true);
  }, []);

  // Get current opening
  const currentOpening = useMemo(() => {
    return getOpeningById(selectedOpeningId) || openings[0];
  }, [selectedOpeningId]);

  // Get current variation
  const currentVariation = useMemo(() => {
    return (
      currentOpening.variations.find((v) => v.id === selectedVariationId) ||
      currentOpening.variations[0]
    );
  }, [currentOpening, selectedVariationId]);

  const currentVariationIndex = useMemo(() => {
    return currentOpening.variations.findIndex((v) => v.id === currentVariation.id);
  }, [currentOpening, currentVariation]);

  const isCurrentOpeningLocked = isOpeningLocked(currentOpening.id, paidPlanTier, isOwner);
  const isCurrentVariationLocked = isVariationLocked(currentVariationIndex, paidPlanTier, isOwner, currentOpening.id)
    && !userProfile.unlockedVariationIds.includes(currentVariation.id);
  const canStudyCurrentVariation =
    (!isCurrentOpeningLocked && !isCurrentVariationLocked) ||
    userProfile.unlockedVariationIds.includes(currentVariation.id);

  // Grandmaster games for current variation
  const variationGmGames = useMemo(() => {
    return getGamesForVariation(currentVariation.id);
  }, [currentVariation.id]);

  const activeGmGame = useMemo(() => {
    if (!variationGmGames || variationGmGames.length === 0) return null;
    if (!activeGmGameId) return variationGmGames[0];
    return variationGmGames.find((g) => g.id === activeGmGameId) || variationGmGames[0];
  }, [variationGmGames, activeGmGameId]);

  const activeGmExplanations = useMemo(() => {
    if (!activeGmGame) return [];
    return getGrandmasterGameExplanations(activeGmGame, currentVariation);
  }, [activeGmGame, currentVariation]);

  const navigateToScreen = useCallback((screen: 'home' | 'openings' | 'variations' | 'study' | 'analysis') => {
    aiVoiceCoach.stop();
    window.history.pushState(
      { chessAppScreen: 'main-menu', navigationScreen: screen },
      '',
      window.location.href
    );
    setNavigationScreen(screen);
  }, []);

  // When opening changes, default to its first variation and reset move index
  // NOTE: Selecting an opening is passive browsing — no streak awarded here.
  const handleSelectOpening = useCallback((openingId: string) => {
    aiVoiceCoach.stop();
    setSelectedOpeningId(openingId);
    setUserProfile((profile) => profile.learnedOpeningIds.includes(openingId)
      ? profile
      : { ...profile, learnedOpeningIds: [...profile.learnedOpeningIds, openingId] });
    setActiveRefutation(null);
    setUserDeviation(null);
    setActiveGmGameId(null);
    setGmMoveIndex(-1);
    const op = getOpeningById(openingId);
    if (op && op.variations.length > 0) {
      setSelectedVariationId(op.variations[0].id);
      // Auto-flip board to Black POV if user selects a Black opening
      setFlipped(op.side === 'black');
    }
    setCurrentMoveIndex(-1);
    setIsPlaying(false);
    navigateToScreen('variations');
  }, [navigateToScreen]);

  // When variation changes, reset move index
  // NOTE: Selecting a variation is passive browsing — no streak awarded here.
  const handleSelectVariation = useCallback((variationId: string) => {
    aiVoiceCoach.stop();
    setSelectedVariationId(variationId);
    setUserProfile((profile) => profile.learnedVariationIds.includes(variationId)
      ? profile
      : { ...profile, learnedVariationIds: [...profile.learnedVariationIds, variationId] });
    setActiveRefutation(null);
    setUserDeviation(null);
    setActiveGmGameId(null);
    setGmMoveIndex(-1);
    setCurrentMoveIndex(-1);
    setIsPlaying(false);
  }, []);

  // Opening a variation to study it IS a qualifying activity (intentional learning)
  const handleOpenVariation = useCallback((variationId: string) => {
    recordQualifyingActivity();
    handleSelectVariation(variationId);
    navigateToScreen('study');
  }, [handleSelectVariation, navigateToScreen, recordQualifyingActivity]);

  const handleLockedVariationClick = useCallback((variation: Variation, _index: number) => {
    if (userProfile.unlockedVariationIds.includes(variation.id)) {
      handleOpenVariation(variation.id);
      return;
    }
    if (!isPremiumUser && userProfile.totalPoints >= (variation.pointUnlockCost || 100)) {
      setIsVariationUnlocksOpen(true);
      return;
    }
    if (isOwner) {
      setSelectedVariationId(variation.id);
      return;
    }
    setLockedVariationTarget(variation);
    setIsLockedVariationModalOpen(true);
  }, [handleOpenVariation, isOwner, isPremiumUser, userProfile.totalPoints, userProfile.unlockedVariationIds]);

  // Completing an engine game is a qualifying activity
  const handleEngineGameCompleted = useCallback((result: 'win' | 'loss' | 'draw') => {
    recordQualifyingActivity();
    setUserProfile((profile) => ({
      ...profile,
      engineGames: {
        ...profile.engineGames,
        wins: profile.engineGames.wins + (result === 'win' ? 1 : 0),
        losses: profile.engineGames.losses + (result === 'loss' ? 1 : 0),
        draws: profile.engineGames.draws + (result === 'draw' ? 1 : 0),
      },
    }));
  }, [recordQualifyingActivity]);

  // Completing an online game is a qualifying activity
  const handleOnlineGameCompleted = useCallback((result: 'win' | 'loss' | 'draw') => {
    recordQualifyingActivity();
    setUserProfile((profile) => ({
      ...profile,
      onlineGames: {
        ...profile.onlineGames,
        wins: profile.onlineGames.wins + (result === 'win' ? 1 : 0),
        losses: profile.onlineGames.losses + (result === 'loss' ? 1 : 0),
        draws: profile.onlineGames.draws + (result === 'draw' ? 1 : 0),
      },
    }));
  }, [recordQualifyingActivity]);

  // Deviation controls (step, auto-play, reset to book)
  const handleStepDeviation = useCallback((direction: 1 | -1) => {
    setUserDeviation((prev) => {
      if (!prev) return null;
      const nextStep = prev.stepIndex + direction;
      if (nextStep < 0 || nextStep >= prev.moves.length) return prev;
      chessAudio.playMove();
      const stepMove = prev.moves[nextStep];
      if (stepMove) {
        aiVoiceCoach.speakRefutationStep(stepMove.san, stepMove.turn, nextStep, prev.analysis);
      }
      return {
        ...prev,
        stepIndex: nextStep,
      };
    });
  }, []);

  const handleToggleAutoPlayDeviation = useCallback(() => {
    setUserDeviation((prev) => {
      if (!prev) return null;
      if (prev.isAutoPlaying) {
        return { ...prev, isAutoPlaying: false };
      }
      const startStep = prev.stepIndex >= prev.moves.length - 1 ? 0 : prev.stepIndex;
      return { ...prev, stepIndex: startStep, isAutoPlaying: true };
    });
  }, []);

  const handleResetDeviation = useCallback(() => {
    setUserDeviation(null);
    aiVoiceCoach.stop();
    chessAudio.playMove();
  }, []);

  // Auto-play interval for deviation continuation moves
  useEffect(() => {
    if (!userDeviation?.isAutoPlaying) return;

    const timer = setInterval(() => {
      setUserDeviation((prev) => {
        if (!prev || !prev.isAutoPlaying) return prev;
        if (prev.stepIndex >= prev.moves.length - 1) {
          return { ...prev, isAutoPlaying: false };
        }
        chessAudio.playMove();
        return {
          ...prev,
          stepIndex: prev.stepIndex + 1,
        };
      });
    }, 1350);

    return () => clearInterval(timer);
  }, [userDeviation?.isAutoPlaying]);

  // Refutation interactive playback handlers
  const handleStartRefutation = useCallback((refutation: BadMoveRefutation, fenBefore: string) => {
    setIsPlaying(false);
    setUserDeviation(null);
    try {
      const chess = new Chess(fenBefore);
      const fens = [fenBefore];
      const movesPlayed: { from: string; to: string; san: string }[] = [];

      for (const m of refutation.refutationMoves || []) {
        const res = chess.move(m);
        if (res) {
          fens.push(chess.fen());
          movesPlayed.push({ from: res.from, to: res.to, san: res.san });
        }
      }

      // Start at step 1 so bad move is immediately visible on board
      const startStep = Math.min(1, movesPlayed.length);
      setActiveRefutation({
        refutation,
        fenBefore,
        stepIndex: startStep,
        fens,
        movesPlayed,
      });
      chessAudio.playMove();
    } catch (e) {
      console.error('Failed to parse refutation line:', e);
    }
  }, []);

  const handleStopRefutation = useCallback(() => {
    setActiveRefutation(null);
    aiVoiceCoach.stop();
  }, []);

  const handleStepRefutation = useCallback((direction: 1 | -1) => {
    setActiveRefutation((prev) => {
      if (!prev) return null;
      const nextStep = prev.stepIndex + direction;
      if (nextStep < 0 || nextStep > prev.movesPlayed.length) return prev;
      chessAudio.playMove();
      return {
        ...prev,
        stepIndex: nextStep,
      };
    });
  }, []);

  // Sound sync
  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      chessAudio.setEnabled(next);
      aiVoiceCoach.setEnabled(next);
      return next;
    });
  }, []);

  // Auto-play timer
  const playTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isPlaying) {
      playTimerRef.current = setInterval(() => {
        if (viewMode === 'grandmaster' && activeGmGame) {
          setGmMoveIndex((prev) => {
            if (prev < activeGmGame.moves.length - 1) {
              const nextIdx = prev + 1;
              chessAudio.playMove();
              if (activeGmExplanations && activeGmExplanations[nextIdx]) {
                aiVoiceCoach.speakCustomMove(activeGmExplanations[nextIdx]);
              }
              return nextIdx;
            } else {
              setIsPlaying(false);
              return prev;
            }
          });
        } else {
          setCurrentMoveIndex((prev) => {
            if (prev < currentVariation.moves.length - 1) {
              const nextIdx = prev + 1;
              chessAudio.playMove();
              aiVoiceCoach.speakBookMove(currentVariation, nextIdx);
              return nextIdx;
            } else {
              setIsPlaying(false);
              return prev;
            }
          });
        }
      }, playSpeed);
    } else {
      if (playTimerRef.current) {
        clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
    }

    return () => {
      if (playTimerRef.current) {
        clearInterval(playTimerRef.current);
      }
    };
  }, [isPlaying, playSpeed, viewMode, activeGmGame, activeGmExplanations, currentVariation]);

  // Current FEN calculation (supports main line, GM games, off-book deviation continuation, and curated refutation demo)
  const currentFen = useMemo(() => {
    if (userDeviation) {
      return userDeviation.fens[userDeviation.stepIndex] || userDeviation.fenBefore;
    }
    if (activeRefutation) {
      return activeRefutation.fens[activeRefutation.stepIndex] || activeRefutation.fenBefore;
    }
    if (viewMode === 'grandmaster' && activeGmGame) {
      if (gmMoveIndex === -1) return START_FEN;
      const explanation = activeGmExplanations[gmMoveIndex];
      return explanation ? explanation.fen || START_FEN : START_FEN;
    }
    if (currentMoveIndex === -1) return START_FEN;
    const explanation = currentVariation.moveExplanations[currentMoveIndex];
    return explanation ? explanation.fen || START_FEN : START_FEN;
  }, [
    userDeviation,
    activeRefutation,
    viewMode,
    activeGmGame,
    gmMoveIndex,
    activeGmExplanations,
    currentVariation,
    currentMoveIndex,
  ]);

  // Calculate last move {from, to} for square highlight
  const lastMoveHighlight = useMemo(() => {
    if (userDeviation) {
      const m = userDeviation.moves[userDeviation.stepIndex];
      if (m) {
        return { from: m.from, to: m.to };
      }
      return null;
    }
    if (activeRefutation) {
      if (activeRefutation.stepIndex > 0 && activeRefutation.movesPlayed[activeRefutation.stepIndex - 1]) {
        const m = activeRefutation.movesPlayed[activeRefutation.stepIndex - 1];
        return { from: m.from, to: m.to };
      }
      return null;
    }
    if (viewMode === 'grandmaster' && activeGmGame) {
      if (gmMoveIndex === -1) return null;
      try {
        const chess = new Chess();
        for (let i = 0; i <= gmMoveIndex; i++) {
          const move = chess.move(activeGmGame.moves[i]);
          if (i === gmMoveIndex && move) {
            return { from: move.from, to: move.to };
          }
        }
      } catch {
        return null;
      }
      return null;
    }
    if (currentMoveIndex === -1) return null;
    try {
      const chess = new Chess();
      for (let i = 0; i <= currentMoveIndex; i++) {
        const move = chess.move(currentVariation.moves[i]);
        if (i === currentMoveIndex && move) {
          return { from: move.from, to: move.to };
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [userDeviation, activeRefutation, viewMode, activeGmGame, gmMoveIndex, currentVariation, currentMoveIndex]);

  // Next expected move in training mode
  const expectedNextMove = useMemo(() => {
    if (userDeviation || activeRefutation) return undefined;
    const nextIdx = currentMoveIndex + 1;
    if (nextIdx < currentVariation.moves.length) {
      return currentVariation.moves[nextIdx];
    }
    return undefined;
  }, [userDeviation, activeRefutation, currentVariation, currentMoveIndex]);

  // Trigger Opening Variation Completion Celebration ONCE when the user reaches the final move
  useEffect(() => {
    if (
      navigationScreen !== 'study' ||
      viewMode !== 'repertoire' ||
      activeRefutation ||
      userDeviation ||
      currentVariation.moves.length === 0
    ) {
      return;
    }

    if (currentMoveIndex === currentVariation.moves.length - 1) {
      const isFirstCompletion = markVariationCompleted(currentVariation.id);
      if (isFirstCompletion) {
        setCompletedVariationIds(getCompletedVariationIds());
        setVariationCelebration({
          openingName: currentOpening.name,
          variationName: currentVariation.name,
          movesLearned: currentVariation.moves.length,
          finalFen: currentFen,
          lastMove: lastMoveHighlight,
        });
      }
    }
  }, [
    navigationScreen,
    viewMode,
    activeRefutation,
    userDeviation,
    currentMoveIndex,
    currentVariation,
    currentOpening.name,
    currentFen,
    lastMoveHighlight,
  ]);

  // Handle board move attempt in Training Mode or Free Practice
  const handleMoveAttempt = useCallback(
    (_from: string, _to: string, san: string, isCorrect: boolean) => {
      if (activeRefutation) {
        setActiveRefutation(null);
      }

      // If user is already exploring an off-book deviation and makes another move
      if (userDeviation) {
        const currentBoardFen =
          userDeviation.fens[userDeviation.stepIndex] || userDeviation.fenBefore;
        try {
          const testChess = new Chess(currentBoardFen);
          const res = testChess.move(san);
          if (res) {
            const analysis = analyzeDeviation(
              currentBoardFen,
              san,
              '',
              currentMoveIndex + 1 + userDeviation.stepIndex,
              currentOpening,
              currentVariation
            );

            const sim = new Chess(currentBoardFen);
            const parsedMoves: { from: string; to: string; san: string; turn: 'White' | 'Black' }[] = [];
            const parsedFens: string[] = [];

            const m1 = sim.move(san);
            if (m1) {
              parsedMoves.push({
                from: m1.from,
                to: m1.to,
                san: m1.san,
                turn: m1.color === 'w' ? 'White' : 'Black',
              });
              parsedFens.push(sim.fen());
            }

            for (const cm of analysis.continuationMoves) {
              try {
                const r = sim.move(cm);
                if (r) {
                  parsedMoves.push({
                    from: r.from,
                    to: r.to,
                    san: r.san,
                    turn: r.color === 'w' ? 'White' : 'Black',
                  });
                  parsedFens.push(sim.fen());
                } else break;
              } catch {
                break;
              }
            }

            setUserDeviation({
              analysis,
              fenBefore: currentBoardFen,
              userMove: { from: _from, to: _to, san },
              stepIndex: 0,
              fens: parsedFens,
              moves: parsedMoves,
              isAutoPlaying: false,
            });
            chessAudio.playMove();
            aiVoiceCoach.speakDeviation(analysis, currentVariation);
            return;
          }
        } catch (e) {
          console.error('Invalid move in deviation state:', e);
        }
        return;
      }

      // Main line move attempt
      if (isCorrect) {
        if (trainingMode) {
          recordQualifyingActivity();
        }
        setUserDeviation(null);
        const nextIdx = Math.min(currentVariation.moves.length - 1, currentMoveIndex + 1);
        setCurrentMoveIndex(nextIdx);
        aiVoiceCoach.speakBookMove(currentVariation, nextIdx);
      } else {
        // INCORRECT MOVE:
        // Do NOT reject it! Provide why that was a bad move and further lines if he played with that sequence!
        const fenBefore =
          currentMoveIndex === -1
            ? START_FEN
            : currentVariation.moveExplanations[currentMoveIndex]?.fen || START_FEN;

        try {
          const analysis = analyzeDeviation(
            fenBefore,
            san,
            expectedNextMove || '',
            currentMoveIndex + 1,
            currentOpening,
            currentVariation
          );

          const sim = new Chess(fenBefore);
          const parsedMoves: { from: string; to: string; san: string; turn: 'White' | 'Black' }[] = [];
          const parsedFens: string[] = [];

          // Move 0: the user's attempted move
          const m1 = sim.move(san);
          if (m1) {
            parsedMoves.push({
              from: m1.from,
              to: m1.to,
              san: m1.san,
              turn: m1.color === 'w' ? 'White' : 'Black',
            });
            parsedFens.push(sim.fen());
          }

          // Subsequent punishing continuation moves
          for (const cm of analysis.continuationMoves) {
            try {
              const r = sim.move(cm);
              if (r) {
                parsedMoves.push({
                  from: r.from,
                  to: r.to,
                  san: r.san,
                  turn: r.color === 'w' ? 'White' : 'Black',
                });
                parsedFens.push(sim.fen());
              } else {
                break;
              }
            } catch {
              break;
            }
          }

          setUserDeviation({
            analysis,
            fenBefore,
            userMove: { from: _from, to: _to, san },
            stepIndex: 0, // Immediately display the position AFTER user played the move!
            fens: parsedFens,
            moves: parsedMoves,
            isAutoPlaying: false,
          });
          chessAudio.playMove();
          aiVoiceCoach.speakDeviation(analysis, currentVariation);
        } catch (e) {
          console.error('Failed to parse deviation move:', e);
        }
      }
    },
    [
      activeRefutation,
      userDeviation,
      currentMoveIndex,
      currentVariation,
      currentOpening,
      expectedNextMove,
      trainingMode,
      recordQualifyingActivity,
    ]
  );

  const handleSelectMove = useCallback(
    (index: number) => {
      setActiveRefutation(null);
      setUserDeviation(null);
      if (viewMode === 'grandmaster') {
        setGmMoveIndex(index);
        if (index >= 0 && activeGmExplanations && activeGmExplanations[index]) {
          aiVoiceCoach.speakCustomMove(activeGmExplanations[index]);
        } else {
          aiVoiceCoach.stop();
        }
      } else {
        setCurrentMoveIndex(index);
        if (index >= 0) {
          aiVoiceCoach.speakBookMove(currentVariation, index);
        } else {
          aiVoiceCoach.stop();
        }
      }
      chessAudio.playMove();
    },
    [viewMode, activeGmExplanations, currentVariation]
  );

  const handleJumpToTurningPoint = useCallback(() => {
    if (activeGmGame && activeGmGame.keyTurningPointMove !== undefined) {
      setGmMoveIndex(activeGmGame.keyTurningPointMove);
      chessAudio.playMove();
    }
  }, [activeGmGame]);

  const handleEnterMainMenu = useCallback(() => {
    window.history.pushState(
      { chessAppScreen: 'main-menu', navigationScreen: 'home' },
      '',
      window.location.href
    );
    setNavigationScreen('home');
    setShowOpeningCinematic(false);
    if (!localStorage.getItem('chess-openings-onboarding-status')) {
      onboardingReturnScreenRef.current = 'home';
      setOnboardingMode('tour');
    }
  }, []);

  if (!isLanguageSetupComplete) {
    return <LanguageSetup currentLanguage={language} onContinue={handleLanguageSetupContinue} />;
  }

  if (showOpeningCinematic) {
    return <OpeningCinematic onEnter={handleEnterMainMenu} />;
  }

  return (
    <div data-color-mode={colorMode} className="app-shell min-h-screen text-slate-200 flex flex-col font-sans selection:bg-[#3b9a9c]/30 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        activeScreen={navigationScreen}
        onNavigateScreen={navigateToScreen}
        onOpenPractice={openPractice}
        onOpenOnline={() => setIsOnlineChessGameOpen(true)}
        flipped={flipped}
        onToggleFlip={() => setFlipped((prev) => !prev)}
        colorMode={colorMode}
        onToggleColorMode={() => setColorMode((mode) => mode === 'dark' ? 'light' : 'dark')}
        boardTheme={boardTheme}
        onChangeBoardTheme={setBoardTheme}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        translationStatus={translationStatus}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        soundSystem={soundSystem}
        onChangeSoundSystem={(sys) => {
          setSoundSystem(sys);
          chessAudio.setSoundSystem(sys);
        }}
        onOpenHelp={() => setIsHelpOpen(true)}
        onOpenPremium={() => handleOpenPremiumModal(paidPlanTier === '999' ? '999' : '699')}
        onReplayAppTour={() => startOnboarding('tour')}
        onReplayChessBasics={() => startOnboarding('basics')}
        onOpenChatAi={() => setIsChatAiOpen(true)}
        isPremium={isPremiumUser}
        userTier={paidPlanTier}
        username={userProfile.username}
        avatarDataUrl={userProfile.avatarDataUrl}
        currentStreak={userProfile.currentStreak}
        onOpenProfile={() => setIsUserProfileOpen(true)}
      />

      <StreakRewardModal
        reward={dailyReward}
        unlockCredits={Math.floor(userProfile.totalPoints / 100)}
        onClose={() => setDailyReward(null)}
        onUnlockVariations={() => {
          setDailyReward(null);
          setIsVariationUnlocksOpen(true);
        }}
      />

      <VariationUnlockModal
        isOpen={isVariationUnlocksOpen}
        points={userProfile.totalPoints}
        unlockedVariationIds={userProfile.unlockedVariationIds}
        userPlan={paidPlanTier}
        isOwner={isOwner}
        isPremiumUser={isPremiumUser}
        onClose={() => setIsVariationUnlocksOpen(false)}
        onUnlock={handleUnlockVariation}
      />
      {translationStatus && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-3 sm:right-4 top-16 z-[70] max-w-sm rounded-lg border border-[#272e39] bg-[#191d24] p-3 text-xs text-slate-100 shadow-xl"
        >
          {translationStatus}
        </div>
      )}

      {/* Main Container */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-3 sm:px-5 pt-3.5 sm:pt-4 pb-20 md:pb-6 flex flex-col gap-4">
        {navigationScreen === 'home' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Left / Center Lobby Column */}
            <div className="lg:col-span-8 space-y-4 sm:space-y-5">
              {/* Quick Launch Grid (Classy Architectural Tiles — Responsive 2x2 Layout on Mobile & Desktop) */}
              <section id="home-opening-library" aria-label="Quick actions" className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                <button
                  id="home-see-all-openings-btn"
                  type="button"
                  onClick={() => navigateToScreen('openings')}
                  className="klassy-tile group flex flex-col justify-between rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 sm:p-5 text-left hover:bg-[#1f252e] hover:border-[#2a9d8f]/70 cursor-pointer min-h-[106px] sm:min-h-[122px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 truncate">Repertoire</span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2a9d8f]/12 text-teal-400">
                      <BookOpen className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3">
                    <div className="text-[15px] sm:text-[17px] font-semibold tracking-[-0.015em] text-slate-100 leading-snug">Opening Explorer</div>
                    <div className="mt-0.5 text-[11px] sm:text-xs text-slate-400 line-clamp-2">32 White & Black openings · 384 variations</div>
                  </div>
                </button>

                <button
                  type="button"
                  id="home-practice-mode-btn"
                  onClick={openPractice}
                  className="klassy-tile group flex flex-col justify-between rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 sm:p-5 text-left hover:bg-[#1f252e] hover:border-[#c9a66b]/70 cursor-pointer min-h-[106px] sm:min-h-[122px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 truncate">Engine & Tactics</span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#c9a66b]/12 text-amber-300">
                      <Cpu className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3">
                    <div className="text-[15px] sm:text-[17px] font-semibold tracking-[-0.015em] text-slate-100 leading-snug">Practice vs Stockfish</div>
                    <div className="mt-0.5 text-[11px] sm:text-xs text-slate-400 line-clamp-2">Levels 1–18, Solo Chess & opening puzzles</div>
                  </div>
                </button>

                <button
                  type="button"
                  id="home-play-online-btn"
                  onClick={() => setIsOnlineChessGameOpen(true)}
                  className="klassy-tile group flex flex-col justify-between rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 sm:p-5 text-left hover:bg-[#1f252e] hover:border-[#c9a66b]/70 cursor-pointer min-h-[106px] sm:min-h-[122px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 truncate">Live Match</span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#c9a66b]/12 text-amber-300">
                      <Swords className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3">
                    <div className="text-[15px] sm:text-[17px] font-semibold tracking-[-0.015em] text-slate-100 leading-snug">Play Online</div>
                    <div className="mt-0.5 text-[11px] sm:text-xs text-slate-400 line-clamp-2">Peer-to-peer live games with clock & review</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigateToScreen('study')}
                  className="klassy-tile group flex flex-col justify-between rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 sm:p-5 text-left hover:bg-[#1f252e] hover:border-[#2a9d8f]/70 cursor-pointer min-h-[106px] sm:min-h-[122px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 truncate">Continue Opening</span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2a9d8f]/12 text-teal-400">
                      <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                  <div className="mt-2.5 sm:mt-3 min-w-0">
                    <div className="text-[15px] sm:text-[17px] font-semibold tracking-[-0.015em] text-slate-100 truncate leading-snug">{currentOpening.name}</div>
                    <div className="mt-0.5 text-[11px] sm:text-xs text-slate-400 truncate">{currentVariation.name} · {currentOpening.ecoCode}</div>
                  </div>
                </button>
              </section>

              {/* Quick-Access Openings Table */}
              <section aria-label="Popular openings" className="klassy-card rounded-lg border border-[#272e39] bg-[#191d24] overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 border-b border-[#272e39] bg-[#161a21]">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-teal-300">Quick-Start Openings</h2>
                    <div className="flex items-center rounded-md bg-[#12151a] border border-[#272e39] p-0.5 text-[11px]">
                      {(['all', 'white', 'black'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setHomeSideFilter(f)}
                          className={`px-2 py-0.5 rounded-xs capitalize transition-colors cursor-pointer ${
                            homeSideFilter === f ? 'bg-[#248277] text-white font-semibold' : 'text-slate-400 hover:text-slate-100'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToScreen('openings')}
                    className="text-xs font-medium text-teal-400 hover:underline cursor-pointer"
                  >
                    All {openings.length} openings →
                  </button>
                </div>

                <div className="divide-y divide-[#212731]">
                  {openings
                    .filter((o) => homeSideFilter === 'all' || o.side === homeSideFilter)
                    .slice(0, 8)
                    .map((opening) => {
                      const locked = isOpeningLocked(opening.id, paidPlanTier, isOwner);
                      const doneCount = opening.variations.filter((v) =>
                        completedVariationIds.includes(v.id)
                      ).length;
                      return (
                        <button
                          key={opening.id}
                          type="button"
                          onClick={() => handleSelectOpening(opening.id)}
                          className="w-full flex items-center justify-between gap-3 px-3.5 sm:px-4 py-3 sm:py-2.5 text-left hover:bg-[#212731] active:bg-[#212731] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                                opening.side === 'white'
                                  ? 'bg-[#ebd3a8] border-[#c7ad8a]'
                                  : 'bg-[#12151a] border-[#2a9d8f]'
                              }`}
                              title={opening.side === 'white' ? 'White opening' : 'Black defense'}
                            />
                            <span className="font-mono text-xs text-slate-400 w-9 sm:w-10 shrink-0">{opening.ecoCode}</span>
                            <span className="text-sm font-medium text-slate-100 truncate">{opening.name}</span>
                          </div>
                          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 text-xs text-slate-400">
                            {doneCount > 0 ? (
                              <span className="text-[11px] font-medium text-teal-400 tabular-nums">
                                {doneCount}/{opening.variations.length}
                              </span>
                            ) : (
                              <span className="hidden sm:inline">{opening.variations.length} lines</span>
                            )}
                            {locked && <Lock className="w-3.5 h-3.5 text-amber-300" />}
                            <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                          </div>
                        </button>
                      );
                    })}
                </div>
              </section>
            </div>

            {/* Right Sidebar: Analysis Board Launcher & Player Summary */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="klassy-card rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold tracking-[-0.01em] text-slate-100">Stockfish Analysis Board</span>
                  <span className="font-mono text-[11px] text-amber-300">MultiPV 3</span>
                </div>
                <div
                  onClick={() => navigateToScreen('analysis')}
                  className="cursor-pointer max-w-[340px] lg:max-w-none mx-auto"
                  title="Open Stockfish Analysis Board"
                >
                  <Chessboard
                    fen={START_FEN}
                    flipped={flipped}
                    theme={boardTheme}
                    interactive={false}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => navigateToScreen('analysis')}
                  className="w-full py-2.5 rounded-md bg-[#248277] hover:bg-[#2b9a8d] text-white text-xs font-semibold tracking-wide transition-colors cursor-pointer"
                >
                  Open Analysis Board
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Live Stockfish lines from move 1 · PGN, Screenshot & Video import
                </p>
              </div>

              <div className="klassy-card rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 flex items-center justify-between text-xs tabular-nums">
                <div className="flex-1 text-center sm:text-left">
                  <div className="text-slate-400">Completed</div>
                  <div className="text-base font-semibold text-slate-100 mt-0.5">{completedVariationIds.length}</div>
                </div>
                <div className="h-8 w-px bg-[#272e39]" />
                <div className="flex-1 text-center sm:text-left sm:pl-4">
                  <div className="text-slate-400">Streak</div>
                  <div className="text-base font-semibold text-amber-300 mt-0.5">{userProfile.currentStreak}d</div>
                </div>
                <div className="h-8 w-px bg-[#272e39]" />
                <div className="flex-1 text-center sm:text-left sm:pl-4">
                  <div className="text-slate-400">Points</div>
                  <div className="text-base font-semibold text-teal-300 mt-0.5">{userProfile.totalPoints}</div>
                </div>
              </div>
            </aside>
          </div>
        )}

        {navigationScreen === 'analysis' && (
          <AnalysisBoardScreen
            boardTheme={boardTheme}
            onBackHome={() => navigateToScreen('home')}
          />
        )}

        {navigationScreen === 'openings' && (
          <AllOpeningsScreen
            openings={openings}
            userPlan={paidPlanTier}
            isOwner={isOwner}
            completedVariationIds={completedVariationIds}
            onBack={() => navigateToScreen('home')}
            onSelectOpening={handleSelectOpening}
          />
        )}

        {navigationScreen === 'variations' && (
          <OpeningVariationsScreen
            opening={currentOpening}
            selectedVariationId={selectedVariationId}
            userPlan={paidPlanTier}
            isOwner={isOwner}
            totalPoints={userProfile.totalPoints}
            unlockedVariationIds={userProfile.unlockedVariationIds}
            completedVariationIds={completedVariationIds}
            onBack={() => navigateToScreen('openings')}
            onOpenVariation={handleOpenVariation}
            onLockedVariationClick={handleLockedVariationClick}
          />
        )}

        {navigationScreen === 'study' && (
          <div className="space-y-3">
            {/* Slim Study Breadcrumb & Quick Switcher Bar */}
            <div className="klassy-card flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#272e39] bg-[#191d24] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => navigateToScreen('variations')}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden xs:inline sm:inline">Variations</span>
                </button>
                <span className="text-slate-600 hidden sm:inline">/</span>
                <select
                  aria-label="Switch opening"
                  value={currentOpening.id}
                  onChange={(e) => {
                    const nextOpening = getOpeningById(e.target.value);
                    if (nextOpening) {
                      setSelectedOpeningId(nextOpening.id);
                      if (nextOpening.variations[0]) {
                        setSelectedVariationId(nextOpening.variations[0].id);
                      }
                      setCurrentMoveIndex(-1);
                      setIsPlaying(false);
                      setActiveRefutation(null);
                      setUserDeviation(null);
                      setViewMode('repertoire');
                      setFlipped(nextOpening.side === 'black');
                    }
                  }}
                  className="rounded-md bg-[#12151a] border border-[#272e39] px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none focus:border-[#2a9d8f] flex-1 sm:flex-none min-w-[120px] sm:max-w-[200px]"
                >
                  {openings.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.ecoCode} · {op.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Switch variation"
                  value={currentVariation.id}
                  onChange={(e) => {
                    const idx = currentOpening.variations.findIndex((v) => v.id === e.target.value);
                    const targetVar = currentOpening.variations[idx];
                    if (targetVar) {
                      const locked =
                        isVariationLocked(idx, paidPlanTier, isOwner, currentOpening.id) &&
                        !userProfile.unlockedVariationIds.includes(targetVar.id);
                      if (locked) {
                        handleLockedVariationClick(targetVar, idx);
                      } else {
                        handleOpenVariation(targetVar.id);
                      }
                    }
                  }}
                  className="rounded-md bg-[#12151a] border border-[#272e39] px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none focus:border-[#2a9d8f] flex-1 sm:flex-none min-w-[130px] sm:max-w-[230px]"
                >
                  {currentOpening.variations.map((v, idx) => {
                    const locked =
                      isVariationLocked(idx, paidPlanTier, isOwner, currentOpening.id) &&
                      !userProfile.unlockedVariationIds.includes(v.id);
                    return (
                      <option key={v.id} value={v.id}>
                        {locked ? '🔒 ' : ''}{v.name}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => navigateToScreen('openings')}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
                >
                  All Openings
                </button>
              </div>
            </div>
            {isCurrentOpeningLocked && userProfile.unlockedVariationIds.includes(currentVariation.id) && (
              <div className="rounded-lg border border-[#c9a66b]/40 bg-[#191d24] px-3.5 py-2 text-xs text-amber-300">
                Individual variation unlocked with points. The complete opening and its other variations remain locked.
              </div>
            )}
            {!canStudyCurrentVariation && (
              <div className="flex flex-col gap-3 rounded-lg border border-[#c9a66b]/40 bg-[#191d24] p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-200"><Lock className="mr-2 inline h-4 w-4 text-amber-300" />This variation is locked. Unlock only this line with points, or access it with your subscription.</p>
                <button type="button" onClick={() => {
                  if (userProfile.totalPoints >= (currentVariation.pointUnlockCost || 100)) setIsVariationUnlocksOpen(true);
                  else handleLockedVariationClick(currentVariation, currentVariationIndex);
                }} className="shrink-0 rounded-md bg-[#248277] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2b9a8d] cursor-pointer">
                  {userProfile.totalPoints >= (currentVariation.pointUnlockCost || 100) ? `Unlock with ${currentVariation.pointUnlockCost || 100} points` : 'View unlock options'}
                </button>
              </div>
            )}
          </div>
        )}

        {navigationScreen === 'study' && <>
        {/* Grandmaster Showcase & Repertoire Mode Selector */}
        {canStudyCurrentVariation && <GrandmasterShowcaseHeader
          viewMode={viewMode}
          onSelectViewMode={(mode) => {
            setViewMode(mode);
            setIsPlaying(false);
            setUserDeviation(null);
            setActiveRefutation(null);
            if (mode === 'grandmaster' && !activeGmGameId && variationGmGames.length > 0) {
              setActiveGmGameId(variationGmGames[0].id);
              setGmMoveIndex(-1);
            }
          }}
          games={variationGmGames}
          activeGameId={activeGmGame?.id || null}
          onSelectGame={(gameId) => {
            setActiveGmGameId(gameId);
            setGmMoveIndex(-1);
            setIsPlaying(false);
            setUserDeviation(null);
            setActiveRefutation(null);
          }}
          onJumpToTurningPoint={handleJumpToTurningPoint}
        />}

        {/* Central Workspace: Interactive Board & Move Explanations Panel */}
        {!canStudyCurrentVariation ? (
          <section aria-label="Locked variation" className="klassy-card flex min-h-[300px] items-center justify-center rounded-lg border border-[#272e39] bg-[#191d24] p-6 text-center">
            <div className="max-w-md space-y-3">
              <Lock className="mx-auto h-8 w-8 text-amber-300" />
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-slate-100">{currentVariation.name}</h3>
                <p className="text-sm leading-relaxed text-slate-400">
                  {isCurrentOpeningLocked
                    ? 'This opening remains reserved. You can unlock only this variation with points; other variations stay locked.'
                    : 'This variation is reserved on your current plan. Unlock this variation with points or choose a plan with access.'}
                </p>
              </div>
              <button type="button" onClick={() => {
                if (userProfile.totalPoints >= (currentVariation.pointUnlockCost || 100)) setIsVariationUnlocksOpen(true);
                else if (currentOpening.accessType === 'PREMIUM') handleOpenPremiumModal('999');
                else handleLockedVariationClick(currentVariation, currentVariationIndex);
              }} className="inline-flex items-center gap-2 rounded-md bg-[#248277] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2b9a8d] cursor-pointer">
                {userProfile.totalPoints >= (currentVariation.pointUnlockCost || 100)
                  ? `Unlock this variation · ${currentVariation.pointUnlockCost || 100} points`
                  : currentOpening.accessType === 'PREMIUM' ? 'Explore Pro Plans' : 'View unlock options'}
              </button>
            </div>
          </section>
        ) : (
        <section aria-label="Interactive Board & Analysis" className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 flex-1 items-start">
          {/* Left / Center Column: Interactive Chessboard */}
          <div className="lg:col-span-6 xl:col-span-6 flex flex-col items-center justify-start space-y-2.5">
            {/* Active Engine Refutation Interactive Demo Banner */}
            {activeRefutation && (
              <div className="w-full max-w-[560px] p-3 rounded-lg bg-[#191d24] border border-rose-500/60 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded-xs font-semibold uppercase text-[10px] bg-rose-500/20 text-rose-300">
                      Refutation
                    </span>
                    <span className="font-mono font-bold text-slate-100">
                      {activeRefutation.refutation.badMove}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      ({activeRefutation.refutation.evalScore})
                    </span>
                  </div>
                  <button
                    onClick={handleStopRefutation}
                    className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white px-2 py-1 rounded-md bg-[#212731] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Exit</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#272e39] text-xs">
                  <span className="text-slate-400 font-mono text-[11px]">
                    Step {activeRefutation.stepIndex}/{activeRefutation.movesPlayed.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleStepRefutation(-1)}
                      disabled={activeRefutation.stepIndex === 0}
                      className="p-1.5 rounded-md bg-[#212731] hover:bg-[#2a313e] disabled:opacity-40 text-slate-200 cursor-pointer"
                      title="Previous move"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleStepRefutation(1)}
                      disabled={activeRefutation.stepIndex >= activeRefutation.movesPlayed.length}
                      className="px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-medium flex items-center gap-1 text-xs cursor-pointer"
                      title="Next move"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="text-xs text-slate-200 leading-relaxed bg-[#12151a] p-2.5 rounded-md border-l-2 border-rose-500">
                  {activeRefutation.refutation.whyPunished}
                </div>
              </div>
            )}

            {/* Chessboard */}
            <Chessboard
              fen={currentFen}
              flipped={flipped}
              theme={boardTheme}
              lastMove={lastMoveHighlight}
              interactive={true}
              trainingMode={trainingMode}
              expectedNextMove={expectedNextMove}
              onMoveAttempt={handleMoveAttempt}
            />

            {/* Minimal Status Strip Under Board */}
            <div className="w-full max-w-[560px] flex items-center justify-between gap-2 text-xs text-slate-400 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 bg-[#191d24] border border-[#272e39] hover:bg-[#212731] transition-colors cursor-pointer shrink-0"
                  title="Flip board perspective"
                >
                  <Repeat className="w-3 h-3 text-teal-400" />
                  <span>{flipped ? 'Black' : 'White'}</span>
                </button>
                <span className="hidden sm:inline truncate">← → keys to step</span>
              </div>
              {trainingMode && expectedNextMove ? (
                <span className="font-mono font-semibold text-teal-400 shrink-0">
                  Your turn ({currentMoveIndex % 2 === 0 ? 'Black' : 'White'})
                </span>
              ) : (
                <span className="shrink-0">{trainingMode ? 'Practice mode' : 'Study mode'}</span>
              )}
            </div>

            {/* Interactive Deviation Analysis & Refutation Card */}
            {userDeviation && (
              <DeviationRefutationCard
                analysis={userDeviation.analysis}
                currentStep={userDeviation.stepIndex}
                totalSteps={userDeviation.moves.length - 1}
                stepMoveSan={userDeviation.moves[userDeviation.stepIndex]?.san}
                stepTurn={userDeviation.moves[userDeviation.stepIndex]?.turn}
                isAutoPlaying={userDeviation.isAutoPlaying}
                onStep={handleStepDeviation}
                onToggleAutoPlay={handleToggleAutoPlayDeviation}
                onResetToBook={handleResetDeviation}
                variationName={currentVariation.name}
              />
            )}
          </div>

          {/* Right Column: Move-by-Move Master Explanation & Navigation Panel */}
          <div className="lg:col-span-6 xl:col-span-6 flex flex-col min-h-[540px]">
            <MoveExplanationPanel
              variation={currentVariation}
              currentMoveIndex={viewMode === 'grandmaster' ? gmMoveIndex : currentMoveIndex}
              onSelectMove={handleSelectMove}
              isPlaying={isPlaying}
              onTogglePlay={() => setIsPlaying((prev) => !prev)}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              trainingMode={trainingMode && viewMode === 'repertoire'}
              onToggleTrainingMode={() => setTrainingMode((prev) => !prev)}
              activeRefutationBadMove={activeRefutation?.refutation.badMove}
              onPreviewRefutation={handleStartRefutation}
              onStopRefutation={handleStopRefutation}
              userDeviationSan={userDeviation?.analysis.attemptedSan}
              onResetDeviation={handleResetDeviation}
              customMoves={viewMode === 'grandmaster' && activeGmGame ? activeGmGame.moves : undefined}
              customMoveExplanations={viewMode === 'grandmaster' ? activeGmExplanations : undefined}
              gameHeaderInfo={
                viewMode === 'grandmaster' && activeGmGame
                  ? {
                      title: `Game ${activeGmGame.gameNumber}: ${activeGmGame.white} vs ${activeGmGame.black}`,
                      white: activeGmGame.white,
                      black: activeGmGame.black,
                      event: activeGmGame.event,
                      year: activeGmGame.year,
                      result: activeGmGame.result,
                      synopsis: activeGmGame.resultDescription,
                    }
                  : undefined
              }
            />

          </div>
        </section>
        )}
        </>}
      </main>

      {/* Help Modal */}
      <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

      {/* Go Premium Modal (₹999 Lifetime / ₹699 3-Year / ₹399 Addon) */}
      <PremiumModal
        isOpen={isPremiumOpen}
        onClose={() => setIsPremiumOpen(false)}
        isPremium={isPremiumUser}
        currentTier={paidPlanTier}
        onActivateTier={handleActivateTier}
        initialSelectedPlan={premiumInitialPlan}
      />

      {/* Locked Variation Modal (5 variations per opening requiring ₹999/-) */}
      <LockedVariationModal
        isOpen={isLockedVariationModalOpen}
        onClose={() => setIsLockedVariationModalOpen(false)}
        variation={lockedVariationTarget}
        openingName={currentOpening.name}
        requiredPlan={isOpeningLocked(currentOpening.id, '699') ? '999' : '699'}
        onProceedToPay699={handleProceedToPay699FromVariation}
        onProceedToPay999={handleProceedToPay999FromVariation}
      />

      {/* Practice Mode Modal (Stockfish Level 1 to 18 Engine & 200 Puzzles per Variation) */}
      <PracticeModeModal
        key={practiceSessionKey}
        isOpen={isPracticeOpen}
        onClose={closePractice}
        boardTheme={boardTheme}
        initialOpeningId={currentOpening?.id}
        initialVariationId={currentVariation?.id}
        username={userProfile.username}
        onEngineGameCompleted={handleEngineGameCompleted}
        onPracticeActivity={recordQualifyingActivity}
        onOpenChatAiWithFen={(fen) => {
          setChatAiInitialFen(fen);
          setIsChatAiOpen(true);
        }}
      />

      {/* Opening Variation Completion Celebration Overlay (triggers once on first completion) */}
      <CelebrationOverlay
        isOpen={Boolean(variationCelebration)}
        type="variation_complete"
        userName={userProfile.username}
        openingName={variationCelebration?.openingName}
        variationName={variationCelebration?.variationName}
        movesLearned={variationCelebration?.movesLearned}
        finalFen={variationCelebration?.finalFen}
        lastMove={variationCelebration?.lastMove ?? null}
        flipped={flipped}
        boardTheme={boardTheme}
        onClose={() => setVariationCelebration(null)}
        actions={[
          {
            id: 'btn-variation-celebration-continue',
            label: 'Continue Studying',
            onClick: () => setVariationCelebration(null),
            variant: 'primary',
            icon: <BookOpen className="h-4 w-4" />,
          },
          {
            id: 'btn-variation-celebration-all',
            label: 'Explore Other Variations',
            onClick: () => {
              setVariationCelebration(null);
              setNavigationScreen('variations');
            },
            variant: 'secondary',
            icon: <ChevronRight className="h-4 w-4" />,
          },
        ]}
      />

      <UserProfileModal
        isOpen={isUserProfileOpen}
        profile={userProfile}
        onClose={() => setIsUserProfileOpen(false)}
        onSave={setUserProfile}
        onOpenVariationUnlocks={() => setIsVariationUnlocksOpen(true)}
        onStartOnlineGame={() => {
          setIsUserProfileOpen(false);
          setIsOnlineChessGameOpen(true);
        }}
      />

      <OnlineChessGameModal
        isOpen={isOnlineChessGameOpen}
        username={userProfile.username}
        boardTheme={boardTheme}
        onClose={() => setIsOnlineChessGameOpen(false)}
        onGameCompleted={handleOnlineGameCompleted}
      />

      {/* Floating Chat with AI Window */}
      <ChatWithAiWindow
        isOpen={isChatAiOpen}
        onClose={() => setIsChatAiOpen(false)}
        currentOpeningName={currentOpening?.name}
        currentVariationName={currentVariation?.name}
        initialFen={chatAiInitialFen}
        language={language}
        onChatActivityRecorded={recordQualifyingActivity}
      />

      {onboardingMode && (
        <OnboardingExperience
          initialMode={onboardingMode}
          language={language}
          onFinish={finishOnboarding}
          onOpenPractice={openPractice}
          onClosePractice={closePractice}
          onNavigateToScreen={setNavigationScreen}
        />
      )}
    </div>
  );
}
