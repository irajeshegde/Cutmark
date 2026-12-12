import React, { useCallback, useState } from 'react';
import { AppMode, AudioFileDetails, AudioSource, SpoilSettings, TimestampMark } from '../types';
import { ModeSelect, panelId, tabId } from './ModeSelect';
import { AudioEditor } from './Editor/AudioEditor';
import { SourceBar } from './Editor/SourceBar';
import { TimestampFinder } from './Finder/TimestampFinder';
import { EqualSplit } from './Split/EqualSplit';
import { DEFAULT_CHUNK_MINUTES } from '../utils/constants';
import { NO_SPOIL } from '../lib/spoil';
import { clipsFromRanges, newId } from '../lib/clipOps';
import { MAX_SOURCES } from '../lib/merge';
import { validateAudioFile } from '../lib/validateFile';
import { getAudioFileDetails } from '../utils/audioMetadata';
import { relabel, useClipHistory } from '../hooks/useClipHistory';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface WorkspaceProps {
  fileDetails: AudioFileDetails;
  onReset: () => void;
}

/**
 * Hosts the three tools for one session. Songs, clips and spoil settings live
 * here, not in the editor, so flipping to Find Timestamp and back never loses work.
 */
const Workspace: React.FC<WorkspaceProps> = ({ fileDetails, onReset }) => {
  const [mode, setMode] = useState<AppMode>('editor');
  const [chunkMinutes, setChunkMinutes] = useState(DEFAULT_CHUNK_MINUTES);
  const [spoil, setSpoil] = useState<SpoilSettings>(NO_SPOIL);
  const [joinIntoOne, setJoinIntoOne] = useState(false);
  const [format, setFormat] = useState<string | null>(null);
  const history = useClipHistory();
  // Nothing is saved anywhere: guard against an accidental reload while a file is open.
  const leave = useLeaveGuard(true);

  const [sources, setSources] = useState<AudioSource[]>(() => [{ id: newId(), details: fileDetails, colorIndex: 0 }]);
  const [activeId, setActiveId] = useState(() => sources[0].id);
  const active = sources.find((s) => s.id === activeId) ?? sources[0];

  /** Opens another song. Resolves with it, or throws a message fit to show. */
  const addSource = useCallback(
    async (file: File): Promise<AudioSource> => {
      if (sources.length >= MAX_SOURCES) throw new Error(`Up to ${MAX_SOURCES} songs at once. Close one first.`);
      const problem = validateAudioFile(file);
      if (problem) throw new Error(problem);
      const details = await getAudioFileDetails(file);
      const used = new Set(sources.map((s) => s.colorIndex));
      const colorIndex = [0, 1, 2, 3, 4].find((i) => !used.has(i)) ?? sources.length;
      const source: AudioSource = { id: newId(), details, colorIndex };
      setSources((prev) => [...prev, source]);
      return source;
    },
    [sources]
  );

  const removeSource = useCallback(
    (id: string) => {
      if (history.clips.some((c) => c.sourceId === id)) return;
      setSources((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
      if (id === activeId) setActiveId(sources.find((s) => s.id !== id)?.id ?? activeId);
    },
    [history.clips, activeId, sources]
  );

  const sendToEditor = (marks: TimestampMark[]) => {
    const imported = clipsFromRanges(marks, active.details.durationSeconds, active.id);
    if (imported.length > 0) history.commit((prev) => relabel([...prev, ...imported]));
    setMode('editor');
  };

  // Find Timestamp and Equal Split work on one song at a time: let them switch when there are several.
  const songPicker =
    sources.length > 1 ? <SourceBar sources={sources} activeId={active.id} onSelect={setActiveId} /> : null;

  return (
    <div className="space-y-5 fade-up">
      {leave.warning && (
        <div
          role="alertdialog"
          aria-labelledby="leave-title"
          aria-describedby="leave-body"
          className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-lg border-2 border-warn bg-surface p-4 rounded-cut sm:top-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
            <div className="min-w-0 space-y-3">
              <div>
                <p id="leave-title" className="font-semibold text-ink">Reloading will lose your work</p>
                <p id="leave-body" className="mt-1 text-sm leading-6 text-ink-2">
                  Cutmark runs entirely in this browser tab and saves nothing. A reload closes your songs and clears every clip. Press
                  refresh again if you really want to start over.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-ink" onClick={leave.dismiss} autoFocus>
                  Keep working
                </button>
                <button type="button" className="btn btn-quiet btn-danger" onClick={leave.reloadAnyway}>
                  <RotateCw className="h-4 w-4" aria-hidden="true" /> Reload anyway
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ModeSelect mode={mode} onModeChange={setMode} />
      <div role="tabpanel" id={panelId(mode)} aria-labelledby={tabId(mode)} className="space-y-5">
        {mode === 'editor' && (
          <AudioEditor
            onReset={onReset}
            session={{
              history,
              spoil,
              setSpoil,
              joinIntoOne,
              setJoinIntoOne,
              format,
              setFormat,
              sources,
              activeSource: active,
              setActiveSourceId: setActiveId,
              addSource,
              removeSource,
            }}
          />
        )}
        {mode === 'finder' && (
          <>
            {songPicker}
            <TimestampFinder key={active.id} fileDetails={active.details} onReset={onReset} onSendToEditor={sendToEditor} />
          </>
        )}
        {mode === 'split' && (
          <>
            {songPicker}
            <EqualSplit
              key={active.id}
              fileDetails={active.details}
              chunkMinutes={chunkMinutes}
              onChunkMinutesChange={setChunkMinutes}
              onReset={onReset}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default Workspace;
