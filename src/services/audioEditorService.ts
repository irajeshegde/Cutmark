import { AudioSource, EditorClip, RenderedClip, SpoilSettings } from '../types';
import {
  AbortError,
  ProgressFn,
  UNIFORM_FORMAT_ARGS,
  execChecked,
  getCodecStrategy,
  readBlob,
  renderSegment,
  withFFmpeg,
  writeInput,
} from './ffmpegService';
import { formatHumanDuration, formatTimestampRange } from '../utils/formatters';
import { outputExtension, sourceExtension, usedSources } from '../lib/merge';

export interface ExportOptions {
  joinIntoOne: boolean;
  spoil?: SpoilSettings;
  /** Output format; defaults to the first song's own format. */
  extension?: string | null;
}

/**
 * Renders the clips (trim + gain, plus optional degradation) via FFmpeg WASM,
 * optionally joining them into a single output file. Clips can come from
 * several songs: each song is loaded into the engine once.
 */
export async function exportClips(
  sources: AudioSource[],
  clips: EditorClip[],
  { joinIntoOne, spoil, extension }: ExportOptions,
  onProgress: ProgressFn,
  signal?: AbortSignal
): Promise<RenderedClip[]> {
  if (clips.length === 0) {
    throw new Error('No clips to export. Select a range on the waveform first.');
  }
  const used = usedSources(sources, clips);
  if (used.length !== new Set(clips.map((c) => c.sourceId)).size) {
    throw new Error('A clip points at a song that is no longer open. Remove that clip and try again.');
  }

  const strategy = getCodecStrategy(outputExtension(sources, clips, extension));
  // Parts from different songs may differ in sample rate or channels; the join
  // below copies streams, so give every part the same shape first.
  const uniformArgs = joinIntoOne && used.length > 1 ? UNIFORM_FORMAT_ARGS : [];

  onProgress(2, 0, clips.length, 'Starting the audio engine…');

  return withFFmpeg(signal, async (ffmpeg) => {
    const inputs = new Map<string, string>();
    const partFiles: string[] = [];
    const rendered: RenderedClip[] = [];
    const tempFiles: string[] = [];

    try {
      for (const [i, source] of used.entries()) {
        if (signal?.aborted) throw new AbortError();
        const songLabel = used.length > 1 ? ` (song ${i + 1} of ${used.length})` : '';
        onProgress(5, 0, clips.length, `Loading “${source.details.name}” into memory${songLabel}…`);
        inputs.set(source.id, await writeInput(ffmpeg, source.details.file, sourceExtension(source)));
      }

      for (let i = 0; i < clips.length; i++) {
        if (signal?.aborted) throw new AbortError();
        const clip = clips[i];
        const durationSec = Math.max(0, clip.endSec - clip.startSec);
        const percent = 10 + Math.round((i / clips.length) * 70);
        onProgress(percent, i + 1, clips.length, `Rendering clip ${i + 1} of ${clips.length}…`);

        const part = `edit_part${String(i).padStart(3, '0')}.${strategy.extension}`;
        tempFiles.push(part);
        await renderSegment(ffmpeg, inputs.get(clip.sourceId)!, part, clip.startSec, durationSec, strategy, clip.gainDb, spoil, uniformArgs);
        const blob = await readBlob(ffmpeg, part, strategy.mimeType);
        partFiles.push(part);

        rendered.push({
          index: i + 1,
          extension: strategy.extension,
          mimeType: strategy.mimeType,
          startSec: clip.startSec,
          durationSec,
          formattedRange: formatTimestampRange(clip.startSec, durationSec),
          formattedDuration: formatHumanDuration(durationSec),
          blob,
          size: blob.size,
        });
      }

      if (!joinIntoOne || rendered.length === 1) {
        onProgress(92, clips.length, clips.length, 'All clips rendered.');
        return rendered;
      }

      onProgress(85, clips.length, clips.length, 'Joining clips into one file…');
      const listFile = 'edit_concat_list.txt';
      const joined = `edit_joined.${strategy.extension}`;
      tempFiles.push(listFile, joined);
      await ffmpeg.writeFile(listFile, new TextEncoder().encode(partFiles.map((n) => `file '${n}'`).join('\n')));
      await execChecked(ffmpeg, ['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', joined]);

      const joinedBlob = await readBlob(ffmpeg, joined, strategy.mimeType);
      const totalDuration = rendered.reduce((acc, c) => acc + c.durationSec, 0);
      onProgress(92, clips.length, clips.length, 'Clips joined.');

      return [
        {
          index: 1,
          extension: strategy.extension,
          mimeType: strategy.mimeType,
          startSec: clips[0].startSec,
          durationSec: totalDuration,
          formattedRange: used.length > 1 ? `${rendered.length} clips from ${used.length} songs joined` : `${rendered.length} clips joined`,
          formattedDuration: formatHumanDuration(totalDuration),
          blob: joinedBlob,
          size: joinedBlob.size,
        },
      ];
    } finally {
      for (const name of inputs.values()) await ffmpeg.deleteFile(name).catch(() => {});
      for (const name of tempFiles) await ffmpeg.deleteFile(name).catch(() => {});
    }
  });
}
