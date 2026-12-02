import { useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import type { VideoStatus } from '../api';

// ---------- Logo ----------
export function Logo() {
  return (
    <div className="font-mono text-lg font-bold tracking-tight">
      ourcloud<span className="animate-pulse text-neutral-600">_</span>
    </div>
  );
}

// ---------- Button: solid (white), outline, ghost ----------
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'outline' | 'ghost' };

export function Button({ variant = 'solid', className = '', ...props }: ButtonProps) {
  const styles = {
    solid: 'bg-white text-black hover:bg-neutral-300',
    outline: 'border border-neutral-700 text-white hover:border-white',
    ghost: 'text-neutral-400 hover:text-white',
  }[variant];
  return (
    <button
      className={`px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
      {...props}
    />
  );
}

// ---------- Input with a label and an optional hint ----------
type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode };

export function Input({ label, hint, ...props }: InputProps) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-widest text-neutral-500">{label}</span>
      <input
        className="mt-2 w-full border border-neutral-800 bg-black px-3 py-2.5 text-white outline-none transition placeholder:text-neutral-700 focus:border-white"
        {...props}
      />
      {hint && <span className="mt-1.5 block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

// ---------- Layout pieces ----------
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`border border-neutral-800 p-6 ${className}`}>{children}</div>;
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-10 flex items-end justify-between gap-6 border-b border-neutral-800 pb-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-2 text-sm text-neutral-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorText({ message }: { message: string }) {
  if (!message) return null;
  return <p className="border border-white px-3 py-2 text-sm">⚠ {message}</p>;
}

// ---------- Copy to clipboard ----------
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="shrink-0 text-xs uppercase tracking-widest text-neutral-500 transition hover:text-white"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? 'Copied ✓' : 'Copy'}
    </button>
  );
}

// A value in monospace, with a copy button
export function SecretLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-widest text-neutral-500">{label}</p>
      <div className="mt-2 flex items-center gap-4 border border-neutral-800 bg-neutral-950 px-3 py-2.5">
        <code className="flex-1 break-all font-mono text-sm">{value}</code>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="relative border border-neutral-800 bg-neutral-950">
      <div className="absolute right-3 top-3">
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto p-4 pr-20 font-mono text-sm leading-relaxed text-neutral-300">{code}</pre>
    </div>
  );
}

// ---------- Video status, in black & white only ----------
export function StatusBadge({ status }: { status: VideoStatus }) {
  const styles: Record<VideoStatus, string> = {
    READY: 'bg-white text-black border-white',
    PROCESSING: 'border-neutral-500 text-neutral-200',
    UPLOADED: 'border-neutral-700 text-neutral-400',
    UPLOADING: 'border-neutral-700 text-neutral-400',
    FAILED: 'border-dashed border-white text-white line-through',
  };
  const busy = status === 'PROCESSING' || status === 'UPLOADED' || status === 'UPLOADING';
  return (
    <span className={`inline-flex items-center gap-2 border px-2 py-0.5 font-mono text-xs ${styles[status]}`}>
      {busy && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {status}
    </span>
  );
}

// ---------- The two-column screen used by Login and Signup ----------
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between border-r border-neutral-800 p-12 lg:flex">
        <Logo />
        <div>
          <p className="text-5xl font-semibold leading-tight tracking-tight">
            Upload once.
            <br />
            <span className="text-neutral-600">Stream everywhere.</span>
          </p>
          <p className="mt-6 max-w-sm text-sm text-neutral-500">
            Chunked uploads, HLS in three qualities, erasure-coded storage across three zones. Built from scratch.
          </p>
        </div>
        <p className="font-mono text-xs text-neutral-700">9 nodes · 3 zones · 5+4</p>
      </div>
      <div className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <h1 className="mb-8 text-2xl font-semibold tracking-tight">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}