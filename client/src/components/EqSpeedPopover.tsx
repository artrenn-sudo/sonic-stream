import { useEffect, useRef } from 'react';
import { Gauge, Sliders } from 'lucide-react';
import { EQ_BANDS, EQ_PRESETS, usePlayer } from '../context/PlayerContext';

interface EqSpeedPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorClassName?: string;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function EqSpeedPopover({
  isOpen,
  onClose,
  anchorClassName = 'bottom-12 right-0',
}: EqSpeedPopoverProps) {
  const {
    eqGains,
    eqPreset,
    playbackRate,
    setEqBand,
    applyEqPreset,
    setPlaybackRate,
  } = usePlayer();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={ref}
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute ${anchorClassName} z-50 w-80 rounded-xl bg-[#242424] border border-white/10 shadow-2xl p-4 space-y-4 select-none`}
    >
      {/* EQ Header + Presets */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} />
            <span>5-Band Equalizer</span>
          </span>
          <span className="text-[11px] text-neutral-400">{eqPreset}</span>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {Object.keys(EQ_PRESETS).map((name) => {
            const active = eqPreset === name;
            return (
              <button
                key={name}
                type="button"
                onClick={() => applyEqPreset(name)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-black'
                    : 'bg-[#181818] text-neutral-300 hover:bg-[#303030]'
                }`}
                style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {name}
              </button>
            );
          })}
        </div>

        {/* 5 Vertical Sliders */}
        <div className="grid grid-cols-5 gap-2 pt-1">
          {EQ_BANDS.map((band, idx) => (
            <div key={band.freq} className="flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-mono text-neutral-300 tabular-nums">
                {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}dB
              </span>
              <div className="h-24 flex items-center justify-center">
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={eqGains[idx]}
                  onChange={(e) => setEqBand(idx, Number(e.target.value))}
                  aria-label={`${band.label} gain`}
                  className="w-20 h-1 -rotate-90 accent-[var(--accent-color)] bg-neutral-700 rounded-full cursor-pointer"
                />
              </div>
              <span className="text-[10px] font-mono text-neutral-400">{band.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="h-px bg-white/10" />

      {/* Playback Speed */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--accent-color)' }} />
            <span>Playback Speed</span>
          </span>
          <span className="text-[11px] font-mono text-neutral-400 tabular-nums">
            {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
          </span>
        </div>

        <div className="grid grid-cols-6 gap-1">
          {SPEED_OPTIONS.map((rate) => {
            const active = Math.abs(playbackRate - rate) < 0.01;
            return (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`py-1 rounded text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'text-black'
                    : 'bg-[#181818] text-neutral-300 hover:bg-[#303030]'
                }`}
                style={active ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {rate}x
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
