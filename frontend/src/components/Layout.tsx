import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, isLeader } from '../lib/auth';
import { useFetch, useOnline } from '../lib/hooks';
import { api } from '../lib/api';
import { BrandMark, Icon, Avatar, Modal } from './ui';
import { LangToggle, useLang } from '../lib/i18n';
import { timeAgo } from '../lib/format';

const NAV = [
  {
    label: 'Workspace',
    items: [
      { to: '/app', label: 'Overview', icon: 'home', end: true },
      { to: '/app/orders', label: 'Orders', icon: 'box' },
      { to: '/app/members', label: 'Members & skills', icon: 'users' },
    ],
  },
  {
    label: 'Money & trust',
    items: [
      { to: '/app/payouts', label: 'Payouts', icon: 'wallet' },
      { to: '/app/reliability', label: 'Reliability', icon: 'shield' },
      { to: '/app/audit', label: 'Audit trail', icon: 'clock' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/app/capabilities', label: 'What is built', icon: 'clipboard' },
      { to: '/app/settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

export function AppShell({
  children,
  crumbs = [],
}: {
  children: React.ReactNode;
  crumbs?: { label: string; to?: string; short?: string }[];
}) {
  const { member, logout } = useAuth();
  const { lang } = useLang();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { data: notifications, reload } = useFetch<any>('/notifications');
  const unread = notifications?.unread || 0;

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <BrandMark size={34} />
          <div>
            <div className="name">UNNATI</div>
            <div className="tag">Together, we rise</div>
          </div>
        </div>
        <div className="sidebar-scroll">
          {NAV.map((section) => (
            <div className="nav-section" key={section.label}>
              <div className="nav-label">{section.label}</div>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="nav-section">
            <div className="nav-label">Field app</div>
            <a className="nav-item" href="/me" target="_blank" rel="noreferrer">
              <Icon name="plant" />
              Member view
              <Icon name="arrowUpRight" size={12} />
            </a>
          </div>
        </div>
        <div className="sidebar-foot">
          <div className="user-card">
            <Avatar name={member?.name} accent={member?.accent || 'ochre'} size="sm" />
            <div style={{ minWidth: 0 }}>
              <div className="nm truncate">{member?.name}</div>
              <div className="rl">
                {member?.role === 'leader' ? 'President · Leader' : member?.role}
              </div>
            </div>
            <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out">
              <Icon name="logout" size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="btn btn-ghost btn-icon menu-toggle" onClick={() => setOpen((v) => !v)} aria-label="Menu">
            <Icon name="menu" size={18} />
          </button>
          <nav className="crumbs">
            <Link to="/app" className="crumb-org">Ganga Mahila Okkuta</Link>
            {crumbs.map((c, i) => (
              <span key={i} className="row gap-6">
                <span className="sep">/</span>
                {c.to ? (
                  <Link to={c.to}>{c.label}</Link>
                ) : (
                  <span className="here">
                    {c.short ? (
                      <>
                        <span className="crumb-full">{c.label}</span>
                        <span className="crumb-short">{c.short}</span>
                      </>
                    ) : (
                      c.label
                    )}
                  </span>
                )}
              </span>
            ))}
          </nav>
          <div className="topbar-actions">
            <span className={`conn ${online ? '' : 'offline'}`}>
              <span className="dot" />
              {online ? 'Online' : 'Offline'}
            </span>
            <LangToggle compact />
            <div style={{ position: 'relative' }}>
              <button
                className="btn btn-outline btn-icon"
                onClick={() => {
                  setBellOpen((v) => !v);
                  if (!bellOpen && unread) api('/notifications/read', { method: 'POST', body: {} }).then(() => reload(true));
                }}
                aria-label="Notifications"
              >
                <Icon name="bell" />
                {unread > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -3,
                      right: -3,
                      background: 'var(--terracotta)',
                      color: '#fff',
                      borderRadius: 999,
                      fontSize: 9.5,
                      padding: '1px 5px',
                      fontWeight: 700,
                    }}
                  >
                    {unread}
                  </span>
                )}
              </button>
              {bellOpen && (
                <div className="card notif-pop">
                  <div className="card-head">
                    <strong style={{ fontSize: 13 }}>Notifications</strong>
                    <button className="btn btn-ghost btn-sm" onClick={() => setBellOpen(false)}>
                      <Icon name="x" size={13} />
                    </button>
                  </div>
                  {(notifications?.notifications || []).slice(0, 7).map((n: any) => (
                    <div key={n.id} className="alert-row" style={{ padding: '10px 14px' }}>
                      <div className={`alert-icon ${n.kind === 'alert' ? 'high' : n.kind === 'approval' ? 'medium' : 'low'}`}>
                        <Icon name={n.kind === 'alert' ? 'alert' : n.kind === 'success' ? 'check' : 'info'} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="t">{n.title}</div>
                        <div className="d truncate">{n.body}</div>
                        <div className="tiny muted mt-4">{timeAgo(n.created_at)}</div>
                      </div>
                    </div>
                  ))}
                  {!notifications?.notifications?.length && (
                    <div className="small muted" style={{ padding: 18 }}>Nothing needs your attention.</div>
                  )}
                </div>
              )}
            </div>
            <button className="btn btn-primary btn-sm new-order-btn" onClick={() => navigate('/app/orders/new')}>
              <Icon name="plus" size={14} />
              <span className="btn-text">New order</span>
            </button>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function RequireMember({ children }: { children: React.ReactNode }) {
  const { member, ready } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (ready && !member) navigate('/login', { replace: true });
  }, [ready, member, navigate]);
  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 120 }} /></div>;
  if (!member) return null;
  return <>{children}</>;
}

export function RequireLeader({ children }: { children: React.ReactNode }) {
  const { member, ready } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (ready && member && !isLeader(member)) navigate('/me', { replace: true });
    if (ready && !member) navigate('/login', { replace: true });
  }, [ready, member, navigate]);
  if (!ready) return <div className="page"><div className="skeleton" style={{ height: 120 }} /></div>;
  if (!member || !isLeader(member)) return null;
  return <>{children}</>;
}
