import { useCallback, useEffect, useState } from 'react';
import { api, playUrl } from '../api';
import type { VideoRow } from '../api';
import { useAuth } from '../auth';
import { formatBytes, formatDate, formatDuration } from '../format';
import { Button, CopyButton, ErrorText, PageHeader, StatusBadge } from '../components/ui';
import { Player } from '../components/Player';

export function Videos() {
  const { session } = useAuth();
  const cloud = session?.cloudName ?? '';
  const [videos, setVideos] = useState<VideoRow[] | null>(null);
  const [playing, setPlaying] = useState<VideoRow | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<VideoRow[]>('/videos').then(setVideos).catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  // While anything is still uploading or processing, refresh every 5 seconds
  const busy = videos?.some((v) => v.status !== 'READY' && v.status !== 'FAILED');
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [busy, load]);

  // Full public URL a customer would give to a player
  const publicLink = (v: VideoRow) => `${window.location.origin}${playUrl(cloud, v.publicId, 'master.m3u8')}`;

  return (
    <>
      <PageHeader
        title="Videos"
        description="Everything uploaded to your cloud. Updates by itself while videos are processing."
        action={<Button variant="outline" onClick={load}>Refresh</Button>}
      />
      <ErrorText message={error} />

      {videos === null && <p className="text-sm text-neutral-500">Loading…</p>}
      {videos?.length === 0 && (
        <div className="border border-dashed border-neutral-800 p-16 text-center">
          <p className="text-lg">No videos yet</p>
          <p className="mt-2 text-sm text-neutral-500">Create an upload key, then upload from your app.</p>
        </div>
      )}

      <div className="space-y-px bg-neutral-900">
        {videos?.map((v) => {
          const ready = v.status === 'READY';
          return (
            <div key={v.publicId} className="flex items-center gap-6 bg-black p-4">
              {/* Thumbnail (only exists once READY) */}
              <button
                disabled={!ready}
                onClick={() => setPlaying(v)}
                className="group relative aspect-video w-40 shrink-0 overflow-hidden border border-neutral-800 bg-neutral-950"
              >
                {ready ? (
                  <>
                    <img
                      src={playUrl(cloud, v.publicId, 'thumb.jpg')}
                      alt=""
                      className="h-full w-full object-cover grayscale transition group-hover:grayscale-0"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-2xl opacity-0 transition group-hover:opacity-100">
                      ▶
                    </span>
                  </>
                ) : (
                  <span className="font-mono text-xs text-neutral-700">{v.status.toLowerCase()}</span>
                )}
              </button>

              {/* Details */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3">
                  <code className="truncate font-mono">{v.publicId}</code>
                  <StatusBadge status={v.status} />
                </div>
                <p className="mt-2 text-sm text-neutral-500">
                  {formatDuration(v.duration)} · {formatBytes(v.size)} · {formatDate(v.createdAt)}
                </p>
                {v.qualities.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    {v.qualities.map((q) => (
                      <span key={q} className="border border-neutral-800 px-1.5 font-mono text-xs text-neutral-400">{q}</span>
                    ))}
                  </div>
                )}
                {v.error && <p className="mt-2 text-sm">⚠ {v.error}</p>}
              </div>

              {/* Actions */}
              {ready && (
                <div className="flex shrink-0 items-center gap-4">
                  <CopyButton text={publicLink(v)} />
                  <Button variant="outline" onClick={() => setPlaying(v)}>Play</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Player overlay */}
      {playing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-8" onClick={() => setPlaying(null)}>
          <div className="w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <code className="font-mono text-sm">{playing.publicId}</code>
              <button onClick={() => setPlaying(null)} className="text-sm text-neutral-400 hover:text-white">
                Close ✕
              </button>
            </div>
            <div className="border border-neutral-800">
              <Player src={playUrl(cloud, playing.publicId, 'master.m3u8')} />
            </div>
            <p className="mt-3 text-xs text-neutral-600">
              Qualities: {playing.qualities.join(', ')} · the player picks one automatically from your network speed
            </p>
          </div>
        </div>
      )}
    </>
  );
}