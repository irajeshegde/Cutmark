import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioSource, EditorClip } from '../types';
import { sequenceOffsets } from '../lib/clipOps';

export interface SequencePlayback {
  /** What is playing: 'all', a clip id, or null. */
  key: string | null;
  loading: boolean;
  /** Seconds into what is playing. */
  positionSec: number;
  /** The clip under the playhead. */
  clipId: string | null;
  error: string | null;
}

const IDLE: SequencePlayback = { key: null, loading: false, positionSec: 0, clipId: null, error: null };

/**
 * Plays clips back to back, from any of the open songs, with their gain:
 * the timeline's "Play all" and each clip's play button. Songs are decoded
 * with Web Audio on first play and kept until they are closed, so the
 * schedule is sample-accurate with no gaps between clips.
 */
export function useSequencePlayer(sources: AudioSource[]) {
  const ctxRef = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<string, Promise<AudioBuffer>>());
  const nodes = useRef<AudioBufferSourceNode[]>([]);
  const raf = useRef(0);
  const token = useRef(0);
  const [state, setState] = useState<SequencePlayback>(IDLE);

  const halt = () => {
    token.current += 1;
    for (const n of nodes.current) {
      n.onended = null;
      try {
        n.stop();
      } catch {
        /* never started */
      }
    }
    nodes.current = [];
    cancelAnimationFrame(raf.current);
  };

  const stop = useCallback(() => {
    halt();
    setState((s) => (s.key === null && !s.loading ? s : IDLE));
  }, []);

  const play = useCallback(
    async (clips: EditorClip[], key: string) => {
      halt();
      const my = token.current;
      if (clips.length === 0) return setState(IDLE);

      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return setState({ ...IDLE, error: 'This browser cannot play the timeline.' });
      const ctx = (ctxRef.current ??= new Ctx());
      setState({ key, loading: true, positionSec: 0, clipId: clips[0].id, error: null });

      try {
        await ctx.resume();
        const byId = new Map(sources.map((s) => [s.id, s]));
        const decoded = await Promise.all(
          clips.map((c) => {
            const song = byId.get(c.sourceId);
            if (!song) throw new Error('a clip points at a song that is closed');
            let p = buffers.current.get(song.id);
            if (!p) {
              p = song.details.file.arrayBuffer().then((b) => ctx.decodeAudioData(b));
              buffers.current.set(song.id, p);
              p.catch(() => buffers.current.delete(song.id));
            }
            return p;
          })
        );
        if (my !== token.current) return;

        const offsets = sequenceOffsets(clips);
        const total = offsets[offsets.length - 1] + Math.max(0, clips[clips.length - 1].endSec - clips[clips.length - 1].startSec);
        const t0 = ctx.currentTime + 0.05;
        clips.forEach((c, i) => {
          const src = ctx.createBufferSource();
          src.buffer = decoded[i];
          const gain = ctx.createGain();
          gain.gain.value = Math.pow(10, c.gainDb / 20);
          src.connect(gain).connect(ctx.destination);
          src.start(t0 + offsets[i], c.startSec, Math.max(0, c.endSec - c.startSec));
          nodes.current.push(src);
        });
        nodes.current[nodes.current.length - 1].onended = () => {
          if (my === token.current) stop();
        };

        let last = -1;
        const tick = () => {
          if (my !== token.current) return;
          const pos = Math.min(total, Math.max(0, ctx.currentTime - t0));
          // ~20 updates a second is smooth enough and keeps re-renders cheap
          if (Math.abs(pos - last) >= 0.05) {
            last = pos;
            let i = 0;
            while (i + 1 < offsets.length && offsets[i + 1] <= pos) i += 1;
            setState({ key, loading: false, positionSec: pos, clipId: clips[i].id, error: null });
          }
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      } catch (err) {
        if (my === token.current) setState({ ...IDLE, error: `Could not play: ${(err as Error).message || 'the song could not be decoded'}.` });
      }
    },
    [sources, stop]
  );

  // Forget decoded songs once they are closed.
  useEffect(() => {
    for (const id of [...buffers.current.keys()]) if (!sources.some((s) => s.id === id)) buffers.current.delete(id);
  }, [sources]);

  useEffect(
    () => () => {
      halt();
      void ctxRef.current?.close().catch(() => {});
    },
    []
  );

  return { ...state, play, stop };
}
