import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, SlidersVertical, Sparkles, X } from 'lucide-react';
import {
  computeCrossfadeGains,
  DEFAULT_TRANSITION_CONFIG,
  usePlayer,
} from '../context/PlayerContext';
import type {
  MixEqMode,
  MixTransitionConfig,
  MixTransitionPreset,
  MixVolumeCurve,
} from '../types/music';

interface TransitionEditorPanelProps {
  onSaved: (msg: string) => void;
}

const PRESETS: MixTransitionPreset[] = ['Auto', 'Fade', 'Rise', 'Blend'];
const VOLUME_CURVES: MixVolumeCurve[] = ['Smooth crossfade', 'Overlap', 'Hard cut'];
const EQ_MODES: MixEqMode[] = ['None', 'Center bass swap'];

export function TransitionEditorPanel({ onSaved }: TransitionEditorPanelProps) {
  const {
    editingTransition,
    setEditingTransition,
    getTransitionForPair,
    saveTransitionForPair,
    resetTransitionForPair,
  } = usePlayer();

  const [preset, setPreset] = useState<MixTransitionPreset>('Auto');
  const [durationSec, setDurationSec] = useState<number>(6);
  const [volumeCurve, setVolumeCurve] = useState<MixVolumeCurve>('Smooth crossfade');
  const [eqMode, setEqMode] = useState<MixEqMode>('None');

  useEffect(() => {
    if (!editingTransition) return;
    const existing = getTransitionForPair(
      editingTransition.fromTrack,
      editingTransition.toTrack
    );
    setPreset(existing.preset);
    setDurationSec(existing.durationSec || 6);
    setVolumeCurve(existing.volumeCurve);
    setEqMode(existing.eqMode);
  }, [editingTransition, getTransitionForPair]);

  const handleSelectPreset = (nextPreset: MixTransitionPreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'Auto') {
      setDurationSec(6);
      setVolumeCurve('Smooth crossfade');
      setEqMode('None');
    } else if (nextPreset === 'Fade') {
      setDurationSec(8);
      setVolumeCurve('Smooth crossfade');
      setEqMode('None');
    } else if (nextPreset === 'Rise') {
      setDurationSec(5);
      setVolumeCurve('Overlap');
      setEqMode('Center bass swap');
    } else if (nextPreset === 'Blend') {
      setDurationSec(10);
      setVolumeCurve('Overlap');
      setEqMode('Center bass swap');
    }
  };

  const svgPaths = useMemo(() => {
    const width = 240;
    const height = 76;
    const padY = 8;
    const usableH = height - padY * 2;
    const steps = 32;

    const outPts: string[] = [];
    const inPts: string[] = [];

    for (let i = 0; i <= steps; i++) {
      const p = i / steps;
      const [outG, inG] = computeCrossfadeGains(p, preset, volumeCurve);
      const x = (p * width).toFixed(1);
      const yOut = (padY + (1 - outG) * usableH).toFixed(1);
      const yIn = (padY + (1 - inG) * usableH).toFixed(1);
      outPts.push(`${i === 0 ? 'M' : 'L'} ${x} ${yOut}`);
      inPts.push(`${i === 0 ? 'M' : 'L'} ${x} ${yIn}`);
    }

    return {
      outPath: outPts.join(' '),
      inPath: inPts.join(' '),
    };
  }, [preset, volumeCurve]);

  if (!editingTransition) return null;

  const { pairKey, fromTrack, toTrack } = editingTransition;

  const handleSave = () => {
    const config: MixTransitionConfig = {
      preset,
      durationSec,
      volumeCurve,
      eqMode,
      isCustom: true,
    };
    saveTransitionForPair(pairKey, config);
    onSaved(`Saved custom ${durationSec}s transition`);
    setEditingTransition(null);
  };

  const handleReset = () => {
    resetTransitionForPair(pairKey);
    setPreset(DEFAULT_TRANSITION_CONFIG.preset);
    setDurationSec(DEFAULT_TRANSITION_CONFIG.durationSec);
    setVolumeCurve(DEFAULT_TRANSITION_CONFIG.volumeCurve);
    setEqMode(DEFAULT_TRANSITION_CONFIG.eqMode);
    onSaved('Reset transition to Auto');
    setEditingTransition(null);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersVertical className="w-4 h-4 text-[#1DB954] shrink-0" />
          <span className="text-sm font-bold text-white truncate">Edit transition</span>
        </div>
        <button
          type="button"
          onClick={() => setEditingTransition(null)}
          title="Close Edit Transition"
          className="w-7 h-7 rounded-full hover:bg-[#1f1f1f] text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto dark-scrollbar p-4 space-y-5">
        {/* Track Pair Summary */}
        <div className="rounded-lg bg-[#181818] p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 rounded-full bg-neutral-400 shrink-0" />
            <span className="text-neutral-300 truncate font-medium">
              Out: <strong className="text-white">{fromTrack.title}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="w-2 h-2 rounded-full bg-[#1DB954] shrink-0" />
            <span className="text-neutral-300 truncate font-medium">
              In: <strong className="text-white">{toTrack.title}</strong>
            </span>
          </div>
        </div>

        {/* Visual Crossfade Curve Preview */}
        <div className="rounded-lg bg-[#181818] p-3">
          <div className="flex items-center justify-between text-[11px] text-neutral-400 mb-2">
            <span>Crossfade curve</span>
            <span className="font-mono text-[#1DB954] font-bold">{durationSec}s</span>
          </div>
          <svg
            viewBox="0 0 240 76"
            className="w-full h-20 overflow-visible"
            aria-label="Crossfade envelope preview"
          >
            <line
              x1="120"
              y1="4"
              x2="120"
              y2="72"
              stroke="rgba(255,255,255,0.1)"
              strokeDasharray="3 3"
            />
            <path
              d={svgPaths.outPath}
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d={svgPaths.inPath}
              fill="none"
              stroke="#1DB954"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
          <div className="flex items-center justify-between text-[10px] text-neutral-500 mt-1 font-mono">
            <span>-{durationSec}s</span>
            <span>Mix point</span>
            <span>0s</span>
          </div>
        </div>

        {/* Presets */}
        <div>
          <label className="block text-xs font-bold text-neutral-300 mb-2">
            Presets
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {PRESETS.map((item) => {
              const active = preset === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleSelectPreset(item)}
                  className={`py-2 px-3 rounded-md text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1DB954] text-black'
                      : 'bg-[#181818] text-neutral-200 hover:bg-[#242424]'
                  }`}
                >
                  {item === 'Auto' && <Sparkles className="w-3 h-3" />}
                  <span>{item}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Duration Slider (2s - 12s) */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-bold text-neutral-300">Duration</span>
            <span className="font-mono font-bold text-white">{durationSec}s</span>
          </div>
          <input
            type="range"
            min={2}
            max={12}
            step={1}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
            className="w-full h-1.5 accent-[#1DB954] bg-neutral-700 rounded-full cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-neutral-500 mt-1">
            <span>2s</span>
            <span>7s</span>
            <span>12s</span>
          </div>
        </div>

        {/* Volume Curve */}
        <div>
          <label className="block text-xs font-bold text-neutral-300 mb-2">
            Volume curve
          </label>
          <div className="space-y-1.5">
            {VOLUME_CURVES.map((curve) => {
              const active = volumeCurve === curve;
              return (
                <button
                  key={curve}
                  type="button"
                  onClick={() => setVolumeCurve(curve)}
                  className={`w-full px-3 py-2 rounded-md text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#242424] text-[#1DB954]'
                      : 'bg-[#181818] text-neutral-300 hover:bg-[#222222]'
                  }`}
                >
                  <span>{curve}</span>
                  {active && <span className="w-2 h-2 rounded-full bg-[#1DB954]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* EQ Mode */}
        <div>
          <label className="block text-xs font-bold text-neutral-300 mb-2">
            EQ
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {EQ_MODES.map((mode) => {
              const active = eqMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setEqMode(mode)}
                  className={`py-2 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#242424] text-[#1DB954]'
                      : 'bg-[#181818] text-neutral-300 hover:bg-[#222222]'
                  }`}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-4 border-t border-white/10 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleReset}
          title="Reset to Auto"
          className="h-9 px-3 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Auto</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="flex-1 h-9 rounded-full bg-[#1DB954] hover:brightness-105 text-black text-xs font-bold cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
}
