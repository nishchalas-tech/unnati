import { useState } from 'react';
import { post } from '../../lib/api';
import { dateLong, dateShort, dateTime, inr, pct, timeAgo, titleCase } from '../../lib/format';
import { Field, Icon, Pill, useToast } from '../ui';

export default function RecordTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    delivered_qty: String(w.order.quantity),
    accepted_qty: String(w.quality.totals.accepted || w.order.quantity),
    delivery_date: new Date().toISOString().slice(0, 10),
    buyer_confirmed: false,
    quality_outcome: 'accepted',
    notes: '',
  });
  const [share, setShare] = useState({ party: '', scope: 'delivery summary' });

  const delivery = w.delivery;
  const openRework = (w.quality.reworks || []).filter((r: any) => r.status === 'open' || r.status === 'in_progress');

  async function recordDelivery() {
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/delivery`, {
        delivered_qty: Number(form.delivered_qty),
        accepted_qty: Number(form.accepted_qty),
        delivery_date: form.delivery_date,
        buyer_confirmed: form.buyer_confirmed,
        quality_outcome: form.quality_outcome,
        notes: form.notes,
      });
      toast.push('Delivery recorded. The reliability profile has been updated.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function createShare() {
    if (!share.party.trim()) return;
    setBusy(true);
    try {
      const res = await post('/reliability/share', {
        order_id: w.order.id,
        party: share.party,
        scope: share.scope,
      });
      toast.push(`Share link created for ${share.party}. It contains no member financial data.`, 'ok');
      setShare({ party: '', scope: 'delivery summary' });
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid g-3-2" style={{ alignItems: 'start' }}>
      <div className="stack gap-24">
        {!delivery ? (
          <div className="card card-pad-lg">
            <div className="eyebrow">Stage 06 · delivery record</div>
            <h2 style={{ fontSize: 22 }}>Close the loop with a verified delivery record.</h2>
            <p className="lead mt-8">
              This is what turns a completed order into evidence the group can show the next buyer. It
              records what was delivered, what was accepted, whether it was on time and whether the buyer
              confirmed it.
            </p>
            {openRework.length > 0 && (
              <div className="banner banner-warn mt-16">
                <Icon name="alert" />
                <div>
                  <div className="banner-title">{openRework.length} rework task(s) still open</div>
                  Recording delivery now will count those pieces as rejected. Close the rework first if they
                  were accepted after reinspection.
                </div>
              </div>
            )}
            <div className="grid g2 gap-16 mt-24">
              <Field label="Delivered quantity">
                <input className="input" inputMode="numeric" value={form.delivered_qty} onChange={(e) => setForm({ ...form, delivered_qty: e.target.value })} />
              </Field>
              <Field label="Accepted by buyer" hint={`Inspections recorded ${w.quality.totals.accepted} accepted units.`}>
                <input className="input" inputMode="numeric" value={form.accepted_qty} onChange={(e) => setForm({ ...form, accepted_qty: e.target.value })} />
              </Field>
              <Field label="Delivery date">
                <input className="input" type="date" value={form.delivery_date} onChange={(e) => setForm({ ...form, delivery_date: e.target.value })} />
              </Field>
              <Field label="Quality outcome">
                <select className="select" value={form.quality_outcome} onChange={(e) => setForm({ ...form, quality_outcome: e.target.value })}>
                  <option value="accepted">Accepted without qualification</option>
                  <option value="accepted with rework closed">Accepted with minor rework closed</option>
                  <option value="accepted with pieces set aside">Accepted with some pieces set aside</option>
                  <option value="partially accepted">Partially accepted</option>
                </select>
              </Field>
            </div>
            <label className="checkbox mt-16">
              <input type="checkbox" checked={form.buyer_confirmed} onChange={(e) => setForm({ ...form, buyer_confirmed: e.target.checked })} />
              <span>
                The buyer confirmed receipt in writing
                <span className="tiny muted" style={{ display: 'block' }}>
                  Claimed delivery and buyer-confirmed delivery are different facts. Only confirmation counts
                  as evidence.
                </span>
              </span>
            </label>
            <div className="mt-16">
              <Field label="Note">
                <textarea className="textarea" style={{ minHeight: 70 }} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Handed over at the BEO office; signed by the clerk." />
              </Field>
            </div>
            <button className="btn btn-primary btn-lg mt-24" onClick={recordDelivery} disabled={busy}>
              {busy ? 'Recording…' : 'Record delivery'} <Icon name="check" size={14} />
            </button>
          </div>
        ) : (
          <>
            <div className="card card-pad-lg">
              <div className="between wrap">
                <div>
                  <div className="eyebrow">Delivery record</div>
                  <h2 style={{ fontSize: 22 }}>{delivery.on_time ? 'Delivered on time' : 'Delivered late'}</h2>
                  <div className="small muted mt-4">
                    {dateLong(delivery.delivery_date)} against a deadline of {dateLong(delivery.deadline)}
                  </div>
                </div>
                <div className="row gap-8">
                  <Pill tone={delivery.on_time ? 'ok' : 'warn'}>{delivery.on_time ? 'On time' : 'Late'}</Pill>
                  <Pill tone={delivery.buyer_confirmed ? 'ok' : 'neutral'}>{delivery.buyer_confirmed ? 'Buyer confirmed' : 'Not yet confirmed'}</Pill>
                </div>
              </div>
              <div className="grid g4 mt-24">
                <div className="stat"><span className="k">Delivered</span><span className="v">{delivery.delivered_qty}</span></div>
                <div className="stat"><span className="k">Accepted</span><span className="v">{delivery.accepted_qty}</span></div>
                <div className="stat"><span className="k">Rejected</span><span className="v">{delivery.rejected_qty}</span></div>
                <div className="stat"><span className="k">Rework incidents</span><span className="v">{delivery.rework_count}</span></div>
              </div>
              <div className="panel mt-16">
                <div className="label mb-4">Quality outcome</div>
                <div className="small">{titleCase(delivery.quality_outcome)}</div>
                {delivery.notes && <div className="small muted mt-8">{delivery.notes}</div>}
              </div>
            </div>

            <div className="card card-pad">
              <div className="between mb-12">
                <div>
                  <h3 style={{ fontSize: 16 }}>Consent-based sharing</h3>
                  <div className="tiny muted">Token-scoped link · no member financial data</div>
                </div>
                {delivery.share_token && <Pill tone="ok">link active</Pill>}
              </div>
              <div className="row gap-8">
                <input className="input" placeholder="Buyer, federation or bank" value={share.party} onChange={(e) => setShare({ ...share, party: e.target.value })} />
                <select className="select" style={{ width: 210 }} value={share.scope} onChange={(e) => setShare({ ...share, scope: e.target.value })}>
                  <option>delivery summary</option>
                  <option>quality outcomes</option>
                  <option>full fulfilment report</option>
                </select>
                <button className="btn btn-primary" onClick={createShare} disabled={busy || !share.party.trim()}>
                  <Icon name="share" size={13} /> Share
                </button>
              </div>
              {delivery.share_token && (
                <div className="inset mt-12">
                  <div className="tiny muted">Public report link</div>
                  <a className="small mono" href={`/r/${delivery.share_token}`} target="_blank" rel="noreferrer">
                    /r/{delivery.share_token}
                  </a>
                </div>
              )}
              {(delivery.shared_with || []).length > 0 && (
                <div className="mt-16">
                  <div className="label mb-8">Shared with</div>
                  {delivery.shared_with.map((s: any, i: number) => (
                    <div key={i} className="row between small" style={{ padding: '5px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                      <span>{s.party}</span>
                      <span className="tiny muted">{s.scope}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="tiny muted mt-12">
                Sharing is recorded in the audit trail. The link can be given to a buyer for supplier
                evaluation; it is not a credit score and does not approve any loan.
              </p>
            </div>
          </>
        )}

        <div className="card card-flush">
          <div className="card-head">
            <h3>Audit trail</h3>
            <span className="tiny muted">{(w.audit || []).length} recent entries</span>
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table className="tbl tbl-dense">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
              <tbody>
                {(w.audit || []).map((a: any) => (
                  <tr key={a.id}>
                    <td className="small nowrap">{dateTime(a.created_at)}</td>
                    <td className="small">{a.actor}</td>
                    <td className="small mono">{a.action}</td>
                    <td className="tiny muted" style={{ maxWidth: 320 }}>
                      {a.detail && Object.keys(a.detail).length
                        ? Object.entries(a.detail)
                            .filter(([, v]) => v !== null && v !== undefined && v !== '')
                            .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                            .join(' · ')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="stack gap-16">
        <div className="card card-pad">
          <div className="between mb-12">
            <h4 style={{ fontSize: 15 }}>Agent execution trace</h4>
            <Pill tone="gold">{(w.agent_trace || []).length} steps</Pill>
          </div>
          <div className="trace">
            {(w.agent_trace || []).map((t: any) => (
              <div key={t.id} className={`trace-item ${t.status === 'waiting' ? 'waiting' : ''}`}>
                <span className="trace-dot" />
                <div className="trace-agent">{t.agent} · step {t.step}</div>
                <div className="trace-title">{t.title}</div>
                <div className="trace-detail">{t.detail}</div>
                <div className="trace-meta"><span className="tag">{t.tool}</span><span>{timeAgo(t.created_at)}</span></div>
              </div>
            ))}
            {!w.agent_trace?.length && <p className="small muted">No agent activity recorded yet.</p>}
          </div>
        </div>

        <div className="card card-pad">
          <h4 style={{ fontSize: 15 }} className="mb-8">Requirement record</h4>
          <div className="kv">
            <dt>Product</dt><dd>{w.requirements.product_type || '—'}</dd>
            <dt>Captured via</dt><dd>{titleCase(w.requirements.extracted_from || '—')}</dd>
            <dt>Confidence</dt><dd>{pct((w.requirements.confidence || 0) * 100)}</dd>
            <dt>Confirmed</dt><dd>{w.requirements.confirmed_at ? dateShort(w.requirements.confirmed_at) : 'not yet'}</dd>
            <dt>Quality</dt><dd style={{ fontWeight: 400 }}>{w.requirements.quality_requirements || '—'}</dd>
          </div>
          {w.requirements.missing_fields?.length > 0 && (
            <div className="banner banner-warn mt-12" style={{ fontSize: 12 }}>
              <Icon name="alert" /><div>Missing at capture: {w.requirements.missing_fields.join(', ').replace(/_/g, ' ')}</div>
            </div>
          )}
        </div>

        <div className="panel">
          <div className="row gap-8"><Icon name="info" size={14} className="muted" /><strong style={{ fontSize: 12.5 }}>Evidence, not claims</strong></div>
          <p className="tiny muted mt-8" style={{ margin: 0 }}>
            A delivery is only evidence once the quantities are recorded and the buyer confirms. UNNATI
            never converts an unconfirmed handover into a reliability claim.
          </p>
        </div>
      </div>
    </div>
  );
}
