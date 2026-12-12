import { AudioSource, EditorClip } from '../types';
import { getExtension, sanitizeStem } from './filenames';
import { sourcesUsed } from './clipOps';

/** Most songs a session holds. Every song is kept in tab memory (and again inside the engine during export). */
export const MAX_SOURCES = 5;

/** Formats offered when songs of different formats are merged. */
export const MERGE_FORMATS = ['mp3', 'wav', 'm4a'] as const;

/** CSS colour for a song slot (5 colours, then they repeat). */
export const songColor = (colorIndex: number) => `var(--song-${(colorIndex % 5) + 1})`;

export const sourceExtension = (source: AudioSource) => getExtension(source.details.name) || 'mp3';

/** The songs the clips use, in order of first use. Unknown ids are skipped. */
export function usedSources(sources: AudioSource[], clips: EditorClip[]): AudioSource[] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return sourcesUsed(clips).flatMap((id) => {
    const s = byId.get(id);
    return s ? [s] : [];
  });
}

/** True when the clips come from songs saved in more than one format. */
export function hasMixedFormats(sources: AudioSource[], clips: EditorClip[]): boolean {
  return new Set(usedSources(sources, clips).map(sourceExtension)).size > 1;
}

/** Output format: the chosen one, else the format of the first song used. */
export function outputExtension(sources: AudioSource[], clips: EditorClip[], chosen?: string | null): string {
  if (chosen) return chosen;
  const first = usedSources(sources, clips)[0];
  return first ? sourceExtension(first) : 'mp3';
}

/** Formats to offer: the first song's own format, then the common ones. */
export function formatChoices(sources: AudioSource[], clips: EditorClip[]): string[] {
  return [...new Set([outputExtension(sources, clips), ...MERGE_FORMATS])];
}

/**
 * The name exported files are based on: the song's own name, or
 * "{first song}_mix" when clips from several songs are exported together.
 */
export function exportBaseName(sources: AudioSource[], clips: EditorClip[], extension: string): string {
  const used = usedSources(sources, clips);
  if (used.length === 0) return `audio.${extension}`;
  const stem = sanitizeStem(used[0].details.name);
  return used.length > 1 ? `${stem}_mix.${extension}` : `${stem}.${extension}`;
}
