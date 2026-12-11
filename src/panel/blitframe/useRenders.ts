import { useEffect, useRef, useState } from 'react';
import type { Render, Version } from '../../core/blitframe/types';
import { errorMessage } from '../hooks';
import { useServices } from '../services';

export type Renders = ReturnType<typeof useRenders>;

// An ad's renders from Blitframe, read again until none is queued or rendering.
export function useRenders(projectId: string | null, tick: number, versions: Version[] | null) {
  const { blitframe } = useServices();
  const [state, setState] = useState<{ projectId: string; list: Render[] } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [poke, setPoke] = useState(0);
  const [copied, setCopied] = useState<{ projectId: string; url: string | null } | null>(null);
  const notCopy = useRef<string | null>(null);
  // Versions whose render was asked for and is not in the list yet: each ask is a render of its own, paid for.
  const starting = useRef(new Set<string>());
  const [, setStarted] = useState(0);

  useEffect(() => {
    if (!projectId || notCopy.current === projectId) return;
    const controller = new AbortController();
    blitframe
      .getProject(projectId, controller.signal)
      .then((p) => {
        if (!p.copiedFromVersionId) notCopy.current = projectId;
        setCopied({ projectId, url: p.copiedFromVersionId ? (p.thumbnailUrl ?? null) : null });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [projectId, tick, poke, blitframe]);

  useEffect(() => {
    if (!projectId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      for (;;) {
        const list = await blitframe.listRenders(projectId, signal);
        if (signal.aborted) return;
        for (const id of starting.current) if (list.some((r) => r.versionId === id)) starting.current.delete(id);
        setState({ projectId, list });
        const pending = list.find((r) => r.status === 'queued' || r.status === 'rendering');
        if (!pending) return;
        await blitframe.waitRender(pending.id, signal);
      }
    })().catch((err) => !signal.aborted && console.warn('renders: ' + errorMessage(err)));
    return () => controller.abort();
  }, [projectId, tick, poke, blitframe]);

  const list = projectId && state?.projectId === projectId ? state.list : null;

  return {
    loaded: list !== null,
    // A version's video: a render still running, else its newest finished MP4, else its newest render.
    videoOf: (versionId: string): Render | null => {
      const mine = list?.filter((r) => r.versionId === versionId && r.format !== 'frames') ?? [];
      const running = mine.find((r) => r.status === 'queued' || r.status === 'rendering');
      return running ?? mine.find((r) => r.status === 'succeeded' && r.output?.mp4Url) ?? mine[0] ?? null;
    },
    // Until a copy has a video of its own, the version it was copied from lends its poster. That is the copy's first version, or,
    // for a text-fitting source, the second: the copy starts with the source's baseline.
    posterOf: (v: Version): string | null => {
      const own = (r: Render) => (r.status === 'succeeded' && r.format !== 'frames' ? (r.output?.posterUrl ?? null) : null);
      const mine = list
        ?.filter((r) => r.versionId === v.id)
        .map(own)
        .find(Boolean);
      if (mine) return mine;
      const first = versions?.find((x) => x.number === 1);
      const fitted = versions?.find((x) => x.number === 2 && !!first && x.textFittingBaselineVersionId === first.id);
      const borrowed = v.id === (fitted ?? first)?.id && copied?.projectId === projectId && list && !list.some(own);
      return borrowed ? copied.url : null;
    },
    errorOf: (versionId: string): string | null => errors[versionId] || null,
    starting: (versionId: string) => starting.current.has(versionId),
    render: async (versionId: string) => {
      if (starting.current.has(versionId)) return;
      starting.current.add(versionId);
      setStarted((n) => n + 1);
      setErrors((e) => ({ ...e, [versionId]: '' }));
      try {
        await blitframe.render(versionId);
      } catch (err) {
        starting.current.delete(versionId);
        setErrors((e) => ({ ...e, [versionId]: errorMessage(err) }));
      }
      setPoke((p) => p + 1);
    },
    // The video links last an hour; a link that stopped working is read again.
    reload: () => setPoke((p) => p + 1),
  };
}
