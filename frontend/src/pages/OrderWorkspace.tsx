import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Bar, Icon, Pill, Spinner, useToast } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { post } from '../lib/api';
import { dateShort, deadlineLabel, inr, num, statusTone, titleCase } from '../lib/format';
import QuoteTab from '../components/workspace/QuoteTab';
import AllocationTab from '../components/workspace/AllocationTab';
import ProductionTab from '../components/workspace/ProductionTab';
import QualityTab from '../components/workspace/QualityTab';
import EarningsTab from '../components/workspace/EarningsTab';
import PayoutTab from '../components/workspace/PayoutTab';
import RecordTab from '../components/workspace/RecordTab';

const STAGES = [
  { id: 'quote', label: 'Quote', statuses: ['intake', 'quoted'] },
  { id: 'allocation', label: 'Allocate', statuses: ['accepted', 'allocated'] },
  { id: 'production', label: 'Produce', statuses: ['in_production'] },
  { id: 'quality', label: 'Inspect', statuses: ['quality'] },
  { id: 'earnings', label: 'Earn', statuses: ['earnings'] },
  { id: 'payout', label: 'Pay', statuses: ['payout_approved', 'paid'] },
  { id: 'record', label: 'Record', statuses: ['delivered'] },
];

export default function OrderWorkspace() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'quote';
  const toast = useToast();
  const { data: w, loading, error, reload } = useFetch<any>(`/orders/${id}`);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  const flowIndex = useMemo(() => {
    if (!w) return 0;
    const idx = STAGES.findIndex((s) => s.statuses.includes(w.order.status));
    return idx === -1 ? 0 : idx;
  }, [w]);

  if (loading) {
    return (
      <AppShell crumbs={[{ label: 'Orders', to: '/app/orders' }, { label: 'Order' }]}>
        <div className="page"><Spinner label="Opening the order record" /></div>
      </AppShell>
    );
  }
  if (error || !w) {
    return (
      <AppShell crumbs={[{ label: 'Orders', to: '/app/orders' }, { label: 'Order' }]}>
        <div className="page"><div className="banner banner-danger"><Icon name="alert" />{error || 'Order not found'}</div></div>
      </AppShell>
    );
  }

  const o = w.order;
  const openExceptions = (w.exceptions || []).filter((e: any) => !e.resolved);
  const openRework = (w.quality.reworks || []).filter((r: any) => r.status === 'open' || r.status === 'in_progress');

  const tabs = [
    { id: 'quote', label: 'Quote & costing', icon: 'rupee', badge: w.quote?.recommendation === 'unviable' ? '!' : null },
    { id: 'allocation', label: 'Allocation', icon: 'users', badge: w.challenges?.filter((c: any) => c.status === 'open').length || null },
    { id: 'production', label: 'Production', icon: 'layers', badge: openExceptions.length || null },
    { id: 'quality', label: 'Quality', icon: 'clipboard', badge: openRework.length || null },
    { id: 'earnings', label: 'Earnings', icon: 'wallet', badge: null },
    { id: 'payout', label: 'Payout', icon: 'lock', badge: null },
    { id: 'record', label: 'Delivery & audit', icon: 'shield', badge: null },
  ];

  async function startProduction() {
    setStarting(true);
    try {
      await post(`/orders/${id}/start-production`);
      toast.push('Production started. Members can now report progress — including offline.', 'ok');
      reload(true);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setStarting(false);
    }
  }

  return (
    <AppShell
      crumbs={[
        { label: 'Orders', to: '/app/orders' },
        { label: o.code, short: `Order ${o.code.slice(-3)}` },
      ]}
    >
      <div className="page page-wide">
        <div className="order-head">
          <div className="between wrap" style={{ alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0 }}>
              <div className="row gap-10 wrap">
                <span className="order-code">{o.code}</span>
                <Pill tone={statusTone(o.status) as any} dot>{titleCase(o.status)}</Pill>
                {w.quote?.recommendation && (
                  <Pill tone={w.quote.recommendation === 'viable' ? 'ok' : w.quote.recommendation === 'thin' ? 'warn' : 'danger'}>
                    {titleCase(w.quote.recommendation)} quote
                  </Pill>
                )}
                {openExceptions.length > 0 && <Pill tone="danger">{openExceptions.length} disruption</Pill>}
              </div>
              <h1 className="order-title">{o.title}</h1>
              <div className="small muted">
                {o.buyer_name} · {titleCase(o.product_category)} · captured {dateShort(o.created_at)} via {o.channel}
              </div>
            </div>
            <div className="row gap-8">
              {o.status === 'allocated' && (
                <button className="btn btn-primary" onClick={startProduction} disabled={starting}>
                  <Icon name="play" size={13} /> {starting ? 'Starting…' : 'Start production'}
                </button>
              )}
              <Link className="btn btn-outline" to={`/app/orders/${id}?tab=record`}>
                <Icon name="clock" size={14} /> Audit
              </Link>
            </div>
          </div>

          <div className="order-meta">
            <div className="m"><span className="k">Quantity</span><span className="v num">{num(o.quantity)} {o.unit}</span></div>
            <div className="m"><span className="k">Buyer offer</span><span className="v num">{inr(o.offered_price)}</span></div>
            <div className="m"><span className="k">Total cost</span><span className="v num">{w.quote ? inr(w.quote.total_cost) : '—'}</span></div>
            <div className="m">
              <span className="k">Surplus</span>
              <span className="v num" style={{ color: (w.quote?.surplus ?? 0) < 0 ? 'var(--danger)' : 'var(--ok)' }}>
                {w.quote ? inr(w.quote.surplus) : '—'}
              </span>
            </div>
            <div className="m">
              <span className="k">Deadline</span>
              <span className="v">{dateShort(o.deadline)} <span className="tiny muted">· {deadlineLabel(o.deadline)}</span></span>
            </div>
            <div className="m" style={{ minWidth: 170 }}>
              <span className="k">Progress</span>
              <div className="row gap-8 mt-4">
                <div style={{ width: 108 }}><Bar value={o.progress_pct} thin /></div>
                <span className="small strong num">{Math.round(o.progress_pct)}%</span>
              </div>
            </div>
          </div>

          <div className="row gap-0 mt-16 order-steps">
            {STAGES.map((s, i) => {
              const done = i < flowIndex;
              const current = i === flowIndex;
              return (
                <button
                  key={s.id}
                  className="row gap-6"
                  onClick={() => setParams({ tab: s.id })}
                  style={{
                    background: 'none', border: 0, cursor: 'pointer', padding: '2px 14px 2px 0',
                    color: done ? 'var(--ok)' : current ? 'var(--forest)' : 'var(--muted)',
                    fontSize: 11.5, fontWeight: done || current ? 650 : 500, letterSpacing: '.02em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={{
                      width: 16, height: 16, borderRadius: '50%', display: 'grid', placeItems: 'center',
                      border: `1px solid ${done ? 'var(--ok)' : current ? 'var(--forest)' : 'var(--line-strong)'}`,
                      background: done ? 'var(--ok)' : current ? 'var(--forest)' : 'transparent',
                      color: '#fff', fontSize: 9,
                    }}
                  >
                    {done ? <Icon name="check" size={9} /> : ''}
                  </span>
                  {s.label}
                  {i < STAGES.length - 1 && <span style={{ color: 'var(--line-strong)', marginLeft: 10 }}>—</span>}
                </button>
              );
            })}
          </div>
        </div>

        {(openExceptions.length > 0 || openRework.length > 0) && (
          <div className="banner banner-warn mb-16">
            <Icon name="alert" />
            <div className="grow">
              <div className="banner-title">
                {openExceptions.length > 0
                  ? 'A production disruption needs a decision'
                  : 'Rework is open on an inspected batch'}
              </div>
              <div>
                {openExceptions.map((e: any) => `${e.member_name} reported ${e.type?.replace('_', ' ')}. `)}
                {openRework.length > 0 && `${openRework.length} rework task(s) pending. `}
                Nothing has been changed automatically.
              </div>
            </div>
            <button className="btn btn-sm btn-accent" onClick={() => setParams({ tab: openExceptions.length ? 'production' : 'quality' })}>
              Review
            </button>
          </div>
        )}

        {w.quote && w.quote.recommendation === 'unviable' && o.status !== 'delivered' && (
          <div className="banner banner-danger mb-16">
            <Icon name="alert" />
            <div>
              <div className="banner-title">This offer does not cover the recorded cost</div>
              {w.quote.warning}
            </div>
          </div>
        )}

        <div className="workspace-bar">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className="tab"
                onClick={() => setParams({ tab: t.id })}
              >
                <Icon name={t.icon} size={13} />
                {t.label}
                {t.badge ? <span className="count" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', borderColor: '#eed2ca' }}>{t.badge}</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div key={tab} className="fade-in">
          {tab === 'quote' && <QuoteTab w={w} reload={reload} />}
          {tab === 'allocation' && <AllocationTab w={w} reload={reload} />}
          {tab === 'production' && <ProductionTab w={w} reload={reload} />}
          {tab === 'quality' && <QualityTab w={w} reload={reload} />}
          {tab === 'earnings' && <EarningsTab w={w} reload={reload} />}
          {tab === 'payout' && <PayoutTab w={w} reload={reload} />}
          {tab === 'record' && <RecordTab w={w} reload={reload} />}
        </div>
      </div>
    </AppShell>
  );
}
