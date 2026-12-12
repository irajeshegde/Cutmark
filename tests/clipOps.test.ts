import { describe, expect, it } from 'vitest';
import { clipsFromRanges, insertAt, makeClip, moveClip, reorderClip, retimeClip, sequenceOffsets, setClipRange, sourcesUsed, splitClipAt, subtractRange, totalDuration } from '../src/lib/clipOps';

const ranges = (clips: { startSec: number; endSec: number }[]) => clips.map((c) => [c.startSec, c.endSec]);

describe('subtractRange', () => {
  it('deleting from the middle of the whole track leaves two clips', () => {
    expect(ranges(subtractRange([makeClip(0, 100)], 30, 40))).toEqual([[0, 30], [40, 100]]);
  });
  it('deleting from the start or end leaves one clip', () => {
    expect(ranges(subtractRange([makeClip(0, 100)], 0, 10))).toEqual([[10, 100]]);
    expect(ranges(subtractRange([makeClip(0, 100)], 90, 100))).toEqual([[0, 90]]);
  });
  it('deleting everything leaves nothing', () => {
    expect(subtractRange([makeClip(0, 100)], 0, 100)).toEqual([]);
  });
  it('drops slivers shorter than the epsilon', () => {
    expect(ranges(subtractRange([makeClip(0, 100)], 0.02, 40))).toEqual([[40, 100]]);
  });
  it('applies to every clip it overlaps and leaves the rest alone', () => {
    const out = subtractRange([makeClip(0, 20), makeClip(30, 50), makeClip(60, 80)], 15, 65);
    expect(ranges(out)).toEqual([[0, 15], [65, 80]]);
  });
  it('keeps the identity of untouched clips', () => {
    const keep = makeClip(0, 10);
    expect(subtractRange([keep, makeClip(20, 40)], 25, 30)[0]).toBe(keep);
  });
});

describe('splitClipAt', () => {
  it('splits the clip that contains the time', () => {
    expect(ranges(splitClipAt([makeClip(0, 10), makeClip(10, 20)], 15))).toEqual([[0, 10], [10, 15], [15, 20]]);
  });
  it('does nothing on a boundary or outside every clip', () => {
    const clips = [makeClip(0, 10)];
    expect(splitClipAt(clips, 10)).toBe(clips);
    expect(splitClipAt(clips, 0.01)).toBe(clips);
    expect(splitClipAt(clips, 50)).toBe(clips);
  });
  it('both halves keep the gain', () => {
    expect(splitClipAt([makeClip(0, 10, 6)], 5).map((c) => c.gainDb)).toEqual([6, 6]);
  });
});

describe('clipsFromRanges', () => {
  it('clamps to the track and drops empty ranges', () => {
    const out = clipsFromRanges([{ startSec: -5, endSec: 10 }, { startSec: 95, endSec: 200 }, { startSec: 150, endSec: 160 }], 100);
    expect(ranges(out)).toEqual([[0, 10], [95, 100]]);
  });
});

describe('moveClip / totalDuration', () => {
  it('moves up and down, and is a no-op at the edges', () => {
    const [a, b, c] = [makeClip(0, 1), makeClip(1, 2), makeClip(2, 3)];
    expect(moveClip([a, b, c], b.id, 'up')).toEqual([b, a, c]);
    expect(moveClip([a, b, c], b.id, 'down')).toEqual([a, c, b]);
    const list = [a, b, c];
    expect(moveClip(list, a.id, 'up')).toBe(list);
    expect(moveClip(list, c.id, 'down')).toBe(list);
  });
  it('sums durations', () => {
    expect(totalDuration([makeClip(0, 1.5), makeClip(10, 12)])).toBe(3.5);
  });
});

const A = 'song-a';
const B = 'song-b';
const seq = (clips: { sourceId: string; startSec: number; endSec: number }[]) => clips.map((c) => `${c.sourceId}:${c.startSec}-${c.endSec}`);

describe('several songs', () => {
  it('deleting a range only touches the song it was made on', () => {
    const out = subtractRange([makeClip(0, 100, 0, A), makeClip(0, 100, 0, B)], 30, 40, A);
    expect(seq(out)).toEqual(['song-a:0-30', 'song-a:40-100', 'song-b:0-100']);
  });
  it('splitting only looks at the given song', () => {
    const clips = [makeClip(0, 10, 0, B), makeClip(0, 10, 0, A)];
    expect(seq(splitClipAt(clips, 5, A))).toEqual(['song-b:0-10', 'song-a:0-5', 'song-a:5-10']);
  });
  it('clipsFromRanges tags the song', () => {
    expect(clipsFromRanges([{ startSec: 1, endSec: 2 }], 10, B)[0].sourceId).toBe(B);
  });
  it('sourcesUsed lists songs in order of first use', () => {
    expect(sourcesUsed([makeClip(0, 1, 0, B), makeClip(0, 1, 0, A), makeClip(1, 2, 0, B)])).toEqual([B, A]);
  });
});

describe('insertAt', () => {
  const songB = () => [makeClip(0, 60, 0, B)];

  it('inside a clip: splits it and puts the new song between the halves', () => {
    expect(seq(insertAt([makeClip(0, 100, 0, A)], A, 40, songB()))).toEqual(['song-a:0-40', 'song-b:0-60', 'song-a:40-100']);
  });
  it('on the end of a clip: goes right after it', () => {
    const clips = [makeClip(0, 40, 0, A), makeClip(70, 100, 0, A)];
    expect(seq(insertAt(clips, A, 40, songB()))).toEqual(['song-a:0-40', 'song-b:0-60', 'song-a:70-100']);
  });
  it('on the start of a clip: goes right before it', () => {
    const clips = [makeClip(0, 40, 0, A), makeClip(70, 100, 0, A)];
    expect(seq(insertAt(clips, A, 70, songB()))).toEqual(['song-a:0-40', 'song-b:0-60', 'song-a:70-100']);
  });
  it('anywhere else: goes at the end', () => {
    expect(seq(insertAt([makeClip(0, 40, 0, A)], A, 55, songB()))).toEqual(['song-a:0-40', 'song-b:0-60']);
  });
  it('ignores clips of other songs at the same time', () => {
    expect(seq(insertAt([makeClip(0, 100, 0, B)], A, 40, [makeClip(5, 6, 0, B)]))).toEqual(['song-b:0-100', 'song-b:5-6']);
  });
  it('both halves keep their gain', () => {
    const out = insertAt([makeClip(0, 100, 4, A)], A, 50, songB());
    expect(out.map((c) => c.gainDb)).toEqual([4, 0, 4]);
  });
});

describe('reorderClip', () => {
  it('moves a clip to any position', () => {
    const [a, b, c] = [makeClip(0, 1), makeClip(1, 2), makeClip(2, 3)];
    expect(reorderClip([a, b, c], 0, 2)).toEqual([b, c, a]);
    expect(reorderClip([a, b, c], 2, 0)).toEqual([c, a, b]);
  });
  it('is a no-op for the same or an invalid position', () => {
    const list = [makeClip(0, 1), makeClip(1, 2)];
    expect(reorderClip(list, 1, 1)).toBe(list);
    expect(reorderClip(list, 0, 5)).toBe(list);
  });
});

describe('retimeClip / setClipRange / sequenceOffsets', () => {
  const clip = makeClip(10, 20, 0, 'a');
  it('moves one edge and clamps to the song', () => {
    expect(retimeClip(clip, 'start', 5, 60)).toMatchObject({ startSec: 5, endSec: 20 });
    expect(retimeClip(clip, 'end', 99, 60)).toMatchObject({ startSec: 10, endSec: 60 });
    expect(retimeClip(clip, 'start', -3, 60)).toMatchObject({ startSec: 0 });
  });
  it('never lets the edges cross', () => {
    expect(retimeClip(clip, 'start', 25, 60).startSec).toBeCloseTo(19.95);
    expect(retimeClip(clip, 'end', 2, 60).endSec).toBeCloseTo(10.05);
  });
  it('keeps the id, song and gain', () => {
    const out = retimeClip({ ...clip, gainDb: 3 }, 'end', 15, 60);
    expect(out).toMatchObject({ id: clip.id, sourceId: 'a', gainDb: 3 });
  });
  it('sets a whole range, in either order', () => {
    expect(setClipRange(clip, 30, 12, 60)).toMatchObject({ startSec: 12, endSec: 30 });
    expect(setClipRange(clip, 50, 90, 60)).toMatchObject({ startSec: 50, endSec: 60 });
  });
  it('gives each clip its start in the sequence', () => {
    expect(sequenceOffsets([makeClip(5, 7), makeClip(0, 3), makeClip(1, 2)])).toEqual([0, 2, 5]);
  });
});
