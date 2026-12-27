import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Clock3,
  Cpu,
  Flame,
  ImagePlus,
  Trophy,
  UserRound,
  X,
  Swords,
  LockKeyhole,
} from 'lucide-react';
import { chessAvatars, formatStudyTime, getChessAvatarDataUrl, UserProfile } from '../utils/userProfile';
import { StreakFlameBadge, getStreakTierVisual } from './StreakFlameBadge';

interface UserProfileModalProps {
  isOpen: boolean;
  profile: UserProfile;
  onClose: () => void;
  onSave: (profile: UserProfile) => void;
  onStartOnlineGame: () => void;
  onOpenVariationUnlocks: () => void;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  profile,
  onClose,
  onSave,
  onStartOnlineGame,
  onOpenVariationUnlocks,
}) => {
  const [username, setUsername] = useState(profile.username);
  const [avatarDataUrl, setAvatarDataUrl] = useState(profile.avatarDataUrl);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [pendingAvatarId, setPendingAvatarId] = useState<(typeof chessAvatars)[number]['id'] | null>(null);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  const [isAvatarConfirmationOpen, setIsAvatarConfirmationOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUsername(profile.username);
    setAvatarDataUrl(profile.avatarDataUrl);
    setAvatarError(null);
    setPendingAvatarId(null);
    setIsAvatarPickerOpen(false);
    setIsAvatarConfirmationOpen(false);
  }, [isOpen, profile.username, profile.avatarDataUrl]);

  if (!isOpen) return null;

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setAvatarError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Choose an image file for your avatar.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setAvatarError('Please choose an image smaller than 8 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => setAvatarError('The image could not be read. Please try another file.');
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => setAvatarError('The selected file is not a supported image.');
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 256 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          setAvatarError('Your browser could not process this image.');
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setAvatarDataUrl(canvas.toDataURL('image/jpeg', 0.82));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const saveProfile = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setAvatarError('Enter a username to save your profile.');
      return;
    }
    onSave({ ...profile, username: trimmedUsername, avatarDataUrl });
    onClose();
  };

  const confirmAvatarChoice = () => {
    if (!pendingAvatarId) return;
    setAvatarDataUrl(getChessAvatarDataUrl(pendingAvatarId));
    setPendingAvatarId(null);
    setIsAvatarPickerOpen(false);
    setIsAvatarConfirmationOpen(false);
  };

  const totalEngineGames = profile.engineGames.wins + profile.engineGames.losses + profile.engineGames.draws;
  const totalOnlineGames = profile.onlineGames.wins + profile.onlineGames.losses + profile.onlineGames.draws;
  const unlockCredits = Math.floor(profile.totalPoints / 100);

  const stats = [
    { label: 'Study time', value: formatStudyTime(profile.totalSeconds), icon: Clock3 },
    { label: 'Openings', value: profile.learnedOpeningIds.length, icon: BookOpen },
    { label: 'Variations', value: profile.learnedVariationIds.length, icon: BookOpen },
    { label: 'Engine games', value: totalEngineGames, icon: Cpu },
    { label: 'Engine wins', value: profile.engineGames.wins, icon: Trophy },
    { label: 'Engine losses', value: profile.engineGames.losses, icon: UserRound },
    { label: 'Engine draws', value: profile.engineGames.draws, icon: CalendarDays },
    { label: 'Online games', value: totalOnlineGames, icon: Swords },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-profile-title"
        className="profile-modal max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded border border-[#323a46] bg-[#191d24] shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-color)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#272e39] bg-[#161a21]">
          <div>
            <h2 id="player-profile-title" className="text-base font-semibold text-slate-100">
              Player Profile
            </h2>
            <p className="text-[11px] text-slate-400">Identity, streak progress, and match history</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="rounded p-1.5 text-slate-400 hover:bg-[#212731] hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Identity Form */}
          <form
            onSubmit={saveProfile}
            className="profile-user-form flex flex-col gap-4 rounded border border-[#272e39] bg-[#12151a] p-4 sm:flex-row sm:items-center"
          >
            <div className="flex shrink-0 flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Choose profile photo"
                className="group relative h-16 w-16 overflow-hidden rounded border border-[#2a9d8f] bg-[#191d24] cursor-pointer"
              >
                {avatarDataUrl ? (
                  <img src={avatarDataUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <UserRound className="mx-auto h-7 w-7 text-slate-400" />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <ImagePlus className="h-4 w-4" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingAvatarId(null);
                  setIsAvatarConfirmationOpen(false);
                  setIsAvatarPickerOpen(true);
                }}
                className="rounded border border-[#272e39] bg-[#191d24] px-2 py-0.5 text-[11px] font-medium text-teal-300 hover:bg-[#212731] cursor-pointer"
              >
                Choose avatar
              </button>
            </div>
            <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
            <div className="min-w-0 flex-1">
              <label htmlFor="player-username" className="mb-1 block text-xs font-medium text-slate-400">
                Username
              </label>
              <input
                id="player-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                maxLength={32}
                placeholder="Enter your username"
                className="w-full rounded border border-[#272e39] bg-[#101318] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-[#2a9d8f]"
              />
              <p className="mt-1 text-[11px] text-slate-500">Saved locally in your browser.</p>
            </div>
            <button
              type="submit"
              className="rounded bg-[#248277] hover:bg-[#2b9a8d] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
            >
              Save
            </button>
            {avatarError && (
              <p role="alert" className="basis-full text-xs text-[#f87171]">
                {avatarError}
              </p>
            )}
          </form>

          {/* Streak & Points Strip */}
          <section
            aria-labelledby="streak-manager-title"
            className="rounded-lg border border-[#272e39] bg-[#161a21] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <StreakFlameBadge streak={profile.currentStreak} size="md" />
                <div>
                  <h3 id="streak-manager-title" className="text-sm font-semibold text-slate-100">
                    <span id="streak-counter-value" data-testid="profile-current-streak" className="tabular-nums">
                      {profile.currentStreak}
                    </span>{' '}
                    Day Streak
                    <span className={`ml-2 text-[11px] font-medium ${getStreakTierVisual(profile.currentStreak).textColorClass}`}>
                      · {getStreakTierVisual(profile.currentStreak).label}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Longest: {profile.longestStreak} days · +4 points per active day
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenVariationUnlocks}
                className="rounded bg-[#248277] hover:bg-[#2b9a8d] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Unlock Variations ({unlockCredits} credits)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#212731] text-xs">
              <div>
                <span className="text-slate-500">Points</span>
                <div className="font-semibold text-slate-100 mt-0.5">{profile.totalPoints}</div>
              </div>
              <div>
                <span className="text-slate-500">Unlocked</span>
                <div className="font-semibold text-slate-100 mt-0.5">{profile.totalVariationsUnlocked}</div>
              </div>
              <div>
                <span className="text-slate-500">Last active</span>
                <div className="font-semibold text-slate-100 mt-0.5">
                  {profile.lastActiveDate
                    ? new Date(`${profile.lastActiveDate}T00:00:00`).toLocaleDateString([], { dateStyle: 'medium' })
                    : 'Not recorded'}
                </div>
              </div>
            </div>
          </section>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {stats.map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="rounded border border-[#272e39] bg-[#12151a] p-3"
              >
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="text-[11px]">{label}</span>
                  <Icon className="h-3.5 w-3.5 text-slate-400" />
                </div>
                <p className="text-lg font-semibold text-slate-100">{value}</p>
              </div>
            ))}
          </div>

          {/* Account Activity */}
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded border border-[#272e39] bg-[#12151a] p-3.5 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                Account Activity
              </h3>
              <p className="text-slate-400">
                Created: <span className="text-slate-100">{formatDate(profile.createdAt)}</span>
              </p>
              <p className="text-slate-400">
                Last login: <span className="text-slate-100">{formatDate(profile.lastLoginAt)}</span>
              </p>
            </div>

            <div className="rounded border border-[#272e39] bg-[#12151a] p-3.5 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                Online Record
              </h3>
              <p className="text-slate-400">
                Wins: <span className="text-slate-100 font-semibold">{profile.onlineGames.wins}</span> · Losses:{' '}
                <span className="text-slate-100 font-semibold">{profile.onlineGames.losses}</span> · Draws:{' '}
                <span className="text-slate-100 font-semibold">{profile.onlineGames.draws}</span>
              </p>
              <button
                type="button"
                onClick={onStartOnlineGame}
                className="inline-flex items-center gap-1.5 rounded border border-[#c9a66b] bg-[#191d24] hover:bg-[#248277] px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Play Online Match</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {isAvatarPickerOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="choose-chess-avatar-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded border border-[#323a46] bg-[#191d24] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="choose-chess-avatar-title" className="text-base font-semibold text-slate-100">
                  Choose a Chess Avatar
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Select one of {chessAvatars.length} profile pictures.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingAvatarId(null);
                  setIsAvatarPickerOpen(false);
                }}
                aria-label="Close avatar choices"
                className="rounded p-1.5 text-slate-400 hover:bg-[#212731] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {chessAvatars.map((avatar) => (
                <button
                  key={avatar.id}
                  type="button"
                  onClick={() => {
                    setPendingAvatarId(avatar.id);
                    setIsAvatarConfirmationOpen(false);
                  }}
                  aria-pressed={pendingAvatarId === avatar.id}
                  className={`flex flex-col items-center gap-2 rounded border p-2.5 transition-colors cursor-pointer ${
                    pendingAvatarId === avatar.id
                      ? 'border-[#2a9d8f] bg-[#212731]'
                      : 'border-[#272e39] bg-[#12151a] hover:border-[#2a9d8f]/75'
                  }`}
                >
                  <img src={getChessAvatarDataUrl(avatar.id)} alt="" className="h-14 w-14 rounded" />
                  <span className="text-center text-[11px] font-medium text-slate-200">{avatar.name}</span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-[#272e39] pt-3">
              <button
                type="button"
                onClick={() => {
                  setPendingAvatarId(null);
                  setIsAvatarPickerOpen(false);
                }}
                className="rounded border border-[#272e39] bg-[#12151a] px-3.5 py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setIsAvatarConfirmationOpen(true)}
                disabled={!pendingAvatarId}
                className="rounded bg-[#248277] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2b9a8d] disabled:opacity-40 cursor-pointer"
              >
                Continue
              </button>
            </div>
          </section>
        </div>
      )}

      {isAvatarConfirmationOpen && pendingAvatarId && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-chess-avatar-title"
            className="w-full max-w-sm rounded border border-[#323a46] bg-[#191d24] p-5 text-center shadow-2xl"
          >
            <img src={getChessAvatarDataUrl(pendingAvatarId)} alt="" className="mx-auto mb-3 h-20 w-20 rounded" />
            <h3 id="confirm-chess-avatar-title" className="text-base font-semibold text-slate-100">
              Use this avatar?
            </h3>
            <p className="mt-1.5 text-xs text-slate-400">
              Set {chessAvatars.find((avatar) => avatar.id === pendingAvatarId)?.name} as your profile picture?
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsAvatarConfirmationOpen(false)}
                className="rounded border border-[#272e39] bg-[#12151a] px-3.5 py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={confirmAvatarChoice}
                className="rounded bg-[#248277] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2b9a8d] cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
