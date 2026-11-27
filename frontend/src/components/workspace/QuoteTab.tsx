import { useEffect, useMemo, useState } from 'react';
import { patch, post } from '../../lib/api';
import { inr, pct, titleCase } from '../../lib/format';
import { BarChart, Empty, Field, Icon, Modal, Pill, Spinner, useToast } from '../ui';

const COMPONENT_LABELS: Record<string, string> = {
  materials: 'Raw materials',
  labour: 'Member labour',
  packaging: 'Packaging',
  transport: 'Transport',
  overhead: 'Overhead',
  contingency: 'Contingency / rework reserve',
};

export default function QuoteTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [margin, setMargin] = useState<number>(w.quote?.margin_pct ?? 12);
  const [offer, setOffer] = useState<number>(w.order.offered_price ?? 0);
  const [decision, setDecision] = useState<null | 'accept' | 'revise' | 'decline'>(null);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<any[]>(w.cost_lines || []);

  useEffect(() => {
    setLines(w.cost_lines || []);
    setOffer(w.order.offered_price ?? 0);
    setMargin(w.quote?.margin_pct ?? 12);
  }, [w.cost_lines, w.quote?.margin_pct, w.order.offered_price]);

  const totals = useMemo<Record<string, number>>(
    () =>
      lines.reduce((acc: Record<string, number>, l: any) => {
        acc[l.component] = (acc[l.component] || 0) + Number(l.amount || 0);
        return acc;
      }, {}),
    [lines],
  );
  const totalCost = Object.values(totals).reduce((a: number, b: number) => a + b, 0);
  const viable = totalCost * (1 + margin / 100);
  const surplus = offer - totalCost;
  const recommendation = !offer ? 'pending' : surplus < 0 ? 'unviable' : offer < viable ? 'thin' : 'viable';
  const unverified = lines.filter((l) => ['estimated', 'entered'].includes(l.status));

  const chart = useMemo(
    () => [
      ...Object.keys(COMPONENT_LABELS).map((key) => ({
        label: COMPONENT_LABELS[key].split(' ')[0],
        value: totals[key] || 0,
        color: '#94a89e',
        hint: COMPONENT_LABELS[key],
      })),
      { label: 'Viable', value: viable, color: 'var(--ochre-bright)', hint: 'Cost + approved margin' },
      { label: 'Offer', value: offer, color: surplus < 0 ? 'var(--terracotta)' : 'var(--forest)', hint: "Buyer's offer" },
    ],
    [totals, viable, offer, surplus],
  );

  async function prepare() {
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/quote`, { margin_pct: margin });
      toast.push('Cost sheet prepared from the group rate card and category benchmarks.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function saveLine(line: any, changes: any) {
    try {
      await patch(`/cost-lines/${line.id}`, changes);
      reload(true);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    }
  }

  async function recompute() {
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/quote/recompute`, { offered_price: Number(offer), margin_pct: Number(margin) });
      toast.push('Recomputed deterministically from the current cost inputs.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitDecision() {
    if (!decision) return;
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/quote/decision`, {
        decision,
        notes: note,
        offered_price: Number(offer),
        margin_pct: Number(margin),
      });
      toast.push(
        decision === 'accept' ? 'Quote accepted and recorded.' : decision === 'revise' ? 'Revised quote version created.' : 'Quote declined.',
        'ok',
      );
      setDecision(null);
      setNote('');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  if (!w.quote) {
    return (
      <div className="grid g-2-1" style={{ alignItems: 'start' }}>
        <div className="card card-pad-lg">
          <div className="eyebrow">Stage 01 · quote-first intelligence</div>
          <h2 style={{ fontSize: 23 }}>Cost this order before the group commits to it.</h2>
          <p className="lead mt-8">
            UNNATI builds the cost sheet from the group-approved rate card and category benchmarks:
            materials, labour, packaging, transport, overhead and a contingency reserve. Every line is
            tagged <em>estimated</em> until you or the accountant verify it.
          </p>
          <div className="grid g2 mt-24">
            {Object.entries(COMPONENT_LABELS).map(([k, v]) => (
              <div key={k} className="row between panel-white">
                <span className="small">{v}</span>
                <Pill tone="neutral">estimated</Pill>
              </div>
            ))}
          </div>
          <div className="banner banner-info mt-24">
            <Icon name="info" />
            <div>
              The buyer has offered <strong>{inr(w.order.offered_price)}</strong>. Until the cost sheet
              exists, nobody in the group knows whether that is a profit or a loss.
            </div>
          </div>
          <button className="btn btn-primary btn-lg mt-24" onClick={prepare} disabled={busy}>
            {busy ? 'Preparing…' : 'Prepare the cost sheet'} <Icon name="chevronRight" size={15} />
          </button>
        </div>
        <div className="card card-pad">
          <div className="divider-label">Requirements on record</div>
          <div className="kv mt-12">
            <dt>Product</dt><dd>{w.requirements.product_type || w.order.title}</dd>
            {Object.entries(w.requirements.specs || {}).map(([k, v]) => (
              <><dt key={`${k}-k`}>{titleCase(k)}</dt><dd key={`${k}-v`}>{String(v)}</dd></>
            ))}
            <dt>Quality</dt><dd>{w.requirements.quality_requirements || '—'}</dd>
            <dt>Packaging</dt><dd>{w.requirements.packaging || '—'}</dd>
            <dt>Delivery</dt><dd>{w.requirements.delivery_location || '—'}</dd>
          </div>
          {w.requirements.missing_fields?.length > 0 && (
            <div className="banner banner-warn mt-16" style={{ fontSize: 12 }}>
              <Icon name="alert" />
              <div>Still missing: {w.requirements.missing_fields.join(', ').replace(/_/g, ' ')}</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const q = w.quote;

  return (
    <div className="grid g-3-2" style={{ alignItems: 'start' }}>
      <div className="stack gap-24">
        <div className="card card-flush">
          <div className="card-head">
            <div>
              <h3>Cost sheet</h3>
              <div className="tiny muted">Editable line items · {inr(totalCost)} total</div>
            </div>
            <Pill tone={unverified.length ? 'warn' : 'ok'}>
              {unverified.length ? `${unverified.length} unverified` : 'all verified'}
            </Pill>
          </div>
          <div className="card-body">
            <div className="cost-row" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8 }}>
              <span className="label">Cost head</span>
              <span className="label right">Amount (₹)</span>
              <span className="label">Status</span>
            </div>
            {lines.map((l: any) => (
              <div className="cost-row" key={l.id}>
                <div className="cost-label">
                  {l.label}
                  <div className="src">{l.source}</div>
                </div>
                <input
                  className="input input-sm amount-input"
                  defaultValue={Number(l.amount).toFixed(0)}
                  onBlur={(e) => {
                    const value = Number(e.target.value);
                    if (value !== Number(l.amount)) saveLine(l, { amount: value });
                  }}
                />
                <select
                  className={`status-select s-${l.status}`}
                  value={l.status}
                  onChange={(e) => saveLine(l, { status: e.target.value })}
                >
                  <option value="estimated">Estimated</option>
                  <option value="entered">Entered</option>
                  <option value="verified">Verified</option>
                  <option value="approved">Approved</option>
                </select>
              </div>
            ))}
            <div className="row between mt-16" style={{ paddingTop: 12, borderTop: '1px solid var(--line)' }}>
              <strong>Total cost</strong>
              <strong className="num" style={{ fontSize: 17 }}>{inr(totalCost)}</strong>
            </div>
            <p className="tiny muted mt-8">
              Marking a line <strong>verified</strong> records who checked it. Estimates are not facts —
              the quote recommendation stays provisional while any line is unverified.
            </p>
          </div>
        </div>

        <div className="card card-pad">
          <div className="between mb-16">
            <h3 style={{ fontSize: 16 }}>Cost against the buyer's offer</h3>
            <span className="tiny muted">Illustrative inputs</span>
          </div>
          <BarChart data={chart} height={180} valueFormat={(v) => inr(v, { compact: true })} />
          <div className="legend mt-8">
            <span><i style={{ background: '#94a89e' }} /> cost heads</span>
            <span><i style={{ background: 'var(--ochre-bright)' }} /> viable price at {margin}%</span>
            <span><i style={{ background: surplus < 0 ? 'var(--terracotta)' : 'var(--forest)' }} /> buyer offer</span>
          </div>
        </div>

        {w.quotes.length > 1 && (
          <div className="card card-flush">
            <div className="card-head"><h3 style={{ fontSize: 16 }}>Quote versions</h3></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr><th>v</th><th>Offer</th><th>Cost</th><th>Surplus</th><th>Recommendation</th><th>Status</th><th>Notes</th></tr>
                </thead>
                <tbody>
                  {w.quotes.map((qq: any) => (
                    <tr key={qq.id}>
                      <td className="mono">{qq.version}</td>
                      <td className="num">{inr(qq.offered_price)}</td>
                      <td className="num">{inr(qq.total_cost)}</td>
                      <td className="num" style={{ color: qq.surplus < 0 ? 'var(--danger)' : 'inherit' }}>{inr(qq.surplus)}</td>
                      <td><Pill tone={qq.recommendation === 'viable' ? 'ok' : qq.recommendation === 'thin' ? 'warn' : 'danger'}>{titleCase(qq.recommendation)}</Pill></td>
                      <td className="small">{titleCase(qq.status)}</td>
                      <td className="tiny muted" style={{ maxWidth: 240 }}>{qq.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="stack gap-16">
        <div className="card card-pad">
          <div className="between">
            <span className="label">Viability</span>
            <Pill tone={recommendation === 'viable' ? 'ok' : recommendation === 'thin' ? 'warn' : recommendation === 'unviable' ? 'danger' : 'neutral'}>
              {titleCase(recommendation)}
            </Pill>
          </div>
          <div className="row between mt-12">
            <span className="small muted">Total cost</span>
            <span className="num strong">{inr(totalCost)}</span>
          </div>
          <div className="row between mt-4">
            <span className="small muted">Viable price ({margin}%)</span>
            <span className="num strong">{inr(viable)}</span>
          </div>
          <div className="row between mt-4">
            <span className="small muted">Buyer offer</span>
            <span className="num strong">{inr(offer)}</span>
          </div>
          <hr className="hairline mt-12 mb-12" />
          <div className="row between">
            <strong>Surplus</strong>
            <strong className="num" style={{ fontSize: 20, color: surplus < 0 ? 'var(--danger)' : 'var(--ok)' }}>{inr(surplus)}</strong>
          </div>
          <div className="tiny muted mt-4">
            {totalCost ? pct((surplus / totalCost) * 100, 1) : '0%'} on cost · break-even at {inr(totalCost)}
          </div>

          {q.warning && (
            <div className={`banner ${recommendation === 'unviable' ? 'banner-danger' : 'banner-warn'} mt-16`} style={{ fontSize: 12.5 }}>
              <Icon name="alert" />
              <div>{q.warning}</div>
            </div>
          )}

          <div className="grid g2 gap-8 mt-16">
            <Field label="Buyer offer (₹)">
              <input className="input input-sm" inputMode="numeric" value={offer} onChange={(e) => setOffer(Number(e.target.value))} />
            </Field>
            <Field label="Margin %">
              <input className="input input-sm" inputMode="numeric" value={margin} onChange={(e) => setMargin(Number(e.target.value))} />
            </Field>
          </div>
          <button className="btn btn-outline btn-sm btn-block mt-12" onClick={recompute} disabled={busy}>
            <Icon name="refresh" size={13} /> Recompute
          </button>
        </div>

        <div className="card card-pad">
          <div className="label mb-8">Why this recommendation</div>
          <ul className="reasons">
            {(q.rationale || []).map((r: string, i: number) => <li key={i}>{r}</li>)}
          </ul>
        </div>

        <div className="card card-pad">
          <div className="label mb-8">Leader decision</div>
          {q.status === 'accepted' ? (
            <div className="banner banner-ok" style={{ fontSize: 13 }}>
              <Icon name="check" />
              <div>
                <div className="banner-title">Quote accepted</div>
                {q.notes || 'Accepted by the leader.'}
              </div>
            </div>
          ) : q.status === 'declined' ? (
            <div className="banner banner-danger" style={{ fontSize: 13 }}>
              <Icon name="x" /><div>Order declined. {q.notes}</div>
            </div>
          ) : (
            <>
              <p className="small muted" style={{ marginBottom: 12 }}>
                Accepting below the approved margin requires a written reason. The reason is kept in the
                audit record next to your name.
              </p>
              <div className="stack gap-8">
                <button className="btn btn-primary btn-block" onClick={() => setDecision('accept')}>
                  <Icon name="check" size={14} /> Accept quote
                </button>
                <div className="row gap-8">
                  <button className="btn btn-outline grow" onClick={() => setDecision('revise')}>
                    <Icon name="edit" size={13} /> Revise
                  </button>
                  <button className="btn btn-danger grow" onClick={() => setDecision('decline')}>
                    <Icon name="x" size={13} /> Decline
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="panel">
          <div className="row gap-8"><Icon name="sparkle" size={14} className="muted" /><strong style={{ fontSize: 12.5 }}>Deterministic, not generative</strong></div>
          <p className="tiny muted mt-8" style={{ margin: 0 }}>
            Every figure here is arithmetic over stored inputs. A language model may explain the result;
            it never produces the number.
          </p>
        </div>
      </div>

      <Modal
        open={decision !== null}
        onClose={() => setDecision(null)}
        title={decision === 'accept' ? 'Accept this quote' : decision === 'revise' ? 'Create a revised quote' : 'Decline this order'}
        subtitle={
          decision === 'accept'
            ? 'The reason is stored with your name, the timestamp and the numbers it was based on.'
            : decision === 'revise'
            ? 'A new quote version is created; the earlier version stays in the record.'
            : 'The order will be marked cancelled. Nothing is deleted.'
        }
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setDecision(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitDecision} disabled={busy}>
              {busy ? 'Saving…' : decision === 'accept' ? 'Confirm acceptance' : decision === 'revise' ? 'Create version' : 'Decline order'}
            </button>
          </>
        }
      >
        <div className="grid g2 gap-16 mb-16">
          <Field label="Offer (₹)">
            <input className="input" inputMode="numeric" value={offer} onChange={(e) => setOffer(Number(e.target.value))} />
          </Field>
          <Field label="Margin %">
            <input className="input" inputMode="numeric" value={margin} onChange={(e) => setMargin(Number(e.target.value))} />
          </Field>
        </div>
        <Field
          label={decision === 'accept' ? 'Why is the group accepting at this price?' : 'Note for the record'}
          hint={decision === 'accept' && recommendation !== 'viable' ? 'Required when the offer is below the approved margin.' : undefined}
        >
          <textarea
            className="textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              decision === 'revise'
                ? 'Buyer agreed to ₹60 per packet after the loss warning.'
                : 'Reason recorded with the decision…'
            }
          />
        </Field>
        <div className="inset mt-16 small">
          <span className="muted">Resulting surplus</span>{' '}
          <strong className="num">{inr(offer - totalCost)}</strong>
          <span className="muted"> · viable price </span>
          <strong className="num">{inr(viable)}</strong>
        </div>
      </Modal>
    </div>
  );
}
