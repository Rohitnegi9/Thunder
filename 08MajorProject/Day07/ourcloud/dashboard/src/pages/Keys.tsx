import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { ApiKeyRow, NewKey, Role } from '../api';
import { useAuth } from '../auth';
import { formatDate, timeAgo } from '../format';
import { Button, Card, CodeBlock, CopyButton, ErrorText, PageHeader, SecretLine } from '../components/ui';

const ROLES: { role: Role; title: string; text: string }[] = [
  { role: 'upload', title: 'Upload', text: 'Sign upload URLs. What your app server needs.' },
  { role: 'read', title: 'Read', text: 'Read-only access to your files.' },
  { role: 'admin', title: 'Admin', text: 'Upload and read. Keep it on trusted machines.' },
];

export function Keys() {
  const { session } = useAuth();
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [role, setRole] = useState<Role>('upload');
  const [created, setCreated] = useState<NewKey | null>(null);   // shown ONCE
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<ApiKeyRow[]>('/keys').then(setKeys).catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  async function createKey() {
    setError('');
    setBusy(true);
    try {
      setCreated(await api<NewKey>('/keys', { method: 'POST', body: { role } }));
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(apiKey: string) {
    if (!confirm(`Revoke ${apiKey}? Any server using it will stop working immediately.`)) return;
    try {
      await api(`/keys/${apiKey}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // Newest first, revoked keys at the bottom
  const sorted = [...keys].sort(
    (a, b) => Number(a.status === 'revoked') - Number(b.status === 'revoked') || b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <>
      <PageHeader title="API Keys" description="Credentials for your servers. Never put a secret in a browser or an app." />
      <ErrorText message={error} />

      {/* The secret, shown exactly once */}
      {created && (
        <div className="mb-10 border-2 border-white p-6">
          <p className="font-semibold">Save your secret now</p>
          <p className="mt-1 text-sm text-neutral-400">It is stored encrypted and will never be shown again. If you lose it, create a new key.</p>
          <div className="mt-6 space-y-4">
            <SecretLine label="API key" value={created.apiKey} />
            <SecretLine label="API secret" value={created.apiSecret} />
            <CodeBlock code={`CLOUD_NAME=${session?.cloudName}\nAPI_KEY=${created.apiKey}\nAPI_SECRET=${created.apiSecret}`} />
          </div>
          <Button className="mt-6" onClick={() => setCreated(null)}>
            I've saved it
          </Button>
        </div>
      )}

      {/* Create */}
      <Card>
        <p className="text-xs uppercase tracking-widest text-neutral-500">New key</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {ROLES.map((r) => (
            <button
              key={r.role}
              type="button"
              onClick={() => setRole(r.role)}
              className={`border p-4 text-left transition ${
                role === r.role ? 'border-white bg-white text-black' : 'border-neutral-800 hover:border-neutral-500'
              }`}
            >
              <p className="font-medium">{r.title}</p>
              <p className={`mt-1 text-xs ${role === r.role ? 'text-neutral-700' : 'text-neutral-500'}`}>{r.text}</p>
            </button>
          ))}
        </div>
        <Button className="mt-6" disabled={busy} onClick={createKey}>
          {busy ? 'Creating…' : `Create ${role} key`}
        </Button>
      </Card>

      {/* List */}
      <div className="mt-10 border border-neutral-800">
        <div className="grid grid-cols-[1fr_90px_90px_120px_80px] gap-4 border-b border-neutral-800 px-5 py-3 text-xs uppercase tracking-widest text-neutral-500">
          <span>Key</span>
          <span>Role</span>
          <span>Status</span>
          <span>Last used</span>
          <span />
        </div>
        {sorted.length === 0 && <p className="px-5 py-8 text-sm text-neutral-500">No keys yet.</p>}
        {sorted.map((k) => {
          const revoked = k.status === 'revoked';
          return (
            <div
              key={k.apiKey}
              className={`grid grid-cols-[1fr_90px_90px_120px_80px] items-center gap-4 border-b border-neutral-900 px-5 py-4 text-sm last:border-b-0 ${
                revoked ? 'text-neutral-600' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <code className={`truncate font-mono ${revoked ? 'line-through' : ''}`}>{k.apiKey}</code>
                  {!revoked && <CopyButton text={k.apiKey} />}
                </div>
                <p className="mt-1 text-xs text-neutral-600">Created {formatDate(k.createdAt)}</p>
              </div>
              <span className="font-mono">{k.role}</span>
              <span className="font-mono">{k.status}</span>
              <span className="text-neutral-400">{timeAgo(k.lastUsedAt)}</span>
              <span className="text-right">
                {!revoked && (
                  <button onClick={() => revoke(k.apiKey)} className="text-xs uppercase tracking-widest text-neutral-500 hover:text-white">
                    Revoke
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}