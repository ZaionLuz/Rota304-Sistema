import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { can, type Permission } from '@rota/shared';
import { useAuth } from './lib/auth';
import AppShell, { NAV } from './components/AppShell';
import Login from './pages/Login';
import { Spinner, Toaster } from './components/ui';
import { ManagerAuthHost } from './components/ManagerAuth';

const Placeholder = ({ title }: { title: string }) => <p className="text-muted">{title} — em construção.</p>;
const pages: Record<string, React.LazyExoticComponent<() => React.JSX.Element> | (() => React.JSX.Element)> = {};
const PAGE_FILES = import.meta.glob<{ default: () => React.JSX.Element }>('./pages/*Page.tsx');
for (const [path, loader] of Object.entries(PAGE_FILES))
  pages[path.replace('./pages/', '').replace('Page.tsx', '').toLowerCase()] = lazy(loader);

function Guard({ perm, children }: { perm: Permission; children: React.ReactNode }) {
  const role = useAuth((s) => s.user?.role);
  return can(role, perm) ? <>{children}</> : <Navigate to="/" replace />;
}

export default function App() {
  const user = useAuth((s) => s.user);
  const home = user ? (NAV.find((n) => can(user.role, n.perm))?.to ?? '/mesas') : '/';
  return (
    <BrowserRouter>
      <Toaster />
      <ManagerAuthHost />
      {!user ? (
        <Login />
      ) : (
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route element={<AppShell />}>
              {NAV.map((n) => {
                const key = n.to.slice(1);
                const P = pages[key] ?? (() => <Placeholder title={n.label} />);
                return (
                  <Route
                    key={n.to}
                    path={`${n.to}/*`}
                    element={
                      <Guard perm={n.perm}>
                        <P />
                      </Guard>
                    }
                  />
                );
              })}
              <Route path="*" element={<Navigate to={home} replace />} />
            </Route>
          </Routes>
        </Suspense>
      )}
    </BrowserRouter>
  );
}
