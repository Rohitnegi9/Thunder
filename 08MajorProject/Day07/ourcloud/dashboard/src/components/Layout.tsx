import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth';
import { Logo } from './ui';

const links = [
  { to: '/', label: 'Overview', end: true },
  { to: '/videos', label: 'Videos', end: false },
  { to: '/keys', label: 'API Keys', end: false },
];

export function Layout() {
  const { session, logout } = useAuth();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-neutral-800 p-6">
        <Logo />

        <nav className="mt-12 space-y-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `block px-3 py-2 text-sm transition ${isActive ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-neutral-800 pt-5">
          <p className="text-xs uppercase tracking-widest text-neutral-600">Cloud</p>
          <p className="mt-1 truncate font-mono text-sm">{session?.cloudName}</p>
          <button onClick={logout} className="mt-4 text-sm text-neutral-500 transition hover:text-white">
            Log out →
          </button>
        </div>
      </aside>

      <main className="flex-1 px-10 py-12">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}