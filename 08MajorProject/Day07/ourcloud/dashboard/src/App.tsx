import { Navigate, Route, Routes } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { Overview } from './pages/Overview';
import { Keys } from './pages/Keys';
import { Videos } from './pages/Videos';

// Pages for logged-in people only
function RequireLogin({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <Navigate to="/login" replace />;
}

// Login/Signup: if already logged in, go to the dashboard
function GuestOnly({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <Navigate to="/" replace /> : <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />

      <Route element={<RequireLogin><Layout /></RequireLogin>}>
        <Route path="/" element={<Overview />} />
        <Route path="/videos" element={<Videos />} />
        <Route path="/keys" element={<Keys />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}