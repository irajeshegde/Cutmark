import { describe, expect, it } from 'vitest';
import { AudioSource } from '../src/types';
import { makeClip } from '../src/lib/clipOps';
import { exportBaseName, formatChoices, hasMixedFormats, outputExtension, usedSources } from '../src/lib/merge';

const source = (id: string, name: string, colorIndex = 0): AudioSource => ({
  id,
  colorIndex,
  details: { file: new File([], name), name, size: 1, extension: '', durationSeconds: 60, formattedDuration: '1:00' },
});

const a = source('a', 'First Song.mp3');
const b = source('b', 'second.wav', 1);
const c = source('c', 'third.mp3', 2);

describe('merge helpers', () => {
  it('usedSources keeps order of first use and skips unknown ids', () => {
    const clips = [makeClip(0, 1, 0, 'b'), makeClip(0, 1, 0, 'zzz'), makeClip(0, 1, 0, 'a'), makeClip(2, 3, 0, 'b')];
    expect(usedSources([a, b, c], clips).map((s) => s.id)).toEqual(['b', 'a']);
  });

  it('detects mixed formats only among songs that are used', () => {
    expect(hasMixedFormats([a, b, c], [makeClip(0, 1, 0, 'a'), makeClip(0, 1, 0, 'c')])).toBe(false);
    expect(hasMixedFormats([a, b, c], [makeClip(0, 1, 0, 'a'), makeClip(0, 1, 0, 'b')])).toBe(true);
  });

  it('output format is the chosen one, else the first used song’s', () => {
    const clips = [makeClip(0, 1, 0, 'b'), makeClip(0, 1, 0, 'a')];
    expect(outputExtension([a, b], clips)).toBe('wav');
    expect(outputExtension([a, b], clips, 'mp3')).toBe('mp3');
    expect(outputExtension([a, b], [])).toBe('mp3');
  });

  it('format choices start with the first song’s format and have no duplicates', () => {
    expect(formatChoices([a, b], [makeClip(0, 1, 0, 'b')])).toEqual(['wav', 'mp3', 'm4a']);
  });

  it('names a one-song export after the song and a merge after the first song plus _mix', () => {
    expect(exportBaseName([a, b], [makeClip(0, 1, 0, 'a')], 'mp3')).toBe('First_Song.mp3');
    expect(exportBaseName([a, b], [makeClip(0, 1, 0, 'a'), makeClip(0, 1, 0, 'b')], 'mp3')).toBe('First_Song_mix.mp3');
  });
});
