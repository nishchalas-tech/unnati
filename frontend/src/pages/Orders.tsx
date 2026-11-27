import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Bar, Empty, Icon, Pill, Spinner } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { dateShort, deadlineLabel, inr, num, statusTone, titleCase } from '../lib/format';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'intake', label: 'Intake' },
  { id: 'in_production', label: 'In production' },
  { id: 'quality', label: 'Quality' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'delivered', label: 'Delivered' },
];

export default function Orders() {
  const { data, loading } = useFetch<any>('/orders');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    let list = data?.orders || [];
    if (filter === 'live') list = list.filter((o: any) => !['delivered', 'cancelled'].includes(o.status));
    else if (filter !== 'all') list = list.filter((o: any) => o.status === filter);
    if (q.trim()) {
      const needle = q.toLowerCase();
      list = list.filter((o: any) =>
        [o.code, o.title, o.buyer_name, o.product_category].join(' ').toLowerCase().includes(needle),
      );
    }
    return list;
  }, [data, filter, q]);

  return (
    <AppShell crumbs={[{ label: 'Orders' }]}>
      <div className="page page-wide">
        <div className="page-head">
          <div>
            <div className="eyebrow">Order register</div>
            <h1>Every order, one record.</h1>
            <div className="sub">
              Quote, allocation, production, quality, earnings and payout live on the same order — so a
              change at inspection actually reaches the payment.
            </div>
          </div>
          <Link className="btn btn-primary" to="/app/orders/new">
            <Icon name="plus" size={14} /> Capture an order
          </Link>
        </div>

        <div className="row between wrap gap-12 mb-16">
          <div className="row gap-6 wrap">
            {FILTERS.map((f) => (
              <button key={f.id} className={`chip ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="search" style={{ width: 260 }}>
            <Icon name="search" />
            <input className="input input-sm" placeholder="Search code, buyer, product" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        <div className="card card-flush">
          {loading ? (
            <Spinner />
          ) : rows.length === 0 ? (
            <Empty title="No orders match" body="Try a different filter, or capture a new order from a voice note." icon="box" />
          ) : (
            <div className="table-wrap">
              <table className="tbl tbl-lg orders-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th className="hide-md">Category</th>
                    <th className="num hide-tab">Quantity</th>
                    <th className="num hide-tab">Offer</th>
                    <th className="hide-md">Viability</th>
                    <th>Status</th>
                    <th className="hide-sm" style={{ width: 130 }}>Progress</th>
                    <th className="hide-sm">Deadline</th>
                    <th className="hide-md">Flags</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o: any) => (
                    <tr key={o.id} className="row-click" onClick={() => (window.location.href = `/app/orders/${o.id}`)}>
                      <td>
                        <div className="cell-stack">
                          <span className="cell-main">{o.title}</span>
                          <span className="cell-sub">{o.code} · {o.buyer_name}</span>
                          <span className="cell-sub only-sm">
                            Due {dateShort(o.deadline)} · {o.delivered ? (o.on_time ? 'delivered on time' : 'delivered late') : deadlineLabel(o.deadline)}
                          </span>
                        </div>
                      </td>
                      <td className="small hide-md">{titleCase(o.product_category)}</td>
                      <td className="num hide-tab">{num(o.quantity)} {o.unit}</td>
                      <td className="num hide-tab">{inr(o.offered_price)}</td>
                      <td className="hide-md">
                        {o.recommendation ? (
                          <Pill tone={o.recommendation === 'viable' ? 'ok' : o.recommendation === 'thin' ? 'warn' : o.recommendation === 'unviable' ? 'danger' : 'neutral'}>
                            {titleCase(o.recommendation)}
                          </Pill>
                        ) : (
                          <span className="tiny muted">No cost sheet</span>
                        )}
                      </td>
                      <td><Pill tone={statusTone(o.status) as any} dot>{titleCase(o.status)}</Pill></td>
                      <td className="hide-sm">
                        <div className="row gap-8">
                          <div className="grow"><Bar value={o.progress_pct} thin /></div>
                          <span className="tiny muted num">{Math.round(o.progress_pct)}%</span>
                        </div>
                      </td>
                      <td className="small nowrap hide-sm">
                        {dateShort(o.deadline)}
                        <div className="tiny muted">
                          {o.delivered ? (o.on_time ? 'delivered on time' : 'delivered late') : deadlineLabel(o.deadline)}
                        </div>
                      </td>
                      <td className="hide-md">
                        <div className="row gap-4 wrap">
                          {o.open_exceptions > 0 && <span className="tag" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: '#eed2ca' }}>exception</span>}
                          {o.open_rework > 0 && <span className="tag" style={{ background: 'var(--warn-soft)', color: 'var(--warn)', borderColor: '#eddbb4' }}>rework</span>}
                          {o.on_time === false && o.delivered && <span className="tag">late</span>}
                          {o.delivered && o.on_time && <span className="tag" style={{ background: 'var(--ok-soft)', color: 'var(--ok)', borderColor: '#cfe3d8' }}>on time</span>}
                        </div>
                      </td>
                      <td className="right"><Icon name="chevronRight" size={14} className="muted" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid g3 mt-24">
          {[
            ['Quote before commitment', 'A cost sheet always precedes acceptance. Accepting below the approved margin requires a recorded reason.'],
            ['One plan, many versions', 'Approved allocation plans are never overwritten — a recovery creates a new version and keeps the old one auditable.'],
            ['Accepted quantity pays', 'Earnings are calculated from inspected quantities, not from what was reported as complete.'],
          ].map(([t, d]) => (
            <div className="panel" key={t}>
              <div className="row gap-8"><Icon name="info" size={14} className="muted" /><strong style={{ fontSize: 13 }}>{t}</strong></div>
              <p className="small muted mt-8" style={{ margin: 0 }}>{d}</p>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
