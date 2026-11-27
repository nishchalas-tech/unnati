import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Bar, Field, Icon, Modal, Pill, Spinner, Empty, useToast } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { post } from '../lib/api';
import { num, pct, dateShort, titleCase } from '../lib/format';

export default function Reliability() {
  const toast = useToast();
  const { data: profile, loading, reload } = useFetch<any>('/reliability');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareForm, setShareForm] = useState({ order_id: '', party: '', scope: 'delivery summary' });
  const [shared, setShared] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const records = profile?.records || [];

  async function doShare() {
    setBusy(true);
    try {
      const res = await post('/reliability/share', {
        order_id: Number(shareForm.order_id),
        party: shareForm.party,
        scope: shareForm.scope,
      });
      setShared({ token: res.share_token, party: res.shared_with?.[res.shared_with.length - 1]?.party || shareForm.party });
      toast.push('Consent recorded and link created. The report exposes no member financial data.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  const shareUrl = shared ? `${window.location.origin}/r/${shared.token}` : '';

  return (
    <AppShell crumbs={[{ label: 'Reliability' }]}>
      <div className="page page-wide">
        <div className="page-head">
          <div>
            <div className="eyebrow">Evidence, not advertising</div>
            <h1>Reliability the group can prove.</h1>
            <div className="sub">
              Built only from recorded orders, inspections and buyer-confirmed deliveries. This is not a
              credit score — it is evidence a buyer or federation can trust, shared only with consent.
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => { setShared(null); setShareOpen(true); }} disabled={!records.length}>
            <Icon name="share" size={14} /> Share with consent
          </button>
        </div>

        {loading ? <Spinner /> : !profile || records.length === 0 ? (
          <Empty
            title="No delivery history yet"
            body="Record a delivery on a completed order. The profile fills itself from facts — you never type a reliability number."
            icon="shield"
            action={<Link className="btn btn-primary" to="/app/orders">Go to orders</Link>}
          />
        ) : (
          <>
            <div className="grid g4 mb-24">
              <div className="stat stat-accent">
                <span className="k">On-time delivery</span>
                <span className="v">{pct(profile.on_time_pct)}</span>
                <span className="s">{profile.on_time_orders} of {profile.orders_completed} orders</span>
              </div>
              <div className="stat">
                <span className="k">Acceptance rate</span>
                <span className="v">{pct(profile.acceptance_rate_pct)}</span>
                <span className="s">{num(profile.units_accepted)} of {num(profile.units_delivered)} units</span>
              </div>
              <div className="stat">
                <span className="k">Current streak</span>
                <span className="v">{profile.current_on_time_streak}</span>
                <span className="s">consecutive on-time orders</span>
              </div>
              <div className="stat">
                <span className="k">Rework incidents</span>
                <span className="v">{profile.rework_incidents}</span>
                <span className="s">{profile.buyer_confirmed_orders} buyer-confirmed</span>
              </div>
            </div>

            <div className="grid g-2-1" style={{ alignItems: 'start' }}>
              <div className="card card-flush">
                <div className="card-head">
                  <h3>Delivery history</h3>
                  <span className="tiny muted">Newest first · {records.length} records</span>
                </div>
                <div className="table-wrap">
                  <table className="tbl tbl-nowrap reliability-table">
                    <thead>
                      <tr><th>Order</th><th>Category</th><th className="num">Delivered</th><th className="num">Accepted</th><th className="num">Rejected</th><th>Dates</th><th>Outcome</th></tr>
                    </thead>
                    <tbody>
                      {records.map((r: any) => (
                        <tr key={r.order_id}>
                          <td>
                            <div className="cell-stack">
                              <span className="cell-main">{r.code}</span>
                              <span className="cell-sub">{r.title} · {r.buyer}</span>
                            </div>
                          </td>
                          <td className="small muted">{titleCase(r.category)}</td>
                          <td className="num">{num(r.delivered_qty)}</td>
                          <td className="num">{num(r.accepted_qty)}</td>
                          <td className="num">
                            <span style={{ color: r.rejected_qty ? 'var(--danger)' : undefined }}>{num(r.rejected_qty)}</span>
                          </td>
                          <td className="tiny">
                            <div>{dateShort(r.delivery_date)}</div>
                            <div className="muted">due {dateShort(r.deadline)}</div>
                          </td>
                          <td>
                            <div className="row gap-4 wrap">
                              <Pill tone={r.on_time ? 'ok' : 'warn'}>{r.on_time ? 'On time' : 'Late'}</Pill>
                              {r.rework_count > 0 && <Pill tone="warn">{r.rework_count} rework</Pill>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="stack-16">
                <div className="card">
                  <div className="card-head"><h3>Quality record</h3></div>
                  <div className="card-body">
                  <div className="stack-14">
                    <div>
                      <div className="row between tiny muted mb-4"><span>Accepted units</span><span>{num(profile.units_accepted)}</span></div>
                      <Bar value={profile.acceptance_rate_pct} tone="forest" />
                    </div>
                    <div>
                      <div className="row between tiny muted mb-4"><span>On-time orders</span><span>{profile.on_time_orders}/{profile.orders_completed}</span></div>
                      <Bar value={profile.on_time_pct} tone="ochre" />
                    </div>
                    <div>
                      <div className="row between tiny muted mb-4"><span>Buyer confirmed</span><span>{profile.buyer_confirmed_orders}/{profile.orders_completed}</span></div>
                      <Bar value={(profile.buyer_confirmed_orders / profile.orders_completed) * 100} tone="sage" />
                    </div>
                  </div>
                  <div className="card-note mt-16">
                    <Icon name="info" size={13} />
                    <span>{profile.evidence_note}</span>
                  </div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-head"><h3>Categories proven</h3></div>
                  <div className="card-body">
                  <div className="stack-10">
                    {Object.entries(profile.categories).map(([cat, count]: any) => (
                      <div className="row between small" key={cat}>
                        <span>{cat}</span>
                        <Pill tone="neutral">{count} order{count === 1 ? '' : 's'}</Pill>
                      </div>
                    ))}
                  </div>
                  </div>
                </div>

                <div className="panel">
                  <div className="row gap-8"><Icon name="lock" size={14} /></div>
                  <p className="small muted mt-8" style={{ margin: 0 }}>
                    Sharing creates a read-only public link with the delivery facts only. Names, phone
                    numbers and earnings are never included, and the group can describe the scope of
                    consent in words.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Share the reliability profile"
        subtitle="The group decides who sees its record. Consent is recorded in the audit trail."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setShareOpen(false)}>Close</button>
            {!shared ? (
              <button className="btn btn-primary" onClick={doShare} disabled={busy || !shareForm.order_id || !shareForm.party}>
                {busy ? 'Creating link…' : 'Record consent & create link'}
              </button>
            ) : (
              <Link className="btn btn-outline" to={`/r/${shared.token}`} target="_blank">Open report</Link>
            )}
          </>
        }
      >
        {!shared ? (
          <>
            <Field label="Delivery record">
              <select className="select" value={shareForm.order_id} onChange={(e) => setShareForm({ ...shareForm, order_id: e.target.value })}>
                <option value="">Choose an order…</option>
                {records.map((r: any) => (
                  <option key={r.order_id} value={r.order_id}>{r.code} — {r.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Sharing with" hint="Buyer, federation, livelihood mission or bank — the group names the party.">
              <input className="input" value={shareForm.party} onChange={(e) => setShareForm({ ...shareForm, party: e.target.value })} placeholder="e.g. District Livelihood Mission, Bidar" />
            </Field>
            <Field label="Scope of consent">
              <select className="select" value={shareForm.scope} onChange={(e) => setShareForm({ ...shareForm, scope: e.target.value })}>
                <option>delivery summary</option>
                <option>delivery summary + quality outcomes</option>
                <option>full fulfilment record</option>
              </select>
            </Field>
            <div className="card-note mt-12">
              <Icon name="info" size={13} />
              <span>No earnings, member names or phone numbers appear in the shared report.</span>
            </div>
          </>
        ) : (
          <>
            <div className="celebrate-sm">
              <Icon name="check" size={20} />
              <div>
                <div className="strong">Shared with {shared.party}</div>
                <div className="small muted">The link is read-only and can be withdrawn by the group.</div>
              </div>
            </div>
            <Field label="Public link">
              <input className="input mono" readOnly value={shareUrl} onFocus={(e) => e.currentTarget.select()} />
            </Field>
            <p className="tiny muted mt-8">
              Field officers can print this page for a buyer file. Nothing on it changes unless a new
              delivery is recorded.
            </p>
          </>
        )}
      </Modal>
    </AppShell>
  );
}
