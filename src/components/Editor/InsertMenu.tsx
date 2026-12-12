import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FilePlus2, ListPlus } from 'lucide-react';
import { AudioSource } from '../../types';
import { SongSwatch } from './SourceBar';

interface InsertMenuProps {
  /** Songs that can be inserted (every open song except the one on screen). */
  songs: AudioSource[];
  atLabel: string;
  disabled?: boolean;
  onInsert: (sourceId: string) => void;
  /** Pick a new file and insert it straight away. */
  onInsertNewFile: () => void;
}

/** "Insert song here": puts a whole song at the playhead, splitting the clip under it. */
export const InsertMenu: React.FC<InsertMenuProps> = ({ songs, atLabel, disabled, onInsert, onInsertNewFile }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const choose = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={rootRef} className="relative">
      <button type="button" className="btn" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <ListPlus className="h-4 w-4" aria-hidden="true" /> Insert song here
        <ChevronDown className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={`Insert a song at ${atLabel}`} className="absolute left-0 z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] border border-line-strong bg-surface py-1 rounded-cut">
          <p className="eyebrow px-3 pb-1 pt-1.5">Insert at {atLabel}</p>
          {songs.map((s) => (
            <button key={s.id} type="button" role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-sunk" onClick={() => choose(() => onInsert(s.id))}>
              <SongSwatch colorIndex={s.colorIndex} />
              <span className="min-w-0 flex-1 truncate">{s.details.name}</span>
              <span className="font-mono text-[11px] text-ink-3">{s.details.formattedDuration}</span>
            </button>
          ))}
          <button type="button" role="menuitem" className="flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left text-sm text-ink hover:bg-sunk" onClick={() => choose(onInsertNewFile)}>
            <FilePlus2 className="h-3.5 w-3.5 text-ink-2" aria-hidden="true" /> Another file from this device…
          </button>
        </div>
      )}
    </div>
  );
};
