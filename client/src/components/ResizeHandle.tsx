import { useEffect, useState } from 'react';

interface ResizeHandleProps {
  onDragDelta: (deltaX: number) => void;
}

export function ResizeHandle({ onDragDelta }: ResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isDragging) {
      return;
    }

    let lastX = 0;
    let initialized = false;

    const handleMouseMove = (event: MouseEvent) => {
      if (!initialized) {
        lastX = event.clientX;
        initialized = true;
        return;
      }
      const delta = event.clientX - lastX;
      lastX = event.clientX;
      if (delta !== 0) {
        onDragDelta(delta);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, onDragDelta]);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      onMouseDown={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      className="w-2 shrink-0 flex items-center justify-center cursor-col-resize group select-none"
    >
      <div
        className={`w-[2px] h-full rounded-full transition-colors duration-150 ${
          isDragging
            ? 'bg-[#1DB954]/80'
            : 'bg-transparent group-hover:bg-white/25'
        }`}
      />
    </div>
  );
}
