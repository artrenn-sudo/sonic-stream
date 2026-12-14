import { useEffect, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import { Disc3, GripVertical, Play, Trash2, X } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';
import { usePlayer } from '../context/PlayerContext';
import type { RouteView } from '../types/music';
import { ClickableArtists } from './ClickableArtists';

interface QueuePanelProps {
  onNavigate: (view: RouteView) => void;
}

export function QueuePanel({ onNavigate }: QueuePanelProps) {
  const {
    currentTrack,
    recentlyPlayed,
    userQueue,
    contextQueue,
    contextLabel,
    isQueueOpen,
    queueInitialTab,
    setQueueOpen,
    playTrack,
    reorderUserQueue,
    removeFromUserQueue,
    clearUserQueue,
  } = usePlayer();

  const [activeTab, setActiveTab] = useState<'queue' | 'recent'>('queue');

  useEffect(() => {
    if (isQueueOpen) {
      setActiveTab(queueInitialTab);
    }
  }, [isQueueOpen, queueInitialTab]);

  const currentIdx = currentTrack
    ? contextQueue.findIndex((t) => t.id === currentTrack.id)
    : -1;
  const upcomingFromContext =
    currentIdx >= 0 ? contextQueue.slice(currentIdx + 1) : contextQueue;

  return (
    <AnimatePresence>
      {isQueueOpen && (
        <motion.aside
          key="queue-drawer"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="fixed right-2 top-16 bottom-22 w-80 max-w-[90vw] z-45 bg-[#181818] rounded-lg shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header with Queue / Recently played tabs */}
          <div className="px-4 pt-3 border-b border-white/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'queue'
                    ? 'text-white border-[var(--accent-color)]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                Queue
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('recent')}
                className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'recent'
                    ? 'text-white border-[var(--accent-color)]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                Recently played
              </button>
            </div>

            <button
              type="button"
              onClick={() => setQueueOpen(false)}
              title="Close Queue"
              className="w-7 h-7 mb-2 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeTab === 'recent' ? (
            <div className="flex-1 overflow-y-auto dark-scrollbar p-4 space-y-1.5">
              {recentlyPlayed.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Tracks you play will appear here.
                </p>
              ) : (
                recentlyPlayed.map((track, idx) => (
                  <button
                    key={`recent-${track.id}-${idx}`}
                    type="button"
                    onClick={() => playTrack(track, recentlyPlayed, 'Recently played')}
                    className="w-full p-2 rounded-lg hover:bg-white/10 flex items-center gap-2.5 text-left group cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-md overflow-hidden bg-[#181818] shrink-0 flex items-center justify-center">
                      {track.cover_url ? (
                        <img
                          src={resolveMediaUrl(track.cover_url)}
                          alt={track.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Disc3 className="w-4 h-4 text-neutral-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">
                        {track.title}
                      </p>
                      <ClickableArtists
                        artistText={track.artist_name || 'Artist'}
                        artistId={track.artist_id}
                        onNavigate={onNavigate}
                        className="text-[11px] text-neutral-400 truncate block"
                      />
                    </div>
                    <Play className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100 shrink-0 fill-white" />
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto dark-scrollbar p-4 space-y-6">
              {/* Section 1: Now Playing */}
              <section>
                <p className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                  Now Playing
                </p>
                {currentTrack ? (
                  <div className="p-2.5 rounded-lg bg-[#1f1f1f] flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded flex items-center justify-center text-black shrink-0"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      <Play className="w-4 h-4 fill-black ml-0.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--accent-color)' }}
                      >
                        {currentTrack.title}
                      </p>
                      <ClickableArtists
                        artistText={currentTrack.artist_name || 'Artist'}
                        artistId={currentTrack.artist_id}
                        onNavigate={onNavigate}
                        className="text-xs text-neutral-400 truncate block"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-neutral-500">No track playing</p>
                )}
              </section>

              {/* Section 2: Next in Queue (Draggable) */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                    Next in Queue
                  </p>
                  {userQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={clearUserQueue}
                      className="text-[11px] font-semibold text-neutral-400 hover:text-white cursor-pointer"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>

                {userQueue.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    Use &ldquo;Play Next&rdquo; or &ldquo;Add to Queue&rdquo; to queue songs here.
                  </p>
                ) : (
                  <Reorder.Group
                    axis="y"
                    values={userQueue}
                    onReorder={reorderUserQueue}
                    className="space-y-1"
                  >
                    {userQueue.map((track, idx) => (
                      <Reorder.Item
                        key={`${track.id}-${idx}`}
                        value={track}
                        className="p-2 rounded-md bg-[#181818] hover:bg-[#242424] flex items-center gap-2 group cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <button
                          type="button"
                          onClick={() => {
                            removeFromUserQueue(idx);
                            playTrack(track);
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="text-xs font-medium text-white truncate">
                            {track.title}
                          </p>
                          <p className="text-[11px] text-neutral-400 truncate">
                            {track.artist_name || 'Artist'}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromUserQueue(idx)}
                          title="Remove from queue"
                          className="p-1 text-neutral-500 hover:text-red-400 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </Reorder.Item>
                    ))}
                  </Reorder.Group>
                )}
              </section>

              {/* Section 3: Next from Context */}
              {upcomingFromContext.length > 0 && (
                <section>
                  <p className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2 truncate">
                    Next from {contextLabel}
                  </p>
                  <div className="space-y-1">
                    {upcomingFromContext.map((track) => (
                      <button
                        key={`ctx-${track.id}`}
                        type="button"
                        onClick={() => playTrack(track, contextQueue, contextLabel)}
                        className="w-full p-2 rounded-md hover:bg-[#1f1f1f] flex items-center gap-2.5 text-left group cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-neutral-400 group-hover:text-white shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">
                            {track.title}
                          </p>
                          <p className="text-[11px] text-neutral-400 truncate">
                            {track.artist_name || 'Artist'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
