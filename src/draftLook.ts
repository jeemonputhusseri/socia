import { openVideo } from './clipReader';
import { keptClip } from './draftStore';
import { layOut, needBehind, shadeFor } from './draftVideo';
import { pickInk, together, type Ink, type Need, type Shadow } from './ink';
import { markFor, type DraftPart, type ReelDraft } from './reelDraft';
import { fillWith, goTo, loadReelFonts } from './reelVideo';

/** Picks the look of a reel draft from its clips: the colour of the words, how dark each clip gets, and the shadow. */

export interface DraftLook {
  ink: Ink;
  /** By part id. A part without words, or without its clip here, is not in it and stays as it is. */
  parts: Record<string, { shade: number; shadow: Shadow }>;
}

/** More than this hides the clip. Only words in a colour that is wrong for the clip need so much. */
const DARKEST = 0.6;
export const shadeOn = (need: Need, ink: Ink) => Math.min(DARKEST, shadeFor(need, ink));

/** Pure: one colour for the whole reel, and to each clip only the shade and shadow it needs. The words on a calm clip stay clean. */
export function lookFor(needs: Record<string, Need>): DraftLook | null {
  const all = Object.entries(needs);
  if (!all.length) return null;
  const ink = pickInk(all.map(([, n]) => n));
  const one = (n: Need) => {
    const shade = shadeOn(n, ink);
    return { shade, shadow: shade > 0.4 ? 'strong' : shade > 0.1 ? 'soft' : 'none' } as const;
  };
  return { ink, parts: Object.fromEntries(all.map(([id, n]) => [id, one(n)])) };
}

/** Pure: the draft in this look. A part whose clip changed meanwhile keeps its own. */
export const inLook = (now: ReelDraft, seen: ReelDraft, { ink, parts }: DraftLook): ReelDraft => ({
  ...now,
  ink,
  tune: undefined,
  parts: now.parts.map((p) => {
    const same = JSON.stringify(seen.parts.find((s) => s.id === p.id)?.clip) === JSON.stringify(p.clip);
    return same ? { ...p, ...parts[p.id] } : p;
  }),
});

/** What is behind a part's words, over the time it is on screen. Null when it has no words. */
export async function needOfPart(video: HTMLVideoElement, part: DraftPart, draft: ReelDraft, handle: string): Promise<Need | null> {
  await loadReelFonts();
  const canvas = Object.assign(document.createElement('canvas'), { width: 270, height: 480 });
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const layout = layOut(ctx, part, markFor(draft, part), handle, draft.markEach);
  if (!layout.lines.length) return null;
  const needs: Need[] = [];
  for (const at of [0.1, 0.5, 0.9]) {
    await goTo(video, Math.max(0, Math.min(part.start + part.seconds * part.speed * at, video.duration - 0.05)));
    fillWith(ctx, video, video.videoWidth, video.videoHeight, canvas.width, canvas.height);
    needs.push(needBehind(canvas, layout));
  }
  return together(needs);
}

/** Looks at every clip of the draft, one after the other: a phone cannot hold many open. */
export async function findLook(draft: ReelDraft, handle: string, host: HTMLElement | null): Promise<DraftLook | null> {
  const needs: Record<string, Need> = {};
  for (const part of draft.parts) {
    const file = part.clip && (await keptClip(part.clip));
    if (!file) continue;
    const { video, close } = await openVideo(file, host);
    try {
      const need = await needOfPart(video, part, draft, handle);
      if (need) needs[part.id] = need;
    } finally {
      close();
    }
  }
  return lookFor(needs);
}
