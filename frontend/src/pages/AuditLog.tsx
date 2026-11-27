import { Fragment, useMemo, useState } from 'react';
import { AppShell } from '../components/Layout';
import { Empty, Icon, Pill, Spinner, Chip } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { dateTime, titleCase, timeAgo } from '../lib/format';

const GROUPS: Array<{ key: string; label: string; actions: string[] }> = [
  { key: '', label: 'Everything', actions: [] },
  { key: 'order', label: 'Orders', actions: ['order'] },
  { key: 'quote', label: 'Quotes', actions: ['quote', 'cost_line'] },
  { key: 'allocation', label: 'Allocation', actions: ['allocation', 'challenge'] },
  { key: 'production', label: 'Production', actions: ['production', 'progress', 'recovery', 'sync', 'exception'] },
  { key: 'quality', label: 'Quality', actions: ['inspection', 'quality', 'rework'] },
  { key: 'money', label: 'Money', actions: ['earnings', 'payout', 'payment'] },
  { key: 'reliability', label: 'Reliability', actions: ['reliability', 'delivery'] },
  { key: 'governance', label: 'Governance', actions: ['group', 'rate_card', 'member', 'auth'] },
];

function actionTone(action: string): string {
  if (action.includes('approved') || action.includes('accepted') || action.includes('paid')) return 'ok';
  if (action.includes('rejected') || action.includes('failed') || action.includes('declined')) return 'danger';
  if (action.includes('challenge') || action.includes('rework')) return 'warn';
  return 'neutral';
}

export default function AuditLog() {
  const { data, loading } = useFetch<any>('/audit?limit=300');
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  const entries = data?.entries || [];
  const filtered = useMemo(() => {
    const g = GROUPS.find((x) => x.key === group);
    return entries.filter((e: any) => {
      const inGroup = !g || g.actions.length === 0 || g.actions.some((a) => e.action.startsWith(a));
      const text = `${e.actor} ${e.action} ${e.entity_type} ${JSON.stringify(e.detail || {})}`.toLowerCase();
      return inGroup && (!q || text.includes(q.toLowerCase()));
    });
  }, [entries, group, q]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of entries) {
      for (const g of GROUPS) {
        if (!g.key) continue;
        if (g.actions.some((a) => e.action.startsWith(a))) c[g.key] = (c[g.key] || 0) + 1;
      }
    }
    return c;
  }, [entries]);

  return (
    <AppShell crumbs={[{ label: 'Audit trail' }]}>
      <div className="page page-wide">
        <div className="page-head">
          <div>
            <div className="eyebrow">Governance</div>
            <h1>Every decision, with who made it.</h1>
            <div className="sub">
              The group, not the model, is accountable. Quotes, allocations, recovery plans, payouts and
              consent shares are all written here — append-only, in order.
            </div>
          </div>
          <Pill tone="neutral" dot>
            {filtered.length} of {entries.length} events
            {group ? ` · ${GROUPS.find((g) => g.key === group)?.label ?? group}` : ''}
            {q ? ` · “${q}”` : ''}
          </Pill>
        </div>

        <div className="filter-bar">
          <div className="row gap-6 wrap">
            {GROUPS.map((g) => (
              <Chip key={g.key} active={group === g.key} onClick={() => setGroup(g.key)}>
                {g.label}
                {g.key && counts[g.key] ? <span className="chip-count">{counts[g.key]}</span> : null}
              </Chip>
            ))}
          </div>
          <div className="search-box">
            <Icon name="search" size={14} />
            <input placeholder="Search actor, action or detail…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        <div className="card card-flush">
          {loading ? <Spinner /> : entries.length === 0 ? (
            <Empty
              title="The trail starts with your first decision"
              body="Prepare a quote, approve a plan or record a delivery. Each action is written here with the person who made it."
              icon="clock"
            />
          ) : filtered.length === 0 ? (
            <Empty title="Nothing matches" body="Try a different filter, or clear the search." icon="list" />
          ) : (
            <div className="table-wrap">
              <table className="tbl tbl-tight audit-table">
                <thead>
                  <tr><th style={{ width: 150 }}>When</th><th style={{ width: 140 }}>Actor</th><th>Action</th><th>Object</th><th style={{ width: 80 }}>Order</th><th style={{ width: 28 }} /></tr>
                </thead>
                <tbody>
                  {filtered.map((e: any) => (
                    <Fragment key={e.id}>
                      <tr className="row-click" onClick={() => setOpen(open === e.id ? null : e.id)}>
                        <td className="tiny">
                          <div>{dateTime(e.created_at)}</div>
                          <div className="muted">{timeAgo(e.created_at)}</div>
                        </td>
                        <td className="small">{e.actor || 'system'}</td>
                        <td>
                          <div className="row gap-8">
                            <Pill tone={actionTone(e.action) as any}>{e.action}</Pill>
                            {e.detail && Object.keys(e.detail).length > 0 && (
                              <span className="tiny muted">{Object.keys(e.detail).length} field{Object.keys(e.detail).length === 1 ? '' : 's'}</span>
                            )}
                          </div>
                        </td>
                        <td className="small muted">{titleCase(e.entity_type)} #{e.entity_id ?? '—'}</td>
                        <td className="small muted">{e.order_id ? `#${e.order_id}` : '—'}</td>
                        <td><Icon name={open === e.id ? 'chevronDown' : 'chevronRight'} size={13} className="muted" /></td>
                      </tr>
                      {open === e.id && (
                        <tr className="row-detail">
                          <td colSpan={6}>
                            {e.detail && Object.keys(e.detail).length > 0 ? (
                              <div className="kv-grid">
                                {Object.entries(e.detail).map(([k, v]: any) => (
                                  <div className="kv" key={k}>
                                    <span className="kv-k">{k.replace(/_/g, ' ')}</span>
                                    <span className="kv-v">
                                      {typeof v === 'object' ? <code className="code-inline">{JSON.stringify(v)}</code> : String(v)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="tiny muted">No structured detail recorded for this event.</span>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card-note mt-16">
          <Icon name="info" size={13} />
          <span>
            Entries are written by the server when an action succeeds, so the trail cannot be edited from
            the browser. Sensitive member data is limited to the identifiers needed to audit the decision.
          </span>
        </div>
      </div>
    </AppShell>
  );
}
