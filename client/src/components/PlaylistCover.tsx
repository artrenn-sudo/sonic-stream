import { ListMusic } from 'lucide-react';
import { resolveMediaUrl } from '../api/client';

interface PlaylistCoverProps {
  coverUrl?: string;
  previewCovers?: string[];
  alt: string;
  className?: string;
  iconClassName?: string;
}

export function PlaylistCover({
  coverUrl,
  previewCovers = [],
  alt,
  className = 'w-12 h-12 rounded-md',
  iconClassName = 'w-5 h-5 text-white/90',
}: PlaylistCoverProps) {
  const validCovers = previewCovers.filter(Boolean).slice(0, 4);

  if (validCovers.length >= 4 || (!coverUrl && validCovers.length > 1)) {
    const gridCovers =
      validCovers.length >= 4
        ? validCovers.slice(0, 4)
        : [
            validCovers[0],
            validCovers[1 % validCovers.length],
            validCovers[2 % validCovers.length],
            validCovers[3 % validCovers.length],
          ];

    return (
      <div
        className={`${className} overflow-hidden grid grid-cols-2 grid-rows-2 bg-[#181818] shrink-0`}
      >
        {gridCovers.map((src, idx) => (
          <img
            key={`${src}-${idx}`}
            src={resolveMediaUrl(src)}
            alt=""
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }

  const singleSrc = coverUrl || validCovers[0] || '';
  if (singleSrc) {
    return (
      <div className={`${className} overflow-hidden bg-[#181818] shrink-0`}>
        <img
          src={resolveMediaUrl(singleSrc)}
          alt={alt}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${className} bg-gradient-to-br from-cyan-500/80 to-slate-900 flex items-center justify-center shrink-0`}
    >
      <ListMusic className={iconClassName} />
    </div>
  );
}
