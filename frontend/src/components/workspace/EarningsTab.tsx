import { useState } from 'react';
import { post } from '../../lib/api';
import { inr, num, pct, titleCase } from '../../lib/format';
import { Avatar, Empty, Field, Icon, Modal, Pill, StackedBar, useToast } from '../ui';
import Passbook from '../Passbook';

export default function EarningsTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [adjust, setAdjust] = useState<any>(null);
  const [form, setForm] = useState({ bonus: '0', adjustment: '0', reason: '' });
  const [passbook, setPassbook] = useState<any>(null);

  const earnings = w.earnings.earnings || [];
  const totals = w.earnings.totals;
  const pnl = w.pnl;

  async function calculate() {
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/earnings/calculate`);
      const unverified = (res.earnings || []).filter((e: any) => !e.fully_verified).length;
      toast.push(
        `Earnings calculated for ${res.earnings.length} members.` +
          (unverified ? ` ${unverified} row(s) await inspection and are marked provisional.` : ''),
        'ok',
      );
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function saveAdjust() {
    setBusy(true);
    try {
      await post(`/earnings/${adjust.id}/adjust`, {
        bonus: Number(form.bonus || 0),
        adjustment: Number(form.adjustment || 0),
        reason: form.reason,
      });
      toast.push('Adjustment recorded with your name and the reason. The member is notified.', 'ok');
      setAdjust(null);
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function propose() {
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/earnings/propose`);
      toast.push('Payout proposed. Two designated approvers must now sign before any payment.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  if (!earnings.length) {
    return (
      <div className="grid g-2-1" style={{ alignItems: 'start' }}>
        <div className="card card-pad-lg">
          <div className="eyebrow">Stage 05 · deterministic earnings</div>
          <h2 style={{ fontSize: 23 }}>Pay from accepted quantity, never from a guess.</h2>
          <p className="lead mt-8">
            Each member's earnings are computed as accepted quantity × the group-approved rate, plus any
            approved bonus or adjustment. Rejected pieces are shown separately and never silently
            deducted. Every line is explainable, and every member can hear hers.
          </p>
          <div className="inset mt-24" style={{ fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink-2)' }}>
            E<sub>i</sub> = Σ<sub>j</sub> (A<sub>ij</sub> × R<sub>j</sub>) + B<sub>i</sub> + J<sub>i</sub>
          </div>
          <div className="grid g2 mt-16">
            {[
              ['Accepted quantity', `${w.quality.totals.accepted} units inspected and accepted`],
              ['Approved rates', 'From the allocation or the group rate card'],
              ['Approved bonus', 'Only with a written reason'],
              ['Approved adjustment', 'Shown on the member statement'],
            ].map(([t, d]) => (
              <div key={t} className="panel-white">
                <strong style={{ fontSize: 12.5 }}>{t}</strong>
                <div className="small muted mt-4">{d}</div>
              </div>
            ))}
          </div>
          <button className="btn btn-primary btn-lg mt-24" onClick={calculate} disabled={busy}>
            {busy ? 'Calculating…' : 'Calculate member earnings'} <Icon name="chevronRight" size={15} />
          </button>
          {w.quality.totals.accepted === 0 && (
            <p className="tiny muted mt-12">
              No inspection has been accepted yet, so the calculation would fall back to member-reported
              quantities and mark every line as provisional.
            </p>
          )}
        </div>
        <div className="card card-pad">
          <div className="divider-label">Rate card applied</div>
          <div className="mt-12">
            {w.tasks.map((t: any) => (
              <div key={t.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <div>
                  <div className="small strong">{t.name}</div>
                  <div className="tiny muted">{t.skill_code}</div>
                </div>
                <span className="num small">{inr(t.rate_per_unit)}/unit</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const unverifiedCount = earnings.filter((e: any) => !e.fully_verified).length;

  return (
    <div className="stack gap-24">
      <div className="grid g4">
        <div className="stat stat-accent">
          <span className="k">Proposed earnings</span>
          <span className="v">{inr(totals.proposed, { compact: true })}</span>
          <span className="s">{totals.members} members · {titleCase(totals.status)}</span>
        </div>
        <div className="stat">
          <span className="k">Paid</span>
          <span className="v">{inr(totals.paid, { compact: true })}</span>
          <span className="s">{totals.partial ? `${inr(totals.partial)} partial` : 'sandbox settlements'}</span>
        </div>
        <div className="stat">
          <span className="k">Order surplus</span>
          <span className="v" style={{ color: pnl.profit < 0 ? 'var(--danger)' : undefined }}>{inr(pnl.profit, { compact: true })}</span>
          <span className="s">{pnl.margin_pct}% margin on revenue</span>
        </div>
        <div className="stat">
          <span className="k">Provisional rows</span>
          <span className="v">{unverifiedCount}</span>
          <span className="s">{unverifiedCount ? 'awaiting inspection' : 'all verified'}</span>
        </div>
      </div>

      {unverifiedCount > 0 && (
        <div className="banner banner-warn">
          <Icon name="alert" />
          <div>
            <div className="banner-title">{unverifiedCount} member statement(s) are provisional</div>
            These quantities come from member reports, not from an accepted inspection. Run the batch
            inspections first if this amount is to be final. The member's passbook says the same thing.
          </div>
        </div>
      )}

      <div className="grid g-3-2" style={{ alignItems: 'start' }}>
        <div className="card card-flush">
          <div className="card-head">
            <div>
              <h3>Member earnings</h3>
              <div className="tiny muted">Accepted quantity × approved rate + approved additions</div>
            </div>
            <div className="row gap-8">
              <button className="btn btn-outline btn-sm" onClick={calculate} disabled={busy}>
                <Icon name="refresh" size={12} /> Recalculate
              </button>
              <button className="btn btn-primary btn-sm" onClick={propose} disabled={busy || totals.status === 'proposed' || totals.status === 'approved' || totals.status === 'paid'}>
                <Icon name="lock" size={12} /> Propose payout
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="tbl tbl-dense">
              <thead>
                <tr><th>Member</th><th className="num">Accepted</th><th className="num">Rejected</th><th className="num">Rate</th><th className="num">Base</th><th className="num">Bonus</th><th className="num">Adjust</th><th className="num">Proposed</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {earnings.map((e: any) => (
                  <tr key={e.id}>
                    <td>
                      <div className="row gap-8">
                        <Avatar name={e.member_name} accent={e.accent} size="sm" />
                        <div>
                          <div className="small">{e.member_name}</div>
                          {!e.fully_verified && <div className="tiny" style={{ color: 'var(--warn)' }}>provisional</div>}
                        </div>
                      </div>
                    </td>
                    <td className="num">{e.accepted_qty}</td>
                    <td className="num" style={{ color: e.rejected_qty ? 'var(--danger)' : undefined }}>{e.rejected_qty}</td>
                    <td className="num">{inr(e.rate, { decimals: 2 })}</td>
                    <td className="num">{inr(e.base_earnings)}</td>
                    <td className="num">{e.bonus ? inr(e.bonus) : '—'}</td>
                    <td className="num" style={{ color: e.adjustment < 0 ? 'var(--danger)' : undefined }}>{e.adjustment ? inr(e.adjustment) : '—'}</td>
                    <td className="num strong">{inr(e.proposed_earnings)}</td>
                    <td><Pill tone={e.status === 'paid' ? 'ok' : e.status === 'approved' ? 'gold' : 'neutral'}>{titleCase(e.status)}</Pill></td>
                    <td className="right">
                      <div className="row gap-4" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn btn-ghost btn-sm" title="Listen" onClick={() => setPassbook(e)}>
                          <Icon name="volume" size={13} />
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          title="Bonus or adjustment"
                          disabled={e.status === 'paid'}
                          onClick={() => {
                            setAdjust(e);
                            setForm({ bonus: String(e.bonus || 0), adjustment: String(e.adjustment || 0), reason: e.adjustment_reason || '' });
                          }}
                        >
                          <Icon name="edit" size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={7}>Total proposed</td>
                  <td className="num">{inr(totals.proposed)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="stack gap-16">
          <div className="card card-pad">
            <div className="between mb-12">
              <h4 style={{ fontSize: 15 }}>Order economics</h4>
              <Pill tone={pnl.profit >= 0 ? 'ok' : 'danger'}>{pnl.profit >= 0 ? 'in profit' : 'at a loss'}</Pill>
            </div>
            {[
              ['Revenue (buyer offer)', inr(pnl.revenue)],
              ['Materials', inr(pnl.materials)],
              ['Labour', inr(pnl.labour)],
              ['Packaging', inr(pnl.packaging)],
              ['Transport', inr(pnl.transport)],
              ['Overhead', inr(pnl.overhead)],
              ['Contingency', inr(pnl.contingency)],
              ['Rework recorded', inr(pnl.rework)],
            ].map(([k, v]) => (
              <div key={k} className="row between small" style={{ padding: '5px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <span className="muted">{k}</span>
                <span className="num strong">{v}</span>
              </div>
            ))}
            <div className="row between mt-12">
              <strong>Profit</strong>
              <strong className="num" style={{ fontSize: 18, color: pnl.profit < 0 ? 'var(--danger)' : 'var(--ok)' }}>{inr(pnl.profit)}</strong>
            </div>
            <div className="mt-12">
              <div className="label mb-8">Cost input status</div>
              <StackedBar
                height={10}
                segments={[
                  { label: 'Estimated', value: pnl.cost_statuses.estimated, color: '#d8d2c4' },
                  { label: 'Entered', value: pnl.cost_statuses.entered, color: '#9fb7d4' },
                  { label: 'Verified', value: pnl.cost_statuses.verified, color: '#6f9a86' },
                  { label: 'Approved', value: pnl.cost_statuses.approved, color: '#14463c' },
                ]}
              />
            </div>
          </div>

          <div className="panel">
            <div className="row gap-8"><Icon name="shield" size={14} className="muted" /><strong style={{ fontSize: 12.5 }}>Financial safeguards</strong></div>
            <ul className="reasons mt-8" style={{ fontSize: 12 }}>
              <li>No AI-created rates or deductions.</li>
              <li>Rejected quantity is visible, never quietly removed.</li>
              <li>Every adjustment needs a written reason and an approver.</li>
              <li>Payout requires two designated approvers.</li>
            </ul>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(adjust)}
        onClose={() => setAdjust(null)}
        title="Bonus or adjustment"
        subtitle={adjust ? `${adjust.member_name} · base ${inr(adjust.base_earnings)}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setAdjust(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveAdjust} disabled={busy}>
              {busy ? 'Saving…' : 'Save and notify member'}
            </button>
          </>
        }
      >
        <div className="grid g2 gap-12">
          <Field label="Approved bonus (₹)">
            <input className="input" inputMode="numeric" value={form.bonus} onChange={(e) => setForm({ ...form, bonus: e.target.value })} />
          </Field>
          <Field label="Adjustment (₹)" hint="Use a negative value for a deduction">
            <input className="input" inputMode="numeric" value={form.adjustment} onChange={(e) => setForm({ ...form, adjustment: e.target.value })} />
          </Field>
        </div>
        <div className="mt-12">
          <Field label="Reason (required)" hint="Appears on the member's statement and in the passbook audio.">
            <textarea className="textarea" style={{ minHeight: 74 }} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Festival bonus approved at the group meeting on 18 Nov." />
          </Field>
        </div>
        {adjust && (
          <div className="inset mt-12 small">
            New proposed total:{' '}
            <strong className="num">
              {inr((adjust.base_earnings || 0) + Number(form.bonus || 0) + Number(form.adjustment || 0))}
            </strong>
          </div>
        )}
      </Modal>

      <Passbook
        earningId={passbook?.id ?? null}
        memberName={passbook?.member_name}
        onClose={() => setPassbook(null)}
      />
    </div>
  );
}
