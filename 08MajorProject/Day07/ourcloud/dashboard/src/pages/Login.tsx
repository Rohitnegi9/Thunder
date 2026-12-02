import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { AuthShell, Button, ErrorText, Input } from '../components/ui';

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);       // success → the guard sends us to the dashboard
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Log in">
      <form onSubmit={submit} className="space-y-6">
        <Input label="Email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorText message={error} />
        <Button type="submit" disabled={busy} className="w-full py-3">
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <p className="mt-8 text-sm text-neutral-500">
        No account?{' '}
        <Link to="/signup" className="text-white underline underline-offset-4">
          Create one
        </Link>
      </p>
    </AuthShell>
  );
}