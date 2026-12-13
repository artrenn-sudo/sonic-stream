import { useEffect, useRef, useState } from 'react';
import { resolveMediaUrl } from '../api/client';

interface WaveformCanvasProps {
  fileUrl: string;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
}

const BAR_COUNT = 92;

function createFallbackBars(seedText: string): number[] {
  let seed = 0;
  for (let i = 0; i < seedText.length; i++) {
    seed = (seed * 31 + seedText.charCodeAt(i)) % 10000;
  }
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const val =
      0.42 +
      0.32 * Math.sin(i * 0.28 + seed * 0.01) +
      0.18 * Math.cos(i * 0.71 + seed * 0.02);
    return Math.max(0.14, Math.min(1, val));
  });
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function WaveformCanvas({
  fileUrl,
  currentTime,
  duration,
  onSeek,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bars, setBars] = useState<number[]>(() => createFallbackBars(fileUrl));
  const [hoverInfo, setHoverInfo] = useState<{ x: number; ratio: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBars(createFallbackBars(fileUrl));

    if (!fileUrl) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const audioCtx = new AudioCtx();
    const url = resolveMediaUrl(fileUrl);

    fetch(url, { mode: 'cors' })
      .then((res) => {
        if (!res.ok) throw new Error('Audio fetch failed');
        return res.arrayBuffer();
      })
      .then((buffer) => audioCtx.decodeAudioData(buffer))
      .then((decoded) => {
        if (cancelled) return;
        const channel = decoded.getChannelData(0);
        const step = Math.max(1, Math.floor(channel.length / BAR_COUNT));
        const rawPeaks: number[] = [];
        let maxPeak = 0;

        for (let i = 0; i < BAR_COUNT; i++) {
          const start = i * step;
          const end = Math.min(channel.length, start + step);
          let peak = 0;
          for (let j = start; j < end; j++) {
            const abs = Math.abs(channel[j]);
            if (abs > peak) peak = abs;
          }
          rawPeaks.push(peak);
          if (peak > maxPeak) maxPeak = peak;
        }

        if (maxPeak > 0.001) {
          setBars(rawPeaks.map((p) => Math.max(0.12, Math.min(1, p / maxPeak))));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBars(createFallbackBars(fileUrl));
        }
      })
      .finally(() => {
        audioCtx.close().catch(() => {});
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const accent =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--accent-color')
        .trim() || '#1DB954';

    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    const slotWidth = width / bars.length;
    const barWidth = Math.max(2, slotWidth * 0.58);
    const centerY = height / 2;

    bars.forEach((amp, idx) => {
      const barRatio = idx / bars.length;
      const barH = Math.max(4, amp * (height - 10));
      const x = idx * slotWidth + (slotWidth - barWidth) / 2;
      const y = centerY - barH / 2;

      if (barRatio <= progress && progress > 0) {
        ctx.fillStyle = accent;
      } else if (hoverInfo && barRatio <= hoverInfo.ratio) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      } else {
        ctx.fillStyle = '#3A3A3A';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
      ctx.fill();
    });

    ctx.restore();
  }, [bars, currentTime, duration, hoverInfo]);

  const computeRatio = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  return (
    <div className="relative w-full select-none">
      {hoverInfo && duration > 0 && (
        <div
          style={{ left: hoverInfo.x }}
          className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black/85 border border-white/15 text-[11px] font-medium text-white tabular-nums pointer-events-none"
        >
          {formatTime(hoverInfo.ratio * duration)}
        </div>
      )}

      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHoverInfo({
            x: e.clientX - rect.left,
            ratio: computeRatio(e.clientX),
          });
        }}
        onMouseLeave={() => setHoverInfo(null)}
        onClick={(e) => {
          const ratio = computeRatio(e.clientX);
          if (duration > 0) {
            onSeek(ratio * duration);
          }
        }}
        className="w-full h-24 cursor-pointer block"
      />
    </div>
  );
}
