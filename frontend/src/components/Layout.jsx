import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Avatar } from './ui.jsx';
import { ROLE_LABELS } from '../constants.js';
import logoImg from '../assets/jde-peets-logo.png';

export default function Layout() {
  const { user, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  useLocation(); // re-render on navigation

  const links = [
    { to: '/', label: 'แดชบอร์ด', icon: '📊', end: true },
    { to: '/progress', label: 'งาน', icon: '📸' },
    can('user.view') && { to: '/accounts', label: 'จัดการบัญชี', icon: '👥' },
    { to: '/profile', label: 'โปรไฟล์', icon: '👤' },
  ].filter(Boolean);

  return (
    <div className="app">
      <div className={`backdrop ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <img className="brand-logo" src={logoImg} alt="JDE Peet's" />
          <div className="brand-name">QC Issue Tracking<small>Quality Control</small></div>
        </div>
        <nav className="nav" onClick={() => setOpen(false)}>
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span>{l.icon}</span>{l.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <Avatar user={user} size="sm" />
          <div className="who"><b>{user.fullName}</b><span>{ROLE_LABELS[user.role]}</span></div>
          <button className="btn sm ghost" style={{ color: '#d6cec5' }} onClick={logout} title="ออกจากระบบ">⏻</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn sm" onClick={() => setOpen(true)} aria-label="เมนู">☰</button>
          <img className="topbar-logo" src={logoImg} alt="JDE Peet's" />
          <b className="brand-name-sm">QC Issue Tracking</b>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
