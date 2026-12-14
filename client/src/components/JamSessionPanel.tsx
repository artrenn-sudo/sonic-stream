import { useState } from 'react';
import { Copy, Disc3, LogOut, Play, Radio, Users, X } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';

interface JamSessionPanelProps {
  currentUserName: string;
  onShowToast: (msg: string) => void;
}

export function JamSessionPanel({
  currentUserName,
  onShowToast,
}: JamSessionPanelProps) {
  const {
    activeJam,
    setJamPanelOpen,
    startJamSession,
    joinJamSession,
    leaveJamSession,
    playTrack,
  } = usePlayer();

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCopyInvite = () => {
    if (!activeJam) return;
    const link = `http://localhost:5173/?jam=${activeJam.code}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    onShowToast(`Copied Jam invite link (Code: ${activeJam.code})`);
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    try {
      const session = await joinJamSession(clean, currentUserName);
      setJoinCodeInput('');
      onShowToast(`Joined ${session.hostName}'s Jam (${session.code})`);
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not join Jam');
    } finally {
      setBusy(false);
    }
  };

  const handleStartNew = async () => {
    setBusy(true);
    try {
      const session = await startJamSession(currentUserName, 'Live Jam');
      onShowToast(`Started Jam session ${session.code}`);
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Could not start Jam');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-4 h-4 text-[#1DB954] animate-pulse shrink-0" />
          <span className="text-sm font-bold text-white truncate">Jam Session</span>
        </div>
        <button
          type="button"
          onClick={() => setJamPanelOpen(false)}
          title="Minimize Jam panel"
          className="w-7 h-7 rounded-full hover:bg-[#1f1f1f] text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto dark-scrollbar p-4 space-y-5">
        {!activeJam ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-[#181818] p-4 text-center space-y-3">
              <Radio className="w-8 h-8 text-[#1DB954] mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-white">Listen together in real time</h3>
                <p className="text-xs text-neutral-400 mt-1">
                  Start a Jam to share a session code and synced queue across devices.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleStartNew}
                className="w-full h-9 rounded-full bg-[#1DB954] text-black text-xs font-bold hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                Start a Jam
              </button>
            </div>

            <form onSubmit={handleJoinByCode} className="rounded-lg bg-[#181818] p-4 space-y-2.5">
              <label className="block text-xs font-bold text-neutral-300">
                Join an existing Jam
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 6-digit code"
                  className="flex-1 h-9 px-3 rounded-md bg-[#121212] text-xs font-mono uppercase text-white placeholder:text-neutral-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !joinCodeInput.trim()}
                  className="px-4 h-9 rounded-full bg-white text-black text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Join
                </button>
              </div>
            </form>
          </div>
        ) : (
          <>
            {/* Live Code & Share Card */}
            <div className="rounded-lg bg-gradient-to-br from-[#1DB954]/20 via-[#181818] to-[#181818] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#1DB954]">
                  Live • {activeJam.contextTitle}
                </span>
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-black/50 text-white">
                  {activeJam.code}
                </span>
              </div>

              <p className="text-xs text-neutral-300">
                Share this link or code so friends and mobile clients can join your queue.
              </p>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="w-full h-9 rounded-full bg-[#1DB954] hover:brightness-105 text-black text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy invite link</span>
              </button>
            </div>

            {/* Active Host & Participants */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-neutral-400" />
                  <span>In this Jam ({activeJam.participants.length})</span>
                </span>
              </div>
              <div className="space-y-1.5">
                {activeJam.participants.map((p) => (
                  <div
                    key={p.id}
                    className="px-3 py-2 rounded-md bg-[#181818] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-[#1DB954]/20 text-[#1DB954] text-xs font-bold flex items-center justify-center shrink-0">
                        {p.name.slice(0, 1).toUpperCase()}
                      </div>
                      <span className="text-xs font-semibold text-white truncate">
                        {p.name}
                      </span>
                    </div>
                    {p.isHost && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#1DB954]">
                        Host
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Synced Now Playing & Shared Queue */}
            <div>
              <span className="block text-xs font-bold text-neutral-300 mb-2">
                Synced Track &amp; Queue
              </span>
              {activeJam.currentTrack ? (
                <div className="p-2.5 rounded-md bg-[#181818] flex items-center gap-2.5 mb-2">
                  <div className="w-10 h-10 rounded overflow-hidden bg-[#282828] shrink-0 flex items-center justify-center">
                    {activeJam.currentTrack.cover_url ? (
                      <img
                        src={resolveMediaUrl(activeJam.currentTrack.cover_url)}
                        alt={activeJam.currentTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3 className="w-4 h-4 text-neutral-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1DB954] truncate">
                      {activeJam.currentTrack.title}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate">
                      {activeJam.currentTrack.artist_name || 'Artist'}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-neutral-500 mb-2">No track playing yet</p>
              )}

              {activeJam.queue.length > 0 && (
                <div className="space-y-1 max-h-48 overflow-y-auto dark-scrollbar">
                  {activeJam.queue.slice(0, 8).map((qTrack, idx) => (
                    <button
                      key={`${qTrack.id}-${idx}`}
                      type="button"
                      onClick={() => playTrack(qTrack, activeJam.queue, 'Jam Queue')}
                      className="w-full px-2.5 py-1.5 rounded hover:bg-[#1f1f1f] flex items-center justify-between gap-2 text-left group cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">
                          {qTrack.title}
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          {qTrack.artist_name || 'Artist'}
                        </p>
                      </div>
                      <Play className="w-3 h-3 text-white opacity-0 group-hover:opacity-100 shrink-0 fill-white" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {activeJam && (
        <div className="p-4 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              leaveJamSession();
              onShowToast('Ended Jam session');
            }}
            className="w-full h-9 rounded-full bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>End Jam</span>
          </button>
        </div>
      )}
    </div>
  );
}
