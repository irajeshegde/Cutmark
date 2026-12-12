import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Crop, Loader2, Pause, Play, Square, Trash2, Undo2 } from 'lucide-react';
import { AudioSource, EditorClip } from '../../types';
import { sequenceOffsets, totalDuration } from '../../lib/clipOps';
import { songColor } from '../../lib/merge';
import { formatHumanDuration, formatPreciseTime } from '../../utils/formatters';
import { SequencePlayback } from '../../hooks/useSequencePlayer';
import { ClipTimeInput, GainStepper } from './ClipFields';
import { SongSwatch } from './SourceBar';

interface TimelineProps {
  clips: EditorClip[];
  sources: AudioSource[];
  playback: SequencePlayback;
  onPlayAll: () => void;
  onPlayClip: (clip: EditorClip) => void;
  onStop: () => void;
  onRetime: (id: string, which: 'start' | 'end', raw: string) => void;
  onGainChange: (id: string, db: number) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: 'up' | 'down') => void;
  onReorder: (from: number, to: number) => void;
  onEditOnWaveform: (clip: EditorClip) => void;
  editingClipId: string | null;
  onUndo: () => void;
  canUndo: boolean;
}

const iconBtn = 'btn btn-quiet btn-icon';

/**
 * The finished track, left to right: one block per clip (width = length,
 * colour = song) above an editable row per clip. Blocks drag to reorder;
 * rows edit times and gain in place.
 */
export const Timeline: React.FC<TimelineProps> = ({
  clips,
  sources,
  playback,
  onPlayAll,
  onPlayClip,
  onStop,
  onRetime,
  onGainChange,
  onRemove,
  onMove,
  onReorder,
  onEditOnWaveform,
  editingClipId,
  onUndo,
  canUndo,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  const locked = editingClipId !== null;
  const multiSong = sources.length > 1;
  const songOf = (clip: EditorClip) => sources.find((s) => s.id === clip.sourceId);
  const letterOf = (clip: EditorClip) => String.fromCharCode(65 + Math.max(0, sources.findIndex((s) => s.id === clip.sourceId)));
  const offsets = sequenceOffsets(clips);
  const total = totalDuration(clips);
  const playingAll = playback.key === 'all';

  const select = (id: string) => {
    setSelectedId(id);
    rowRefs.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <section className="panel" aria-labelledby="timeline-title">
      <div className="panel-head flex-wrap">
        <h3 id="timeline-title" className="text-sm font-semibold text-ink">
          Timeline <span className="ml-1 font-mono text-xs font-normal text-ink-3">{clips.length}</span>
        </h3>
        <div className="flex items-center gap-1.5">
          <span className="mr-1 font-mono text-xs tabular-nums text-ink-3" aria-label="Timeline position">
            {playingAll ? formatPreciseTime(playback.positionSec) : '00:00.000'} / {formatPreciseTime(total)}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ink"
            onClick={playingAll ? onStop : onPlayAll}
            disabled={clips.length === 0 || locked}
          >
            {playingAll && playback.loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : playingAll ? (
              <Square className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {playingAll ? 'Stop' : 'Play all'}
          </button>
          <button type="button" onClick={onUndo} disabled={!canUndo || locked} className="btn btn-sm btn-quiet">
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Undo
          </button>
        </div>
      </div>

      {playback.error && (
        <p role="alert" className="border-b border-line bg-accent-wash px-4 py-2 text-sm text-ink">{playback.error}</p>
      )}

      {clips.length === 0 ? (
        <div className="px-4 py-8 text-center text-sm text-ink-3">
          <div className="mx-auto mb-4 h-12 max-w-md border border-dashed border-line-strong bg-sunk rounded-cut" aria-hidden="true" />
          Empty. Select a part of the waveform and press <strong className="font-medium text-ink-2">Keep selection</strong>, or
          use <strong className="font-medium text-ink-2">Delete selection</strong> to keep everything else.
        </div>
      ) : (
        <>
          {/* the strip: proportional blocks; drag to reorder */}
          <div className="border-b border-line bg-sunk px-4 py-3">
            <div className="flex h-16 w-full gap-px overflow-x-auto" role="list" aria-label="Clips in order">
              {clips.map((clip, i) => {
                const dur = Math.max(0, clip.endSec - clip.startSec);
                const song = songOf(clip);
                const color = songColor(song?.colorIndex ?? 0);
                const selected = selectedId === clip.id || editingClipId === clip.id;
                const current = playback.clipId === clip.id && playback.key !== null;
                const within = playingAll && current ? (playback.positionSec - offsets[i]) / (dur || 1) : null;
                return (
                  <div
                    key={clip.id}
                    role="listitem"
                    draggable={!locked}
                    onDragStart={(e) => {
                      setDragFrom(i);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(i));
                    }}
                    onDragOver={(e) => {
                      if (dragFrom === null) return;
                      e.preventDefault();
                      setDropAt(i);
                    }}
                    onDragLeave={() => setDropAt((d) => (d === i ? null : d))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragFrom !== null) onReorder(dragFrom, i);
                      setDragFrom(null);
                      setDropAt(null);
                    }}
                    onDragEnd={() => {
                      setDragFrom(null);
                      setDropAt(null);
                    }}
                    onClick={() => select(clip.id)}
                    title={`${String(i + 1).padStart(2, '0')} · ${song?.details.name ?? ''} · ${formatPreciseTime(clip.startSec)} to ${formatPreciseTime(clip.endSec)}`}
                    className={`relative flex min-w-12 cursor-grab flex-col justify-between overflow-hidden rounded-[2px] border-l-[3px] px-1.5 py-1 select-none active:cursor-grabbing ${
                      selected ? 'outline-2 -outline-offset-2 outline-ink' : ''
                    } ${dropAt === i && dragFrom !== i ? 'ring-2 ring-accent' : ''} ${dragFrom === i ? 'opacity-50' : ''}`}
                    style={{ flexGrow: dur, flexBasis: 0, borderLeftColor: color, background: `color-mix(in srgb, ${color} 18%, var(--surface))` }}
                  >
                    <span className="flex items-center gap-1 font-mono text-[10px] leading-none text-ink">
                      <span className="font-semibold">{String(i + 1).padStart(2, '0')}</span>
                      {multiSong && <span className="text-ink-3">{letterOf(clip)}</span>}
                    </span>
                    {/* a tiny waveform-ish texture so blocks read as audio */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1.5 top-1/2 h-5 -translate-y-1/2 opacity-40"
                      style={{ background: `repeating-linear-gradient(90deg, ${color} 0 1px, transparent 1px 3px)`, maskImage: 'linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)' }}
                    />
                    <span className="truncate font-mono text-[10px] leading-none text-ink-2">{formatHumanDuration(dur)}</span>
                    {within !== null && (
                      <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-accent" style={{ left: `${Math.min(100, Math.max(0, within * 100))}%` }} />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-3" aria-hidden="true">
              <span>00:00</span>
              <span className="hidden sm:inline">Drag blocks to reorder</span>
              <span>{formatPreciseTime(total)}</span>
            </div>
          </div>

          {/* one editable row per clip */}
          <ol className="divide-y divide-line">
            {clips.map((clip, index) => {
              const n = index + 1;
              const editing = editingClipId === clip.id;
              const song = songOf(clip);
              const playingThis = playback.key === clip.id;
              const selected = selectedId === clip.id;
              return (
                <li
                  key={clip.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(clip.id, el);
                    else rowRefs.current.delete(clip.id);
                  }}
                  onFocusCapture={() => setSelectedId(clip.id)}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4 ${editing ? 'bg-accent-wash' : selected ? 'bg-sunk' : ''}`}
                >
                  <span className="flex w-12 shrink-0 items-center gap-1.5 font-mono text-xs text-ink-3">
                    <SongSwatch colorIndex={song?.colorIndex ?? 0} className="h-3 w-1" />
                    {String(n).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    className={`${iconBtn} ${playingThis ? 'text-accent-text' : ''}`}
                    onClick={() => (playingThis ? onStop() : onPlayClip(clip))}
                    disabled={locked}
                    aria-label={`${playingThis ? 'Stop' : 'Play'} clip ${n}`}
                  >
                    {playingThis && playback.loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : playingThis ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <span className="flex items-center gap-1.5">
                    <ClipTimeInput valueSec={clip.startSec} label={`Start of clip ${n}`} disabled={locked} onCommit={(raw) => onRetime(clip.id, 'start', raw)} />
                    <span className="text-xs text-ink-3" aria-hidden="true">to</span>
                    <ClipTimeInput valueSec={clip.endSec} label={`End of clip ${n}`} disabled={locked} onCommit={(raw) => onRetime(clip.id, 'end', raw)} />
                  </span>

                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-3">
                    {formatHumanDuration(clip.endSec - clip.startSec)}
                    {multiSong && song && <span className="hidden md:inline"> · {song.details.name}</span>}
                    {editing && <span className="ml-2 text-accent-text">editing on waveform</span>}
                  </span>

                  <GainStepper valueDb={clip.gainDb} label={`Gain for clip ${n}`} disabled={locked} onChange={(db) => onGainChange(clip.id, db)} />

                  <span className="flex shrink-0 items-center">
                    <button type="button" className={iconBtn} onClick={() => onEditOnWaveform(clip)} disabled={locked} aria-label={`Re-trim clip ${n} on the waveform`} title="Re-trim on the waveform">
                      <Crop className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className={iconBtn} onClick={() => onMove(clip.id, 'up')} disabled={locked || index === 0} aria-label={`Move clip ${n} earlier`}>
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className={iconBtn} onClick={() => onMove(clip.id, 'down')} disabled={locked || index === clips.length - 1} aria-label={`Move clip ${n} later`}>
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className={`${iconBtn} btn-danger`} onClick={() => onRemove(clip.id)} disabled={locked} aria-label={`Remove clip ${n}`}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
};
