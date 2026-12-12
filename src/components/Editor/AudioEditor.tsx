import React, { useCallback, useRef, useState } from 'react';
import { Check, Download, ListEnd, Maximize2, Minimize2, Scissors, SplitSquareHorizontal, Trash2, X } from 'lucide-react';
import { Waveform } from './Waveform';
import { Transport } from './Transport';
import { SelectionControls } from './SelectionControls';
import { ClipList } from './ClipList';
import { TimestampImport } from './TimestampImport';
import { SongSwatch, SourceBar } from './SourceBar';
import { InsertMenu } from './InsertMenu';
import { SpoilPanel } from '../SpoilPanel';
import { FileHeader } from '../FileHeader';
import { ProcessingView } from '../ProcessingView';
import { ResultView } from '../ResultView';
import { AudioSource, EditorClip, SpoilSettings } from '../../types';
import { DEFAULT_GAIN_DB, MAX_GAIN_DB, MIN_GAIN_DB } from '../../utils/constants';
import { parseTimestampRanges } from '../../utils/parseTimestamps';
import { exportClips } from '../../services/audioEditorService';
import { packageOutputs } from '../../lib/outputs';
import { isSpoilActive } from '../../lib/spoil';
import { clipsFromRanges, insertAt, makeClip, moveClip, splitClipAt, subtractRange, totalDuration } from '../../lib/clipOps';
import { exportBaseName, formatChoices, outputExtension, usedSources } from '../../lib/merge';
import { formatPreciseTime } from '../../utils/formatters';
import { relabel, useClipHistory } from '../../hooks/useClipHistory';
import { useFullscreen } from '../../hooks/useFullscreen';
import { useRenderJob } from '../../hooks/useRenderJob';
import { useSeekShortcuts } from '../../hooks/useSeekShortcuts';
import { useSpoilPreview } from '../../hooks/useSpoilPreview';
import { useWaveformSession } from '../../hooks/useWaveformSession';

/** Editor state lives in the workspace so it survives switching tabs. */
export interface EditorSession {
  history: ReturnType<typeof useClipHistory>;
  spoil: SpoilSettings;
  setSpoil: (s: SpoilSettings) => void;
  joinIntoOne: boolean;
  setJoinIntoOne: (join: boolean) => void;
  /** Output format chosen for a merge; null = the first song's own format. */
  format: string | null;
  setFormat: (ext: string | null) => void;
  sources: AudioSource[];
  activeSource: AudioSource;
  setActiveSourceId: (id: string) => void;
  addSource: (file: File) => Promise<AudioSource>;
  removeSource: (id: string) => void;
}

interface AudioEditorProps {
  onReset: () => void;
  session: EditorSession;
}

export const AudioEditor: React.FC<AudioEditorProps> = ({ onReset, session: editor }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const { isFullscreen, toggleFullscreen, supported: fullscreenSupported } = useFullscreen(rootRef);

  const { spoil, setSpoil, joinIntoOne, setJoinIntoOne, history, sources, activeSource, format, setFormat } = editor;
  const fileDetails = activeSource.details;
  const activeId = activeSource.id;
  const [gainDb, setGainDb] = useState(DEFAULT_GAIN_DB);
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  /** A song just opened with "Add song": offer what to do with it. */
  const [justAdded, setJustAdded] = useState<{ source: AudioSource; fromId: string; atSec: number } | null>(null);
  const insertFileRef = useRef<HTMLInputElement>(null);
  /** Runs once the next song's waveform is ready (preview or re-trim a clip of another song). */
  const pendingRef = useRef<((fitPxPerSec: number) => void) | null>(null);

  const { clips } = history;
  const { job, run, cancel, reset: resetJob } = useRenderJob();

  const preview = useSpoilPreview(spoil, gainDb);
  const session = useWaveformSession(preview.attach);
  const { waveformRef, durationSec, currentTimeSec, region } = session;

  const handleReady = useCallback(
    (duration: number, fitPxPerSec: number, media: HTMLMediaElement) => {
      session.waveformProps.onReady(duration, fitPxPerSec, media);
      const pending = pendingRef.current;
      pendingRef.current = null;
      pending?.(fitPxPerSec);
    },
    [session.waveformProps]
  );

  /** Show another song on the waveform, then run `then` once it is drawn. */
  const openSource = (id: string, then?: (fitPxPerSec: number) => void) => {
    if (id === activeId) {
      then?.(session.zoomPxPerSec);
      return;
    }
    waveformRef.current?.pause();
    session.stopPreview();
    session.waveformProps.onRegionChange(null);
    pendingRef.current = then ?? null;
    editor.setActiveSourceId(id);
  };

  const sourceById = (id: string) => sources.find((s) => s.id === id);
  const wholeSong = (s: AudioSource) => makeClip(0, s.details.durationSeconds, 0, s.id);
  /** The clips to edit, with the song on screen added whole if no clip uses it yet. */
  const withActive = (prev: EditorClip[]) =>
    prev.some((c) => c.sourceId === activeId) || durationSec <= 0 ? prev : [...prev, makeClip(0, durationSec, 0, activeId)];

  const editingClip = clips.find((c) => c.id === editingClipId) ?? null;
  const spoilActive = isSpoilActive(spoil);

  useSeekShortcuts(session.togglePlay, session.step);

  // ---- clip actions ----

  const keepSelection = () => {
    if (!region) return;
    history.commit((prev) => relabel([...prev, makeClip(region.start, region.end, gainDb, activeId)]));
    session.clearRegion();
  };

  const deleteSelection = () => {
    if (!region || durationSec <= 0) return;
    history.commit((prev) => {
      const next = subtractRange(withActive(prev), region.start, region.end, activeId);
      return next.length === 0 ? prev : relabel(next);
    });
    setJoinIntoOne(true);
    session.clearRegion();
  };

  const splitAtPlayhead = () => {
    if (durationSec <= 0) return;
    history.commit((prev) => {
      const base = withActive(prev);
      const next = splitClipAt(base, currentTimeSec, activeId);
      return next === base ? prev : relabel(next);
    });
  };

  /** Put a whole song at `atSec` of song `fromId` (the clip there is split around it). */
  const insertSong = (song: AudioSource, fromId: string, atSec: number) => {
    const from = sourceById(fromId);
    if (!from) return;
    history.commit((prev) => {
      const base = prev.some((c) => c.sourceId === fromId) ? prev : [...prev, wholeSong(from)];
      return relabel(insertAt(base, fromId, atSec, [wholeSong(song)]));
    });
    setJoinIntoOne(true);
    setJustAdded(null);
  };

  const appendSong = (song: AudioSource) => {
    history.commit((prev) => {
      // Starting a merge with nothing kept yet: the song on screen goes first, whole.
      const base = prev.length > 0 ? prev : [wholeSong(activeSource)];
      return relabel([...base, wholeSong(song)]);
    });
    setJoinIntoOne(true);
    setJustAdded(null);
  };

  const openFile = async (file: File): Promise<AudioSource | null> => {
    setAdding(true);
    setAddError(null);
    try {
      return await editor.addSource(file);
    } catch (err) {
      setAddError((err as Error).message);
      return null;
    } finally {
      setAdding(false);
    }
  };

  const addSongFile = async (file: File) => {
    const fromId = activeId;
    const atSec = currentTimeSec;
    const song = await openFile(file);
    if (song) setJustAdded({ source: song, fromId, atSec });
  };

  const insertNewFile = async (file: File) => {
    const fromId = activeId;
    const atSec = currentTimeSec;
    const song = await openFile(file);
    if (song) insertSong(song, fromId, atSec);
  };

  const selectSource = (id: string) => {
    setJustAdded(null);
    openSource(id);
  };

  const importTimestamps = (text: string) => {
    const imported = clipsFromRanges(parseTimestampRanges(text), durationSec, activeId);
    if (imported.length === 0) return;
    history.commit((prev) => relabel([...prev, ...imported]));
  };

  const removeClip = (id: string) => history.commit((prev) => relabel(prev.filter((c) => c.id !== id)));
  const moveClipBy = (id: string, direction: 'up' | 'down') =>
    history.commit((prev) => {
      const next = moveClip(prev, id, direction);
      return next === prev ? prev : relabel(next);
    });
  const setClipGain = (id: string, db: number) => history.patch((prev) => prev.map((c) => (c.id === id ? { ...c, gainDb: db } : c)));

  const previewClip = (clip: EditorClip) => {
    setGainDb(clip.gainDb);
    openSource(clip.sourceId, () => session.previewRange(clip.id, clip.startSec, clip.endSec));
  };

  const editClip = (clip: EditorClip) => {
    session.stopPreview();
    setEditingClipId(clip.id);
    setGainDb(clip.gainDb);
    openSource(clip.sourceId, (zoom) => {
      waveformRef.current?.setRegionTimes(clip.startSec, clip.endSec);
      if (zoom < 100) session.setZoom(140);
    });
  };

  const saveEdit = () => {
    if (!editingClipId || !region) return;
    history.commit((prev) => prev.map((c) => (c.id === editingClipId ? { ...c, startSec: region.start, endSec: region.end, gainDb } : c)));
    setEditingClipId(null);
    session.clearRegion();
  };

  const cancelEdit = () => {
    setEditingClipId(null);
    session.clearRegion();
  };

  // ---- export ----

  const songsInClips = usedSources(sources, clips);
  const merging = songsInClips.length > 1;
  const outExt = outputExtension(sources, clips, merging ? format : null);

  const handleExport = () => {
    if (clips.length === 0) return;
    waveformRef.current?.pause();
    const join = joinIntoOne && clips.length > 1;
    void run(async ({ signal, report }) => {
      const rendered = await exportClips(
        sources,
        clips,
        { joinIntoOne: join, spoil, extension: merging ? format : null },
        (percent, _i, _n, message) => report(percent, message),
        signal
      );
      report(94, rendered.length > 1 ? 'Packing the ZIP…' : 'Naming the file…');
      return packageOutputs(
        rendered,
        { sourceName: exportBaseName(sources, clips, outExt), spoilt: spoilActive },
        (zipPct) => report(94 + zipPct * 0.05, 'Packing the ZIP…')
      );
    });
  };

  const outputCount = joinIntoOne && clips.length > 1 ? 1 : clips.length;
  const exportLabel = outputCount === 0 ? 'Export' : outputCount === 1 ? 'Export 1 file' : `Export ${outputCount} files (ZIP)`;
  const showJob = job.status !== 'idle';

  // What to do next, in plain words.
  const hint = editingClip
    ? 'Adjust the selection, then save the change.'
    : region
      ? 'Keep selection saves it as a clip. Delete selection removes it from the track.'
      : clips.length === 0
        ? 'Drag across the waveform to select a part, or paste timestamps below. To merge, press Add song.'
        : 'Add more clips, or export when you are done.';
  const otherSongs = sources.filter((s) => s.id !== activeId);
  const inUse = new Set(clips.map((c) => c.sourceId));
  const fromName = justAdded ? sourceById(justAdded.fromId)?.details.name : '';

  return (
    <div
      ref={rootRef}
      className={isFullscreen ? 'h-screen w-screen overflow-y-auto bg-paper' : 'space-y-5'}
    >
      {showJob && (
        <div className={isFullscreen ? 'mx-auto max-w-3xl p-4' : ''}>
          {job.status === 'done' && job.bundle ? (
            <ResultView bundle={job.bundle} onBack={resetJob} onStartOver={onReset} />
          ) : (
            <ProcessingView job={job} filename={merging ? `${songsInClips.length} songs` : (songsInClips[0] ?? activeSource).details.name} onCancel={cancel} onBack={resetJob} />
          )}
        </div>
      )}

      {/* The editor stays mounted (hidden) during export so clips and the waveform survive. */}
      <div hidden={showJob} className={isFullscreen ? 'mx-auto max-w-3xl space-y-5 p-4' : 'space-y-5'}>
        <div className="panel">
          <FileHeader fileDetails={fileDetails} onReset={onReset} showsWaveform resetLabel={sources.length > 1 ? 'Start over' : undefined} />

          <div className="panel-body space-y-4">
            <SourceBar
              sources={sources}
              activeId={activeId}
              onSelect={selectSource}
              onAddFile={(f) => void addSongFile(f)}
              onRemove={editor.removeSource}
              inUse={inUse}
              adding={adding}
              error={addError}
              disabled={editingClipId !== null}
            />

            {justAdded && (
              <div className="flex flex-wrap items-center gap-2 border border-line-strong bg-sunk px-3 py-2.5 text-sm text-ink rounded-cut" role="status">
                <SongSwatch colorIndex={justAdded.source.colorIndex} />
                <span className="min-w-0 flex-1">
                  <strong className="font-medium">{justAdded.source.details.name}</strong> is open. What should it do?
                </span>
                <span className="flex flex-wrap gap-2">
                  {justAdded.fromId !== justAdded.source.id && (
                    <button type="button" className="btn btn-sm" onClick={() => insertSong(justAdded.source, justAdded.fromId, justAdded.atSec)}>
                      Insert at {formatPreciseTime(justAdded.atSec)} of {fromName}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={() => appendSong(justAdded.source)}>
                    <ListEnd className="h-3.5 w-3.5" aria-hidden="true" /> Add to the end
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => selectSource(justAdded.source.id)}>
                    Open it to pick a part
                  </button>
                  <button type="button" className="btn btn-sm btn-quiet btn-icon" onClick={() => setJustAdded(null)} aria-label="Dismiss">
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="min-h-5 text-sm text-ink-2" role="status">{hint}</p>
              {fullscreenSupported && (
                <button type="button" className="btn btn-sm hidden sm:inline-flex" onClick={toggleFullscreen}>
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                </button>
              )}
            </div>

            {session.loadError && (
              <p role="alert" className="border border-accent bg-accent-wash px-3 py-2 text-sm text-ink rounded-cut">
                Could not draw the waveform: {session.loadError}
              </p>
            )}

            <Waveform key={activeId} ref={waveformRef} file={fileDetails.file} {...session.waveformProps} onReady={handleReady} />

            <Transport
              currentTimeSec={currentTimeSec}
              durationSec={durationSec}
              isPlaying={session.isPlaying}
              zoomPxPerSec={session.zoomPxPerSec}
              minZoomPxPerSec={session.minZoomPxPerSec}
              onTogglePlay={session.togglePlay}
              onStep={session.step}
              onZoomChange={session.setZoom}
            />

            <div className="cutline pt-4">
              <SelectionControls
                region={region}
                disabled={durationSec <= 0}
                onCommit={session.commitTime}
                onStampStart={() => session.setStart(currentTimeSec)}
                onStampEnd={() => session.setEnd(currentTimeSec)}
              >
                <div>
                  <label htmlFor="selection-gain" className="eyebrow mb-1.5 flex justify-between">
                    <span>Gain</span>
                    <span className="font-mono normal-case tracking-normal text-ink-2">{gainDb > 0 ? '+' : ''}{gainDb} dB</span>
                  </label>
                  <input
                    id="selection-gain"
                    type="range"
                    min={MIN_GAIN_DB}
                    max={MAX_GAIN_DB}
                    value={gainDb}
                    onChange={(e) => setGainDb(Number(e.target.value))}
                    className="mt-2.5 w-full"
                  />
                </div>
              </SelectionControls>
            </div>

            <div className="flex flex-wrap gap-2">
              {editingClip ? (
                <>
                  <button type="button" className="btn btn-primary" onClick={saveEdit} disabled={!region}>
                    <Check className="h-4 w-4" aria-hidden="true" /> Save change
                  </button>
                  <button type="button" className="btn" onClick={cancelEdit}>
                    <X className="h-4 w-4" aria-hidden="true" /> Cancel
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-primary" onClick={keepSelection} disabled={!region}>
                    <Scissors className="h-4 w-4" aria-hidden="true" /> Keep selection
                  </button>
                  <button type="button" className="btn" onClick={deleteSelection} disabled={!region}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete selection
                  </button>
                  <button type="button" className="btn" onClick={splitAtPlayhead} disabled={durationSec <= 0}>
                    <SplitSquareHorizontal className="h-4 w-4" aria-hidden="true" /> Split here
                  </button>
                  <InsertMenu
                    songs={otherSongs}
                    atLabel={formatPreciseTime(currentTimeSec)}
                    disabled={durationSec <= 0 || adding}
                    onInsert={(id) => {
                      const song = sourceById(id);
                      if (song) insertSong(song, activeId, currentTimeSec);
                    }}
                    onInsertNewFile={() => insertFileRef.current?.click()}
                  />
                  <input
                    ref={insertFileRef}
                    type="file"
                    accept="audio/*"
                    className="sr-only"
                    tabIndex={-1}
                    aria-label="Choose a song to insert"
                    data-testid="insert-song-input"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void insertNewFile(file);
                    }}
                  />
                  {region && (
                    <button type="button" className="btn btn-quiet sm:ml-auto" onClick={session.clearRegion}>Clear selection</button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <ClipList
          clips={clips}
          sources={sources}
          joinIntoOne={joinIntoOne}
          onJoinToggle={setJoinIntoOne}
          onRemoveClip={removeClip}
          onMoveClip={moveClipBy}
          onClipGainChange={setClipGain}
          onPreviewClip={previewClip}
          onEditClip={editClip}
          previewingClipId={session.previewId}
          editingClipId={editingClipId}
          onUndo={history.undo}
          canUndo={history.canUndo}
        />

        <details className="panel group" open={spoil.enabled || undefined}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink">
            <span>Spoil the audio <span className="font-normal text-ink-3">· optional, for sharing a preview</span></span>
            <span className={`chip ${spoilActive ? 'border-warn text-warn' : ''}`}>{spoilActive ? 'On' : 'Off'}</span>
          </summary>
          <div className="border-t border-line">
            <SpoilPanel
              bare
              settings={spoil}
              onChange={setSpoil}
              listen={preview.listen}
              onListenChange={preview.setListen}
              previewAvailable={preview.available}
              playHint="Press play on the waveform above."
            />
          </div>
        </details>

        <details className="panel">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-ink">
            Paste timestamps <span className="font-normal text-ink-3">· add many clips at once</span>
          </summary>
          <div className="border-t border-line p-4">
            <TimestampImport onImport={importTimestamps} disabled={editingClipId !== null} />
          </div>
        </details>

        {/* export bar: sticky so it is always one thumb away on a phone */}
        <div className="sticky bottom-0 z-30 -mx-4 border-t border-line bg-paper/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 backdrop-blur sm:mx-0 sm:border sm:rounded-cut sm:bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-xs text-ink-3" role="status">
              {clips.length === 0
                ? 'No clips to export yet'
                : `${clips.length} clip${clips.length === 1 ? '' : 's'}${merging ? ` from ${songsInClips.length} songs` : ''} · ${formatPreciseTime(totalDuration(clips))} total${spoilActive ? ' · spoilt' : ''}`}
            </p>
            {merging && (
              <label className="flex items-center gap-2 text-xs text-ink-3 sm:ml-auto">
                <span className="eyebrow">Format</span>
                <select className="field h-9 w-auto py-0 uppercase" value={outExt} onChange={(e) => setFormat(e.target.value)}>
                  {formatChoices(sources, clips).map((ext) => (
                    <option key={ext} value={ext}>{ext}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="btn btn-primary btn-lg w-full sm:w-auto"
              onClick={handleExport}
              disabled={clips.length === 0 || editingClipId !== null}
            >
              <Download className="h-4 w-4" aria-hidden="true" /> {exportLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
