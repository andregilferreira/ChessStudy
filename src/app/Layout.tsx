import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { repos } from '../data';
import { Icon } from './icons';
import { currentTheme, setTheme, type ThemeName } from './theme';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'home', end: true },
  { to: '/plan', label: 'Plan', icon: 'plan' },
  { to: '/tactics', label: 'Tactics', icon: 'tactics' },
  { to: '/openings', label: 'Openings', icon: 'openings' },
  { to: '/endgames', label: 'Endgames', icon: 'endgames' },
  { to: '/games', label: 'My games', icon: 'games' },
  { to: '/strategy', label: 'Strategy', icon: 'strategy' },
];

export function Layout() {
  const profile = useLiveQuery(async () => (await repos.profile.get()) ?? null, []);
  const [theme, setThemeState] = useState<ThemeName>(currentTheme);
  const location = useLocation();
  if (profile === undefined) return null;
  if (profile === null && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setThemeState(next);
  };

  return (
    <div className="shell">
      {profile && (
        <nav className="sidebar" aria-label="Main">
          <div className="brand">
            <Icon name="knight" size={24} /> Chess Study
          </div>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'navlink' + (isActive ? ' active' : '')}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </NavLink>
          ))}
          <div className="spacer" />
          <NavLink to="/settings" className={({ isActive }) => 'navlink desktop-only' + (isActive ? ' active' : '')}>
            <Icon name="settings" />
            <span>Profile</span>
          </NavLink>
          <button className="ghost navlink desktop-only" onClick={toggle} aria-label="Toggle theme">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
          </button>
        </nav>
      )}
      <main className="content">
        <Suspense fallback={<div className="empty">Loading…</div>}>
          <Outlet context={{ toggleTheme: toggle, theme }} />
        </Suspense>
      </main>
    </div>
  );
}
