export interface LyricLine {
  timeSec: number | null;
  text: string;
}

export interface ParsedLyrics {
  isSynced: boolean;
  lines: LyricLine[];
}

const LRC_LINE_REGEX = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;

export function parseLyrics(raw: string | undefined | null): ParsedLyrics {
  if (!raw || !raw.trim()) {
    return { isSynced: false, lines: [] };
  }

  const rawLines = raw.split(/\r?\n/);
  const synced: LyricLine[] = [];
  const plain: LyricLine[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = LRC_LINE_REGEX.exec(trimmed);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || '0';
      const frac = Number(fracRaw) / Math.pow(10, fracRaw.length);
      const timeSec = mins * 60 + secs + frac;
      const text = match[4].trim();
      if (text) {
        synced.push({ timeSec, text });
      }
    } else {
      plain.push({ timeSec: null, text: trimmed });
    }
  }

  if (synced.length > 0) {
    synced.sort((a, b) => (a.timeSec ?? 0) - (b.timeSec ?? 0));
    return { isSynced: true, lines: synced };
  }

  return { isSynced: false, lines: plain };
}
