import type { ReactNode } from 'react';
import { Download, Send } from 'lucide-react';
import { Button, CopyButton } from '../ui';

/** The finished video: look at it, share it or save it, and copy what goes with it. */
export function ReadyReel({ url, file, bare, words, caption, kept, onProblem, children }: { url: string; file: File; bare: boolean; words: string; caption?: string; /** It stays on this phone. */ kept?: boolean; onProblem: (why: string) => void; children: ReactNode }) {
  async function share() {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') onProblem('Sharing did not work here. Save it, then open it in Instagram.');
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-good-line bg-good-ground p-3">
      <div className="text-sm font-semibold">{bare ? 'Your video is ready for Edits' : 'Your reel is ready'}</div>
      <video src={url} controls playsInline loop className="mx-auto w-full max-w-[240px] aspect-[9/16] rounded-xl bg-black" />
      {navigator.canShare?.({ files: [file] }) && (
        <Button variant="primary" onClick={() => void share()}>
          <Send size={16} aria-hidden="true" />
          {bare ? 'Share to Edits' : 'Share to Instagram'}
        </Button>
      )}
      <a href={url} download={file.name} className="inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm font-medium border border-line-strong text-ink no-underline">
        <Download size={16} aria-hidden="true" />
        Save to this phone
      </a>
      {bare && words && <CopyButton text={words} label="Copy the words" />}
      {caption && <CopyButton text={caption} label="Copy caption" />}
      <p className="m-0 text-xs text-muted">
        {bare && 'If Edits is not in the share list, save the video and open it from there. '}
        {children} {kept ? 'It stays on this phone, so you can come back to it.' : 'Socia does not keep this video, so share or save it now.'}
      </p>
    </div>
  );
}
