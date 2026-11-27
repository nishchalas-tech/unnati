import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Icon, Pill, Spinner, Empty, Avatar, useToast } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { post } from '../lib/api';
import { inr, timeAgo, titleCase } from '../lib/format';

export default function Payouts() {
  const toast = useToast();
  const { data, loading, reload } = useFetch<any>('/payouts');
  const [reply, setReply] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const orders = data?.orders || [];
  const queries = data?.queries || [];
  const openQueries = queries.filter((q: any) => q.status === 'open');

  const proposed = orders.reduce((a: number, o: any) => a + (o.proposed_total || 0), 0);
  const paid = orders.reduce((a: number, o: any) => a + (o.paid_total || 0), 0);
  const stateOf = (o: any) => {
    const st = o.statuses || {};
    if (o.proposed_total > 0 && o.paid_total >= o.proposed_total - 0.01) return 'paid';
    if (o.paid_total > 0 || st.partial) return 'partial';
    if (st.approved) return 'approved';
    if (st.proposed) return 'proposed';
    if (st.paid) return 'paid';
    return 'calculated';
  };

  async function sendReply(id: number) {
    if (!reply[id]?.trim()) return;
    setBusy(id);
    try {
      await post(`/queries/${id}/reply`, { reply: reply[id] });
      toast.push('Reply sent to the member. It stays attached to her earnings record.', 'ok');
      setReply({ ...reply, [id]: '' });
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppShell crumbs={[{ label: 'Payouts' }]}>
      <div className="page page-wide">
        <div className="page-head">
          <div>
            <div className="eyebrow">Money & governance</div>
            <h1>Payouts the group controls.</h1>
            <div className="sub">
              Calculated, proposed, group-approved and paid are four separate states. Two designated
              approvers are required, and execution is recorded separately from approval.
            </div>
          </div>
          <Pill tone="danger" dot>Sandbox settlements only</Pill>
        </div>

        <div className="grid g4 mb-24">
          <div className="stat stat-accent"><span className="k">Proposed in total</span><span className="v">{inr(proposed, { compact: true })}</span><span className="s">across {orders.length} orders</span></div>
          <div className="stat"><span className="k">Executed</span><span className="v">{inr(paid, { compact: true })}</span><span className="s">sandbox transfers</span></div>
          <div className="stat"><span className="k">Awaiting approval</span><span className="v">{orders.filter((o: any) => ['proposed', 'calculated'].includes(stateOf(o))).length}</span><span className="s">orders in the queue</span></div>
          <div className="stat"><span className="k">Member questions</span><span className="v">{openQueries.length}</span><span className="s">open passbook queries</span></div>
        </div>

        <div className="grid g-3-2 payouts-grid" style={{ alignItems: 'start' }}>
          <div className="card card-flush">
            <div className="card-head">
              <h3>Payout ledger</h3>
              <span className="tiny muted">Every order with recorded earnings</span>
            </div>
            {loading ? (
              <Spinner />
            ) : orders.length === 0 ? (
              <Empty title="No payouts yet" body="Calculate earnings on an order and it will appear here for approval." icon="wallet" />
            ) : (
              <div className="table-wrap">
                <table className="tbl tbl-lg payouts-table">
                  <thead>
                    <tr><th>Order</th><th className="num">Members</th><th className="num">Proposed</th><th className="num">Paid</th><th className="num">Approvals</th><th>State</th><th /></tr>
                  </thead>
                  <tbody>
                    {orders.map((o: any) => {
                      const state = stateOf(o);
                      return (
                        <tr key={o.order.id}>
                          <td>
                            <div className="cell-stack">
                              <span className="cell-main">{o.order.title}</span>
                              <span className="cell-sub">{o.order.code} · {o.order.buyer_name}</span>
                            </div>
                          </td>
                          <td className="num">{o.members}</td>
                          <td className="num">{inr(o.proposed_total)}</td>
                          <td className="num">{inr(o.paid_total)}</td>
                          <td className="num">{o.approvals}/2</td>
                          <td><Pill tone={state === 'paid' ? 'ok' : state === 'partial' ? 'warn' : state === 'approved' ? 'gold' : 'neutral'}>
                            {titleCase(state)}
                          </Pill></td>
                          <td className="right">
                            <Link className="btn btn-sm btn-outline" to={`/app/orders/${o.order.id}?tab=payout`}>
                              Open <Icon name="chevronRight" size={11} />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card card-flush">
            <div className="card-head">
              <h3>Member questions</h3>
              {openQueries.length > 0 && <Pill tone="warn">{openQueries.length} open</Pill>}
            </div>
            <div style={{ maxHeight: 520, overflowY: 'auto' }}>
              {queries.length === 0 && <Empty title="No questions" body="When a member asks about her earnings, the question appears here." icon="message" />}
              {queries.map((q: any) => (
                <div key={q.id} style={{ padding: '14px 18px', borderBottom: '1px solid var(--line-soft)' }}>
                  <div className="row gap-8">
                    <Avatar name={q.member} size="sm" />
                    <div style={{ minWidth: 0 }}>
                      <div className="small strong">{q.member}</div>
                      <div className="tiny muted">{titleCase(q.topic)} question · {timeAgo(q.created_at)}</div>
                    </div>
                    <Pill tone={q.status === 'answered' ? 'ok' : 'warn'}>{q.status}</Pill>
                  </div>
                  <p className="small mt-8" style={{ margin: 0 }}>"{q.message}"</p>
                  {q.reply ? (
                    <div className="inset mt-8">
                      <div className="tiny muted">Your reply</div>
                      <div className="small">{q.reply}</div>
                    </div>
                  ) : (
                    <div className="row gap-6 mt-8">
                      <input
                        className="input input-sm grow"
                        placeholder="Reply so she can understand the amount…"
                        value={reply[q.id] || ''}
                        onChange={(e) => setReply({ ...reply, [q.id]: e.target.value })}
                      />
                      <button className="btn btn-sm btn-primary" onClick={() => sendReply(q.id)} disabled={busy === q.id}>
                        Send
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid g3 mt-24">
          {[
            ['No percentage cut', 'The group is never charged a share of a woman’s earnings. Institutional payers fund deployment.'],
            ['No hidden deductions', 'Every adjustment appears on the member statement with a written reason.'],
            ['No AI payment authority', 'A model may explain a payout. It can never release one.'],
          ].map(([t, d]) => (
            <div className="panel" key={t}>
              <div className="row gap-8"><Icon name="lock" size={14} className="muted" /><strong style={{ fontSize: 13 }}>{t}</strong></div>
              <p className="small muted mt-8" style={{ margin: 0 }}>{d}</p>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
