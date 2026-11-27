import { Link } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Bar, Gauge, Icon, Pill, Spinner, Stat, Avatar, Empty } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { dateShort, deadlineLabel, inr, num, pct, statusTone, timeAgo, titleCase } from '../lib/format';

export default function Dashboard() {
  const { member } = useAuth();
  const { data, loading, error } = useFetch<any>('/dashboard');
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  if (loading) {
    return (
      <AppShell crumbs={[{ label: 'Overview' }]}>
        <div className="page">
          <Spinner label="Loading the group's workspace" />
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell crumbs={[{ label: 'Overview' }]}>
        <div className="page">
          <div className="banner banner-danger"><Icon name="alert" />{error}</div>
        </div>
      </AppShell>
    );
  }

  const k = data.kpis;
  const alerts = data.alerts || [];
  const orders = data.orders || [];
  const reliability = data.reliability;
  const risks = data.risks || [];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <AppShell crumbs={[{ label: 'Overview' }]}>
      <div className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">{today}</div>
            <h1>{greeting}, {member?.name?.split(' ')[0]}.</h1>
            <div className="sub">
              {alerts.length
                ? `${alerts.length} item${alerts.length === 1 ? '' : 's'} need your decision. Nothing sensitive happens without you.`
                : 'Everything is on track. No approvals are pending.'}
            </div>
          </div>
          <div className="row gap-8">
            <Link className="btn btn-outline" to="/app/payouts">
              <Icon name="wallet" size={14} /> Payouts
            </Link>
            <Link className="btn btn-primary" to="/app/orders/new">
              <Icon name="plus" size={14} /> Capture an order
            </Link>
          </div>
        </div>

        <div className="grid g5">
          <Stat
            label="Active orders"
            value={k.active_orders}
            sub={`${inr(k.active_value, { compact: true })} order value in flight`}
            icon="box"
          />
          <Stat
            label="Awaiting your approval"
            value={inr(k.earnings_awaiting_approval, { compact: true })}
            sub="member earnings proposed"
            tone="accent"
            icon="wallet"
          />
          <Stat label="Units in production" value={num(k.units_in_production)} sub={`${k.members_active} members active`} icon="layers" />
          <Stat label="Open exceptions" value={k.open_exceptions + k.open_rework} sub={`${k.open_exceptions} disruption · ${k.open_rework} rework`} icon="alert" />
          <Stat label="Paid to members" value={inr(k.paid_to_members, { compact: true })} sub="sandbox settlements recorded" icon="rupee" />
        </div>

        <div className="grid g-2-1 mt-24" style={{ alignItems: 'start' }}>
          <div className="stack gap-24">
            <div className="card card-flush">
              <div className="card-head">
                <h3>Needs a decision</h3>
                <span className="pill pill-neutral">{alerts.length} open</span>
              </div>
              {alerts.length === 0 && (
                <Empty
                  title="Nothing pending"
                  body="Recovery approvals, rework closures and payout approvals appear here the moment they are needed."
                  icon="check"
                />
              )}
              {alerts.map((a: any, i: number) => {
                const href =
                  a.kind === 'approval' ? '/app/payouts'
                  : a.kind === 'query' ? '/app/payouts'
                  : a.kind === 'challenge' ? (a.order_id ? `/app/orders/${a.order_id}?tab=allocation` : '/app/orders')
                  : a.order_id ? `/app/orders/${a.order_id}` : '/app/orders';
                return (
                  <Link className="alert-row" to={href} key={i}>
                    <div className={`alert-icon ${a.level}`}>
                      <Icon
                        name={
                          a.kind === 'exception' ? 'alert'
                          : a.kind === 'rework' ? 'clipboard'
                          : a.kind === 'approval' ? 'lock'
                          : a.kind === 'query' ? 'message'
                          : 'scale'
                        }
                      />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="t">
                        {a.title}
                        {a.code && <span className="mono tiny muted" style={{ marginLeft: 8 }}>{a.code}</span>}
                      </div>
                      <div className="d">{a.detail}</div>
                    </div>
                    <span className="a">{a.action} <Icon name="chevronRight" size={11} /></span>
                  </Link>
                );
              })}
            </div>

            <div className="card card-flush">
              <div className="card-head">
                <h3>Live orders</h3>
                <Link className="more" to="/app/orders">All orders <Icon name="chevronRight" size={11} /></Link>
              </div>
              <div className="table-wrap">
                <table className="tbl live-orders-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Status</th>
                      <th style={{ width: 150 }}>Progress</th>
                      <th className="num hide-tab">Value</th>
                      <th>Deadline</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o: any) => (
                      <tr key={o.id} className="row-click" onClick={() => (window.location.href = `/app/orders/${o.id}`)}>
                        <td>
                          <div className="cell-stack">
                            <span className="cell-main">{o.title}</span>
                            <span className="cell-sub">{o.code} · {o.buyer_name}</span>
                          </div>
                        </td>
                        <td><Pill tone={statusTone(o.status) as any} dot>{titleCase(o.status)}</Pill></td>
                        <td>
                          <div className="row gap-8">
                            <div className="grow" style={{ minWidth: 60 }}><Bar value={o.progress_pct} thin /></div>
                            <span className="tiny muted num">{Math.round(o.progress_pct)}%</span>
                          </div>
                        </td>
                        <td className="num hide-tab">{inr(o.offered_price)}</td>
                        <td className="small nowrap">
                          {dateShort(o.deadline)}
                          <div className={`tiny ${o.days_to_deadline !== null && o.days_to_deadline < 3 ? 'strong' : 'muted'}`}
                               style={o.days_to_deadline !== null && o.days_to_deadline < 3 ? { color: 'var(--danger)' } : undefined}>
                            {deadlineLabel(o.deadline)}
                          </div>
                        </td>
                        <td className="right"><Icon name="chevronRight" size={14} className="muted" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {risks.length > 0 && (
              <div className="card card-pad">
                <div className="between mb-16">
                  <h3 style={{ fontSize: 16 }}>Deadline risk</h3>
                  <Pill tone="danger">{risks.length} at risk</Pill>
                </div>
                {risks.map((r: any) => (
                  <div key={r.order_id} className="row between" style={{ padding: '9px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{r.title}</div>
                      <div className="tiny muted">{r.code} · projected {dateShort(r.projected_finish)} against {dateShort(r.deadline)}</div>
                    </div>
                    <div className="row gap-8">
                      <Pill tone={r.level === 'critical' ? 'danger' : 'warn'}>{r.late_days}d late</Pill>
                      <Link className="btn btn-sm btn-outline" to={`/app/orders/${r.order_id}?tab=production`}>Open</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="stack gap-24">
            <div className="card card-pad">
              <div className="between">
                <h3 style={{ fontSize: 16 }}>Fulfilment reliability</h3>
                <Link className="more small" to="/app/reliability">Detail</Link>
              </div>
              <div className="row gap-16 mt-16">
                <Gauge value={reliability.on_time_pct} label={pct(reliability.on_time_pct)} sublabel="on time" size={118} />
                <div className="grow">
                  <div className="row between small"><span className="muted">Orders completed</span><strong className="num">{reliability.orders_completed}</strong></div>
                  <div className="row between small mt-8"><span className="muted">Acceptance rate</span><strong className="num">{pct(reliability.acceptance_rate_pct, 1)}</strong></div>
                  <div className="row between small mt-8"><span className="muted">On-time streak</span><strong className="num">{reliability.current_on_time_streak}</strong></div>
                  <div className="row between small mt-8"><span className="muted">Rework incidents</span><strong className="num">{reliability.rework_incidents}</strong></div>
                </div>
              </div>
              <div className="inset mt-16 small muted">
                Built from recorded deliveries. Shared only with consent, and never used as a credit score.
              </div>
            </div>

            <div className="card card-pad">
              <h3 style={{ fontSize: 16 }} className="mb-8">Group control</h3>
              <p className="small muted" style={{ marginBottom: 14 }}>
                Four states are kept apart so nobody can mistake a proposal for a payment.
              </p>
              {[
                ['Calculated', 'System result from accepted quantities'],
                ['Proposed', 'Prepared for the group to review'],
                ['Group approved', 'Two designated approvers'],
                ['Paid / failed / partial', 'Sandbox status recorded separately'],
              ].map(([t, d], i) => (
                <div key={t} className="row gap-10" style={{ padding: '7px 0' }}>
                  <span
                    style={{
                      width: 20, height: 20, borderRadius: '50%', display: 'grid', placeItems: 'center',
                      fontSize: 10.5, fontWeight: 700,
                      background: i === 3 ? 'var(--ok-soft)' : 'var(--paper-2)',
                      color: i === 3 ? 'var(--ok)' : 'var(--ink-3)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    {i + 1}
                  </span>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{t}</div>
                    <div className="tiny muted">{d}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="card card-flush">
              <div className="card-head"><h3 style={{ fontSize: 16 }}>Recent activity</h3></div>
              <div style={{ padding: '8px 18px 16px' }}>
                {(data.recent_audit || []).map((a: any) => (
                  <div key={a.id} className="row gap-10 between" style={{ padding: '7px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                    <div className="row gap-8" style={{ minWidth: 0 }}>
                      <Avatar name={a.actor} size="sm" accent="teal" />
                      <div style={{ minWidth: 0 }}>
                        <div className="small truncate">{titleCase(a.action.replace('.', ' — '))}</div>
                        <div className="tiny muted">{a.actor}</div>
                      </div>
                    </div>
                    <span className="tiny muted nowrap">{timeAgo(a.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
