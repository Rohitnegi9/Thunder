import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import type { ApiKeyRow, Me, VideoRow } from '../api';
import { useAuth } from '../auth';
import { formatDate } from '../format';
import { Button, Card, CodeBlock, ErrorText, PageHeader } from '../components/ui';

export function Overview() {
  const { session, logoutEverywhere } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api<Me>('/accounts/me'), api<ApiKeyRow[]>('/keys'), api<VideoRow[]>('/videos')])
      .then(([meData, keyData, videoData]) => {
        setMe(meData);
        setKeys(keyData);
        setVideos(videoData);
      })
      .catch((err) => setError(err.message));
  }, []);

  const stats = [
    { label: 'Active keys', value: keys.filter((k) => k.status === 'active').length },
    { label: 'Videos ready', value: videos.filter((v) => v.status === 'READY').length },
    { label: 'In progress', value: videos.filter((v) => v.status !== 'READY' && v.status !== 'FAILED').length },
    { label: 'Failed', value: videos.filter((v) => v.status === 'FAILED').length },
  ];

  const envExample = `# .env on YOUR server (never in the browser)
CLOUD_NAME=${session?.cloudName}
API_KEY=ak_...      # create one on the API Keys page
API_SECRET=sk_...   # shown only once, when you create the key`;

  async function onLogoutEverywhere() {
    if (!confirm('Log out on every device? All login sessions will stop working. API keys keep working.')) return;
    try {
      await logoutEverywhere();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Overview" description={me ? `Signed in as ${me.email}` : 'Loading…'} />
      <ErrorText message={error} />

      {/* Stats */}
      <div className="grid grid-cols-2 border-l border-t border-neutral-800 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="border-b border-r border-neutral-800 p-6">
            <p className="text-xs uppercase tracking-widest text-neutral-500">{s.label}</p>
            <p className="mt-3 font-mono text-4xl">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        {/* Account */}
        <Card>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Cloud name</p>
          <p className="mt-2 font-mono text-2xl">{session?.cloudName}</p>
          <p className="mt-6 text-xs uppercase tracking-widest text-neutral-500">Session expires</p>
          <p className="mt-2 text-sm">{formatDate(session?.expiresAt)}</p>
        </Card>

        {/* Getting started */}
        <Card>
          <p className="text-xs uppercase tracking-widest text-neutral-500">Get started</p>
          <ol className="mt-4 space-y-3 text-sm text-neutral-300">
            <li>
              <span className="mr-3 font-mono text-neutral-600">01</span>
              <Link to="/keys" className="underline underline-offset-4">Create an upload key</Link>
            </li>
            <li><span className="mr-3 font-mono text-neutral-600">02</span>Put it in your server's .env</li>
            <li><span className="mr-3 font-mono text-neutral-600">03</span>Sign upload URLs with the SDK</li>
            <li>
              <span className="mr-3 font-mono text-neutral-600">04</span>
              Watch your uploads on the <Link to="/videos" className="underline underline-offset-4">Videos</Link> page
            </li>
          </ol>
        </Card>
      </div>

      <div className="mt-6">
        <CodeBlock code={envExample} />
      </div>

      {/* Danger zone */}
      <div className="mt-16 flex items-center justify-between border border-dashed border-neutral-700 p-6">
        <div>
          <p className="font-medium">Log out everywhere</p>
          <p className="mt-1 text-sm text-neutral-500">Ends every login session on every device. Your API keys are not affected.</p>
        </div>
        <Button variant="outline" onClick={onLogoutEverywhere}>
          Log out everywhere
        </Button>
      </div>
    </>
  );
}