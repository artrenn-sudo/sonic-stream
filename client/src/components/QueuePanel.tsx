import { AnimatePresence, Reorder, motion } from 'framer-motion';
import { GripVertical, Play, Trash2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

export function QueuePanel() {
  const {
    currentTrack,
    userQueue,
    contextQueue,
    contextLabel,
    isQueueOpen,
    setQueueOpen,
    playTrack,
    reorderUserQueue,
    removeFromUserQueue,
    clearUserQueue,
  } = usePlayer();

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
          className="fixed right-2.5 top-16 bottom-24 w-80 max-w-[90vw] z-45 bg-[#10141F]/95 backdrop-blur-xl border border-white/[0.1] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between shrink-0">
            <h2 className="text-sm font-bold text-white">Queue</h2>
            <button
              type="button"
              onClick={() => setQueueOpen(false)}
              title="Close Queue"
              className="w-7 h-7 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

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
                    <p className="text-xs text-neutral-400 truncate">
                      {currentTrack.artist_name || 'Artist'}
                    </p>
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
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
