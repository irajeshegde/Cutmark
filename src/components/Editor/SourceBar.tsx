import React, { useRef } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { AudioSource } from '../../types';
import { MAX_SOURCES, songColor } from '../../lib/merge';
import { SUPPORTED_AUDIO_EXTENSIONS } from '../../utils/constants';

interface SourceBarProps {
  sources: AudioSource[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Omit to hide "Add song" (Find Timestamp and Equal Split only switch songs). */
  onAddFile?: (file: File) => void;
  /** Omit to hide the remove buttons. */
  onRemove?: (id: string) => void;
  /** Ids of songs that clips use: they cannot be removed. */
  inUse?: Set<string>;
  adding?: boolean;
  error?: string | null;
  disabled?: boolean;
}

export const SongSwatch: React.FC<{ colorIndex: number; className?: string }> = ({ colorIndex, className = 'h-2.5 w-2.5' }) => (
  <span aria-hidden="true" className={`inline-block shrink-0 rounded-[2px] ${className}`} style={{ background: songColor(colorIndex) }} />
);

/** Opens extra songs and switches which one the waveform shows. */
export const SourceBar: React.FC<SourceBarProps> = ({ sources, activeId, onSelect, onAddFile, onRemove, inUse, adding, error, disabled }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const full = sources.length >= MAX_SOURCES;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Songs">
        <span className="eyebrow mr-1">Songs</span>
        {sources.map((s, i) => {
          const active = s.id === activeId;
          const removable = !!onRemove && sources.length > 1 && !inUse?.has(s.id);
          return (
            <span
              key={s.id}
              className={`inline-flex max-w-full items-stretch border rounded-cut ${active ? 'border-ink bg-surface' : 'border-line-strong'}`}
            >
              <button
                type="button"
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onSelect(s.id)}
                className="flex min-h-9 pointer-coarse:min-h-11 min-w-0 items-center gap-2 px-2.5 text-left text-sm text-ink disabled:opacity-60"
                title={s.details.name}
              >
                <SongSwatch colorIndex={s.colorIndex} />
                <span className="font-mono text-[11px] text-ink-3">{String.fromCharCode(65 + i)}</span>
                <span className={`max-w-[12rem] truncate ${active ? 'font-medium' : ''}`}>{s.details.name}</span>
                <span className="font-mono text-[11px] text-ink-3">{s.details.formattedDuration}</span>
              </button>
              {removable && (
                <button
                  type="button"
                  className="btn btn-quiet btn-icon min-h-9 pointer-coarse:min-h-11 border-l border-line"
                  onClick={() => onRemove(s.id)}
                  disabled={disabled}
                  aria-label={`Close ${s.details.name}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </span>
          );
        })}

        {onAddFile && (
          <>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => inputRef.current?.click()}
              disabled={disabled || adding || full}
              title={full ? `Up to ${MAX_SOURCES} songs at once` : undefined}
            >
              {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              {adding ? 'Opening…' : 'Add song'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={`audio/*,${SUPPORTED_AUDIO_EXTENSIONS.map((e) => `.${e}`).join(',')}`}
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose a song to add"
              data-testid="add-song-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onAddFile(file);
              }}
            />
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="border border-accent bg-accent-wash px-3 py-2 text-sm text-ink rounded-cut">
          {error}
        </p>
      )}
    </div>
  );
};
