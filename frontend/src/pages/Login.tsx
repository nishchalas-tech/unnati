import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, isLeader } from '../lib/auth';
import { ApiError } from '../lib/api';
import { BrandMark, Icon } from '../components/ui';
import { LangToggle } from '../lib/i18n';

const DEMO = [
  { name: 'Kavya Gowda', role: 'President · leader', phone: '9000000001', pin: '1234', accent: 'ochre' },
  { name: 'Rukmini B', role: 'Secretary · second approver', phone: '9000000004', pin: '1234', accent: 'terracotta' },
  { name: 'Lakshmi Devi', role: 'Member · stitching', phone: '9000000002', pin: '1111', accent: 'indigo' },
  { name: 'Bhagya', role: 'Member · finishing', phone: '9000000008', pin: '1111', accent: 'sage' },
];

export default function Login() {
  const { login, member } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (member) navigate(isLeader(member) ? '/app' : '/me', { replace: true });
  }, [member, navigate]);

  async function submit(nextPhone = phone, nextPin = pin) {
    setBusy(true);
    setError(null);
    try {
      const me = await login(nextPhone, nextPin);
      navigate(isLeader(me) ? '/app' : '/me');
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <aside className="login-aside">
        <div>
          <Link to="/" className="lp-brand" style={{ textDecoration: 'none' }}>
            <BrandMark size={34} />
            <span className="n">UNNATI</span>
          </Link>
          <p style={{ color: '#9db0a7', fontSize: 12.5, marginTop: 10, letterSpacing: '.04em' }}>
            COLLECTIVE PRODUCTION. TRANSPARENT EARNINGS.
          </p>
          <h2 className="mt-32">
            One order.
            <br />
            Six connected promises.
          </h2>
          <div className="pts">
            {[
              'Price the order before accepting it, with a deterministic cost sheet.',
              'Allocate work with a written reason every member can question.',
              'Recover from disruptions with options the leader approves.',
              'Trace quality and rework to the batch, task and person.',
              'Let every member hear her own earnings explained.',
              'Keep payout authority with the group, always.',
            ].map((t) => (
              <div className="pt" key={t}>
                <Icon name="check" size={15} />
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 11.5, color: '#7d958c', lineHeight: 1.6 }}>
          Prototype build · Ganga Mahila Okkuta, Bidadi. Payments run through a sandbox and are
          labelled as such throughout.
        </div>
      </aside>

      <main className="login-main">
        <div className="login-card">
          <div className="between">
            <div>
              <div className="eyebrow">Sign in</div>
              <h1 style={{ fontSize: 28 }}>Welcome back</h1>
            </div>
            <LangToggle compact />
          </div>
          <p className="small muted mt-8">
            Leaders use their phone number and a 4-digit PIN. Members can sign in the same way, or a
            facilitator can sign them in on a shared phone.
          </p>

          <form
            className="mt-24"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="field mb-16">
              <label htmlFor="phone">Phone number</label>
              <input
                id="phone"
                className="input"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="9000000001"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="field mb-16">
              <label htmlFor="pin">PIN</label>
              <input
                id="pin"
                className="input"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
            </div>
            {error && (
              <div className="banner banner-danger mb-16">
                <Icon name="alert" />
                <div>{error}</div>
              </div>
            )}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy || !phone || !pin}>
              {busy ? 'Signing in…' : 'Sign in'}
              {!busy && <Icon name="chevronRight" size={15} />}
            </button>
          </form>

          <div className="divider-label mt-24">Demo accounts</div>
          <div className="mt-12">
            {DEMO.map((d) => (
              <button
                key={d.phone}
                className="demo-account"
                onClick={() => {
                  setPhone(d.phone);
                  setPin(d.pin);
                  submit(d.phone, d.pin);
                }}
              >
                <span className={`avatar accent-${d.accent}`}>
                  {d.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="nm" style={{ display: 'block' }}>{d.name}</span>
                  <span className="rl">{d.role} · PIN {d.pin}</span>
                </span>
                <Icon name="chevronRight" size={14} className="muted" />
              </button>
            ))}
          </div>
          <p className="tiny muted mt-16">
            Seed data is illustrative: a 15-member group in Ramanagara with live orders, inspections,
            earnings and three completed deliveries behind the reliability profile.
          </p>
        </div>
      </main>
    </div>
  );
}
