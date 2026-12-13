import { useEffect, useRef, useState } from 'react';
import { Check, Laptop, Speaker } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

interface DevicePopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DevicePopover({ isOpen, onClose }: DevicePopoverProps) {
  const { selectedDeviceId, setAudioOutputDevice } = usePlayer();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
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

  useEffect(() => {
    if (!isOpen) return;
    setStatusNote(null);

    if (!navigator.mediaDevices?.enumerateDevices) {
      setStatusNote('Device enumeration unavailable in this browser.');
      return;
    }

    navigator.mediaDevices
      .enumerateDevices()
      .then((allDevices) => {
        const outputs = allDevices.filter((d) => d.kind === 'audiooutput');
        setDevices(outputs);
      })
      .catch(() => {
        setStatusNote('Unable to list audio output devices.');
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const activeDevice = devices.find((d) => d.deviceId === selectedDeviceId);
  const currentLabel = activeDevice?.label || 'This PC (SonicStream)';

  return (
    <div
      ref={ref}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed bottom-24 right-20 z-50 w-76 rounded-xl bg-[#242424] border border-white/10 shadow-2xl p-4 space-y-3 select-none"
    >
      <div className="flex items-center gap-2.5 pb-2 border-b border-white/10">
        <Laptop className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-color)' }} />
        <div className="min-w-0">
          <p className="text-xs font-bold text-white truncate">Current device</p>
          <p
            className="text-[11px] font-medium truncate"
            style={{ color: 'var(--accent-color)' }}
          >
            {currentLabel}
          </p>
        </div>
      </div>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
          Select a device
        </p>

        {statusNote ? (
          <p className="text-xs text-neutral-400">{statusNote}</p>
        ) : devices.length === 0 ? (
          <button
            type="button"
            onClick={() => setAudioOutputDevice('default')}
            className="w-full px-2.5 py-2 rounded-lg bg-white/5 text-left text-xs text-white flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Speaker className="w-4 h-4 text-neutral-300 shrink-0" />
              <span className="truncate">This PC (System Default)</span>
            </span>
            <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-color)' }} />
          </button>
        ) : (
          <div className="space-y-1 max-h-48 overflow-y-auto dark-scrollbar">
            {devices.map((device, idx) => {
              const isSelected =
                (selectedDeviceId || 'default') === device.deviceId ||
                (!selectedDeviceId && device.deviceId === 'default');
              const label = device.label || `Audio Output ${idx + 1}`;
              return (
                <button
                  key={`${device.deviceId}-${idx}`}
                  type="button"
                  onClick={() => setAudioOutputDevice(device.deviceId)}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-xs text-white flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Speaker className="w-4 h-4 text-neutral-300 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {isSelected && (
                    <Check
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--accent-color)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
