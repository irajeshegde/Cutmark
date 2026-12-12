import { EditorClip } from '../types';

export const CLIP_EPSILON_SEC = 0.05;

let counter = 0;
/** crypto.randomUUID needs a secure context; fall back so plain-http dev hosts still work. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  counter += 1;
  return `clip-${Date.now().toString(36)}-${counter}`;
}

export function makeClip(startSec: number, endSec: number, gainDb = 0, sourceId = ''): EditorClip {
  return { id: newId(), sourceId, startSec, endSec, gainDb, label: '' };
}

/** When `sourceId` is given, only clips cut from that song are touched. */
const inScope = (clip: EditorClip, sourceId?: string) => sourceId === undefined || clip.sourceId === sourceId;

/**
 * Cut [start, end) out of every clip. A clip that fully contains the range is
 * split in two; clips fully inside it vanish; pieces shorter than epsilon are dropped.
 */
export function subtractRange(clips: EditorClip[], start: number, end: number, sourceId?: string, eps = CLIP_EPSILON_SEC): EditorClip[] {
  const out: EditorClip[] = [];
  for (const clip of clips) {
    if (!inScope(clip, sourceId) || end <= clip.startSec || start >= clip.endSec) {
      out.push(clip);
      continue;
    }
    if (start - clip.startSec > eps) out.push({ ...clip, id: newId(), endSec: start });
    if (clip.endSec - end > eps) out.push({ ...clip, id: newId(), startSec: end });
  }
  return out;
}

const containsIndex = (clips: EditorClip[], time: number, sourceId: string | undefined, eps: number) =>
  clips.findIndex((c) => inScope(c, sourceId) && time > c.startSec + eps && time < c.endSec - eps);

/** Split the clip containing `time` into two. Returns the same array when nothing can be split. */
export function splitClipAt(clips: EditorClip[], time: number, sourceId?: string, eps = CLIP_EPSILON_SEC): EditorClip[] {
  const idx = containsIndex(clips, time, sourceId, eps);
  if (idx === -1) return clips;
  const target = clips[idx];
  const copy = [...clips];
  copy.splice(idx, 1, { ...target, id: newId(), endSec: time }, { ...target, id: newId(), startSec: time });
  return copy;
}

/**
 * Put `inserted` at `time` of song `sourceId`:
 * - inside a clip of that song: the clip is split and the new clips go between the halves;
 * - on a clip's end (or start): they go right after (or before) it;
 * - anywhere else: they go at the end.
 */
export function insertAt(clips: EditorClip[], sourceId: string, time: number, inserted: EditorClip[], eps = CLIP_EPSILON_SEC): EditorClip[] {
  if (inserted.length === 0) return clips;
  const inside = containsIndex(clips, time, sourceId, eps);
  if (inside !== -1) {
    const target = clips[inside];
    const copy = [...clips];
    copy.splice(inside, 1, { ...target, id: newId(), endSec: time }, ...inserted, { ...target, id: newId(), startSec: time });
    return copy;
  }
  const near = (a: number, b: number) => Math.abs(a - b) <= eps;
  const after = clips.findIndex((c) => c.sourceId === sourceId && near(c.endSec, time));
  if (after !== -1) return [...clips.slice(0, after + 1), ...inserted, ...clips.slice(after + 1)];
  const before = clips.findIndex((c) => c.sourceId === sourceId && near(c.startSec, time));
  if (before !== -1) return [...clips.slice(0, before), ...inserted, ...clips.slice(before)];
  return [...clips, ...inserted];
}

/** Clamp imported ranges to the track and drop empty ones. */
export function clipsFromRanges(ranges: { startSec: number; endSec: number }[], durationSec: number, sourceId = ''): EditorClip[] {
  return ranges
    .map((r) => makeClip(Math.max(0, r.startSec), durationSec > 0 ? Math.min(r.endSec, durationSec) : r.endSec, 0, sourceId))
    .filter((c) => c.endSec - c.startSec > 0);
}

export function moveClip(clips: EditorClip[], id: string, direction: 'up' | 'down'): EditorClip[] {
  const idx = clips.findIndex((c) => c.id === id);
  if (idx === -1) return clips;
  return reorderClip(clips, idx, direction === 'up' ? idx - 1 : idx + 1);
}

/** Move the clip at `from` to position `to` (drag and drop). Same array when nothing moves. */
export function reorderClip(clips: EditorClip[], from: number, to: number): EditorClip[] {
  if (from === to || from < 0 || to < 0 || from >= clips.length || to >= clips.length) return clips;
  const copy = [...clips];
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved);
  return copy;
}

export function totalDuration(clips: EditorClip[]): number {
  return clips.reduce((sum, c) => sum + Math.max(0, c.endSec - c.startSec), 0);
}

/** The songs the clips use, in order of first use. */
export function sourcesUsed(clips: EditorClip[]): string[] {
  return [...new Set(clips.map((c) => c.sourceId))];
}

/**
 * Move one edge of a clip, clamped to [0, maxSec] (maxSec = the song's length;
 * 0 means unknown) and never past the other edge.
 */
export function retimeClip(clip: EditorClip, which: 'start' | 'end', sec: number, maxSec: number, eps = CLIP_EPSILON_SEC): EditorClip {
  const t = Math.max(0, maxSec > 0 ? Math.min(sec, maxSec) : sec);
  return which === 'start'
    ? { ...clip, startSec: Math.min(t, clip.endSec - eps) }
    : { ...clip, endSec: Math.max(t, clip.startSec + eps) };
}

/** Set both edges at once (a pasted "a-b" range), clamped the same way. */
export function setClipRange(clip: EditorClip, startSec: number, endSec: number, maxSec: number, eps = CLIP_EPSILON_SEC): EditorClip {
  const clamp = (t: number) => Math.max(0, maxSec > 0 ? Math.min(t, maxSec) : t);
  const s = clamp(Math.min(startSec, endSec));
  const e = Math.max(clamp(Math.max(startSec, endSec)), s + eps);
  return { ...clip, startSec: s, endSec: e };
}

/** Where each clip starts in the finished sequence. */
export function sequenceOffsets(clips: EditorClip[]): number[] {
  let at = 0;
  return clips.map((c) => {
    const start = at;
    at += Math.max(0, c.endSec - c.startSec);
    return start;
  });
}
