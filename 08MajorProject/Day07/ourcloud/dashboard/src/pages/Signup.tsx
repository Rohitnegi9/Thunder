import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { AuthShell, Button, ErrorText, Input } from '../components/ui';

const CLOUD_NAME = /^[a-z0-9-]{3,30}$/;   // the same rule as the Gateway

export function Signup() {
  const { signup } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cloudName, setCloudName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const cloudOk = CLOUD_NAME.test(cloudName);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!cloudOk) return setError('Cloud name: 3–30 characters, lowercase letters, numbers and -');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    setBusy(true);
    try {
      await signup(email, password, cloudName);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create your cloud">
      <form onSubmit={submit} className="space-y-6">
        <Input label="Email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="At least 8 characters"
        />
        <Input
          label="Cloud name"
          required
          placeholder="aman-app"
          value={cloudName}
          onChange={(e) => setCloudName(e.target.value.toLowerCase())}
          hint={
            <>
              Permanent: it appears in every video URL
              <br />
              <span className={`font-mono ${cloudOk ? 'text-white' : 'text-neutral-600'}`}>
                /play/{cloudName || 'your-cloud'}/vid_…/master.m3u8
              </span>
            </>
          }
        />
        <ErrorText message={error} />
        <Button type="submit" disabled={busy} className="w-full py-3">
          {busy ? 'Creating…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-8 text-sm text-neutral-500">
        Already have an account?{' '}
        <Link to="/login" className="text-white underline underline-offset-4">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}