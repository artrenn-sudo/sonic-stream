import { useEffect, useRef, useState } from 'react';
import { Film, Image, Music, UploadCloud, X } from 'lucide-react';
import { api } from '../api/client';
import type { Track } from '../types/music';

interface UploadStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploaded: (track: Track) => void;
}

export function UploadStudioModal({
  isOpen,
  onClose,
  onUploaded,
}: UploadStudioModalProps) {
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const gifInputRef = useRef<HTMLInputElement | null>(null);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [gifFile, setGifFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [gifPreview, setGifPreview] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState('');
  const [albumTitle, setAlbumTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [lyrics, setLyrics] = useState('');

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      if (gifPreview) URL.revokeObjectURL(gifPreview);
    };
  }, [coverPreview, gifPreview]);

  if (!isOpen) return null;

  const handleAudioSelection = (file: File | undefined) => {
    if (!file) return;
    setAudioFile(file);
    setError(null);

    const stripped = file.name.replace(/\.[^/.]+$/, '');
    if (!title.trim()) {
      setTitle(stripped);
    }

    const objectUrl = URL.createObjectURL(file);
    const probe = new Audio();
    probe.src = objectUrl;
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration)) {
        setDurationSec(Math.round(probe.duration));
      }
      URL.revokeObjectURL(objectUrl);
    });
    probe.addEventListener('error', () => {
      URL.revokeObjectURL(objectUrl);
    });
  };

  const handleCoverSelection = (file: File | undefined) => {
    if (!file) return;
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleGifSelection = (file: File | undefined) => {
    if (!file) return;
    if (gifPreview) URL.revokeObjectURL(gifPreview);
    setGifFile(file);
    setGifPreview(URL.createObjectURL(file));
  };

  const resetForm = () => {
    setAudioFile(null);
    setCoverFile(null);
    setGifFile(null);
    setCoverPreview(null);
    setGifPreview(null);
    setTitle('');
    setArtistName('');
    setAlbumTitle('');
    setGenre('');
    setDurationSec(0);
    setLyrics('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      setError('Please select or drop an audio file first.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('audio', audioFile);
      if (coverFile) formData.append('cover', coverFile);
      if (gifFile) formData.append('canvas_gif', gifFile);
      formData.append('title', title.trim() || audioFile.name);
      formData.append('artist_name', artistName.trim() || 'Independent Artist');
      formData.append('album_title', albumTitle.trim());
      formData.append('genre', genre.trim());
      formData.append('duration_sec', String(durationSec));
      formData.append('lyrics', lyrics.trim());

      const { track } = await api.uploadTrack(formData);
      resetForm();
      onUploaded(track);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto dark-scrollbar rounded-2xl bg-[#181818] border border-white/10 shadow-2xl p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upload studio"
          className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center absolute right-4 top-4 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center text-black"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Upload Studio</h2>
            <p className="text-xs text-neutral-400">
              Publish MP3, WAV, FLAC, OGG, or M4A tracks to Sonic Stream
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Drag-and-drop Audio Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              handleAudioSelection(e.dataTransfer.files?.[0]);
            }}
            onClick={() => audioInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
              isDraggingOver
                ? 'border-[#1DB954] bg-[#1DB954]/10'
                : 'border-white/15 bg-[#121212] hover:border-white/30'
            }`}
          >
            <Music className="w-7 h-7 mx-auto mb-2 text-neutral-300" />
            {audioFile ? (
              <div>
                <p className="text-sm font-semibold text-white">{audioFile.name}</p>
                <p className="text-xs text-neutral-400 mt-1">
                  {(audioFile.size / (1024 * 1024)).toFixed(2)} MB
                  {durationSec > 0 ? ` • ${durationSec}s detected` : ''}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold text-white">
                  Drag &amp; drop audio file here, or click to browse
                </p>
                <p className="text-xs text-neutral-400 mt-1">
                  Supports .mp3, .wav, .flac, .ogg, .m4a (max 50 MB)
                </p>
              </div>
            )}
            <input
              ref={audioInputRef}
              type="file"
              accept=".mp3,.wav,.flac,.ogg,.m4a"
              onChange={(e) => handleAudioSelection(e.target.files?.[0])}
              className="hidden"
            />
          </div>

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Track Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Midnight Frequency"
                className="w-full h-9 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Artist
              </label>
              <input
                type="text"
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder="Velvet Horizon"
                className="w-full h-9 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Album
              </label>
              <input
                type="text"
                value={albumTitle}
                onChange={(e) => setAlbumTitle(e.target.value)}
                placeholder="Single or Album Name"
                className="w-full h-9 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">
                Genre
              </label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="Synthwave / Chill / Lo-Fi"
                className="w-full h-9 px-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none"
              />
            </div>
          </div>

          {/* Cover & Canvas GIF Pickers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="p-3 rounded-xl bg-[#121212] border border-white/15 hover:border-white/30 flex items-center gap-3 text-left cursor-pointer"
            >
              {coverPreview ? (
                <img
                  src={coverPreview}
                  alt="Cover preview"
                  className="w-12 h-12 rounded-md object-cover shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-md bg-[#242424] flex items-center justify-center shrink-0">
                  <Image className="w-5 h-5 text-neutral-400" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {coverFile ? coverFile.name : 'Cover Image (optional)'}
                </p>
                <p className="text-[11px] text-neutral-400">.jpg, .png, .webp</p>
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                onChange={(e) => handleCoverSelection(e.target.files?.[0])}
                className="hidden"
              />
            </button>

            <button
              type="button"
              onClick={() => gifInputRef.current?.click()}
              className="p-3 rounded-xl bg-[#121212] border border-white/15 hover:border-white/30 flex items-center gap-3 text-left cursor-pointer"
            >
              {gifPreview ? (
                <img
                  src={gifPreview}
                  alt="Canvas GIF preview"
                  className="w-12 h-12 rounded-md object-cover shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-md bg-[#242424] flex items-center justify-center shrink-0">
                  <Film className="w-5 h-5 text-neutral-400" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {gifFile ? gifFile.name : 'Canvas GIF (optional)'}
                </p>
                <p className="text-[11px] text-neutral-400">.gif, .webp</p>
              </div>
              <input
                ref={gifInputRef}
                type="file"
                accept=".gif,.webp"
                onChange={(e) => handleGifSelection(e.target.files?.[0])}
                className="hidden"
              />
            </button>
          </div>

          {/* Lyrics */}
          <div>
            <label className="block text-xs font-medium text-neutral-300 mb-1">
              Lyrics (optional)
            </label>
            <textarea
              rows={3}
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              placeholder="Paste lyrics or liner notes..."
              className="w-full p-3 rounded-lg bg-[#121212] border border-white/15 focus:border-white/40 text-sm text-white outline-none resize-none"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-9 rounded-full text-xs font-semibold text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-6 h-9 rounded-full text-xs font-bold text-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {uploading ? 'Uploading...' : 'Publish Track'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
