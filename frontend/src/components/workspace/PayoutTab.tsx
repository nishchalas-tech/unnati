import { useState } from 'react';
import { post } from '../../lib/api';
import { dateTime, inr, titleCase } from '../../lib/format';
import { Avatar, Empty, Field, Icon, Modal, Pill, useToast } from '../ui';
import Passbook from '../Passbook';

const STATES = [
  { id: 'calculated', label: 'Calculated', desc: 'System result from accepted quantities' },
  { id: 'proposed', label: 'Proposed', desc: 'Prepared for the group to review' },
  { id: 'approved', label: 'Group approved', desc: 'Designated approvers have signed' },
  { id: 'paid', label: 'Paid', desc: 'Sandbox status recorded separately' },
];

export default function PayoutTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [executeOpen, setExecuteOpen] = useState(false);
  const [execForm, setExecForm] = useState({ simulate_failure_for: '', simulate_partial_for: '' });
  const [passbook, setPassbook] = useState<any>(null);

  const totals = w.earnings.totals;
  const earnings = w.earnings.earnings || [];
  const payments = w.earnings.payments || [];
  const approvals = w.earnings.approvals || [];
  const approvers = new Set(approvals.map((a: any) => a.approver)).size;
  const required = 2;
  const myApproval = approvals.length > 0;

  const stage = totals.status === 'paid' ? 3 : totals.status === 'approved' ? 2 : totals.status === 'proposed' ? 1 : totals.status === 'not_calculated' ? -1 : 0;

  async function approve() {
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/payout/approve`, { comment });
      toast.push(
        res.fully_approved
          ? 'Group approval complete. Payment can now be executed in the sandbox.'
          : `Approval recorded (${res.approvers} of ${res.required}). A second designated approver must sign in.`,
        'ok',
      );
      setConfirmOpen(false);
      setComment('');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function execute() {
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/payout/execute`, {
        mode: 'upi_sandbox',
        simulate_failure_for: execForm.simulate_failure_for ? Number(execForm.simulate_failure_for) : undefined,
        simulate_partial_for: execForm.simulate_partial_for ? Number(execForm.simulate_partial_for) : undefined,
      });
      toast.push(`Sandbox payment executed — ${res.executed.paid} paid, ${res.executed.partial} partial, ${res.executed.failed} failed.`, 'ok');
      setExecuteOpen(false);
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
      toast.push('Proposed for group approval. No payment can happen yet.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack gap-24">
      <div className="card card-pad">
        <div className="between wrap mb-16">
          <div>
            <h3 style={{ fontSize: 16 }}>Payout state</h3>
            <div className="tiny muted">Approval and execution are recorded separately, on purpose</div>
          </div>
          <Pill tone="danger" dot>Payment sandbox — no real money moves</Pill>
        </div>
        <div className="grid g4" style={{ gap: 0 }}>
          {STATES.map((s, i) => {
            const done = stage >= i;
            return (
              <div key={s.id} style={{ padding: '0 14px', borderLeft: i === 0 ? 'none' : '1px solid var(--line-soft)' }}>
                <div className="row gap-8">
                  <span
                    style={{
                      width: 22, height: 22, borderRadius: '50%', display: 'grid', placeItems: 'center',
                      background: done ? 'var(--forest)' : 'var(--paper-2)',
                      color: done ? '#fff' : 'var(--muted)',
                      fontSize: 10.5, fontWeight: 700,
                      border: done ? 'none' : '1px solid var(--line)',
                    }}
                  >
                    {done ? <Icon name="check" size={11} /> : i + 1}
                  </span>
                  <strong style={{ fontSize: 13 }}>{s.label}</strong>
                </div>
                <div className="tiny muted mt-4" style={{ paddingLeft: 30 }}>{s.desc}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid g-3-2" style={{ alignItems: 'start' }}>
        <div className="stack gap-16">
          <div className="card card-flush">
            <div className="card-head">
              <h3>Payout proposal</h3>
              <Pill tone={totals.status === 'paid' ? 'ok' : totals.status === 'approved' ? 'gold' : 'neutral'}>
                {titleCase(totals.status)}
              </Pill>
            </div>
            <div className="table-wrap">
              <table className="tbl tbl-dense">
                <thead>
                  <tr><th>Member</th><th className="num">Proposed</th><th className="num">Paid</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {earnings.map((e: any) => (
                    <tr key={e.id}>
                      <td>
                        <div className="row gap-8">
                          <Avatar name={e.member_name} accent={e.accent} size="sm" />
                          <span className="small">{e.member_name}</span>
                        </div>
                      </td>
                      <td className="num">{inr(e.proposed_earnings)}</td>
                      <td className="num">{inr(e.paid_amount)}</td>
                      <td><Pill tone={e.status === 'paid' ? 'ok' : e.status === 'partial' ? 'warn' : e.status === 'failed' ? 'danger' : 'neutral'}>{titleCase(e.status)}</Pill></td>
                      <td className="right">
                        <button className="btn btn-ghost btn-sm" onClick={() => setPassbook(e)} title="Member passbook">
                          <Icon name="volume" size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {earnings.length === 0 && (
                    <tr><td colSpan={5}><Empty title="No earnings yet" body="Calculate earnings in the previous step." icon="wallet" /></td></tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Totals</td>
                    <td className="num">{inr(totals.proposed)}</td>
                    <td className="num">{inr(totals.paid + (totals.partial || 0))}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {payments.length > 0 && (
            <div className="card card-flush">
              <div className="card-head">
                <h3>Payment transactions</h3>
                <span className="tag tag-sim">sandbox</span>
              </div>
              <div className="table-wrap">
                <table className="tbl tbl-dense">
                  <thead>
                    <tr><th>Member</th><th className="num">Amount</th><th className="num">Paid</th><th>Status</th><th>Reference</th><th>When</th></tr>
                  </thead>
                  <tbody>
                    {payments.map((p: any) => (
                      <tr key={p.id}>
                        <td className="small">{p.member_name}</td>
                        <td className="num">{inr(p.amount)}</td>
                        <td className="num">{inr(p.paid_amount)}</td>
                        <td>
                          <Pill tone={p.status === 'paid' ? 'ok' : p.status === 'partial' ? 'warn' : 'danger'}>{titleCase(p.status)}</Pill>
                          {p.failure_reason && <div className="tiny muted">{p.failure_reason}</div>}
                        </td>
                        <td className="mono tiny">{p.reference}</td>
                        <td className="small nowrap">{dateTime(p.paid_at)}</td>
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
            <div className="between mb-12">
              <h4 style={{ fontSize: 15 }}>Group approval</h4>
              <Pill tone={approvers >= required ? 'ok' : 'warn'}>{approvers} of {required}</Pill>
            </div>
            <div className="row gap-6 mb-12">
              {[0, 1].map((i) => (
                <div key={i} style={{ flex: 1, height: 5, borderRadius: 999, background: approvers > i ? 'var(--forest)' : 'var(--line-soft)' }} />
              ))}
            </div>
            {approvals.map((a: any) => (
              <div key={a.id} className="row between" style={{ padding: '6px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <div className="row gap-8">
                  <Avatar name={a.approver} size="sm" />
                  <div>
                    <div className="small">{a.approver}</div>
                    <div className="tiny muted">{a.comment || 'Approved'}</div>
                  </div>
                </div>
                <span className="tiny muted nowrap">{dateTime(a.created_at)}</span>
              </div>
            ))}
            {approvals.length === 0 && <p className="small muted">No approvals recorded yet.</p>}

            <div className="stack gap-8 mt-16">
              {totals.status === 'calculated' && (
                <button className="btn btn-primary btn-block" onClick={propose} disabled={busy}>
                  <Icon name="send" size={13} /> Propose for group approval
                </button>
              )}
              {(totals.status === 'proposed' || totals.status === 'calculated') && !myApproval && (
                <button className="btn btn-primary btn-block" onClick={() => setConfirmOpen(true)} disabled={busy}>
                  <Icon name="check" size={13} /> Approve as {required}th approver
                </button>
              )}
              {myApproval && approvers < required && (
                <div className="banner banner-gold" style={{ fontSize: 12 }}>
                  <Icon name="lock" />
                  <div>You have signed. A second designated approver must sign in from their own account.</div>
                </div>
              )}
              {totals.status === 'approved' && (
                <button className="btn btn-accent btn-block" onClick={() => setExecuteOpen(true)} disabled={busy}>
                  <Icon name="rupee" size={13} /> Execute sandbox payment
                </button>
              )}
              {totals.status === 'paid' && (
                <div className="banner banner-ok" style={{ fontSize: 12.5 }}>
                  <Icon name="check" />
                  <div>
                    <div className="banner-title">Payout executed</div>
                    {inr(totals.paid + (totals.partial || 0))} recorded. {totals.partial ? ` ${inr(totals.partial)} is partial and can be retried.` : ''}
                  </div>
                </div>
              )}
            </div>
            <p className="tiny muted mt-12">
              The current signed-in account has {myApproval ? 'already' : 'not yet'} approved this payout.
              Approval is per member account, not per device.
            </p>
          </div>

          <div className="card card-pad">
            <h4 style={{ fontSize: 15 }} className="mb-8">Reconciliation</h4>
            {[
              ['Proposed', inr(totals.proposed)],
              ['Paid', inr(totals.paid)],
              ['Partial', inr(totals.partial)],
              ['Failed', inr(totals.failed)],
            ].map(([k, v]) => (
              <div key={k} className="row between small" style={{ padding: '5px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <span className="muted">{k}</span>
                <span className="num strong">{v}</span>
              </div>
            ))}
            <p className="tiny muted mt-12" style={{ margin: 0 }}>
              A failed or partial transfer never changes the approved amount — it stays on record until
              reconciled.
            </p>
          </div>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Approve this payout as a designated approver"
        subtitle="Your name, the timestamp and this comment are written to the audit trail."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setConfirmOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={approve} disabled={busy}>
              {busy ? 'Signing…' : 'Confirm approval'}
            </button>
          </>
        }
      >
        <div className="inset mb-16">
          <div className="between small"><span className="muted">Members</span><strong>{earnings.length}</strong></div>
          <div className="between small mt-4"><span className="muted">Total</span><strong className="num">{inr(totals.proposed)}</strong></div>
        </div>
        <Field label="Comment for the record" hint="Optional, but it helps the next approver.">
          <textarea className="textarea" style={{ minHeight: 70 }} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Checked every line against inspection records." />
        </Field>
      </Modal>

      <Modal
        open={executeOpen}
        onClose={() => setExecuteOpen(false)}
        title="Execute sandbox payment"
        subtitle="This records simulated UPI transfers. No money leaves any account."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setExecuteOpen(false)}>Cancel</button>
            <button className="btn btn-accent" onClick={execute} disabled={busy}>
              {busy ? 'Executing…' : `Execute ${inr(totals.proposed)}`}
            </button>
          </>
        }
      >
        <div className="banner banner-info mb-16">
          <Icon name="info" />
          <div>
            Optional: simulate a settlement problem so the reconciliation path is visible. A failed payment
            does not change the approved amount.
          </div>
        </div>
        <div className="grid g2 gap-12">
          <Field label="Simulate failure for">
            <select className="select" value={execForm.simulate_failure_for} onChange={(e) => setExecForm({ ...execForm, simulate_failure_for: e.target.value })}>
              <option value="">No failure</option>
              {earnings.map((e: any) => <option key={e.id} value={e.member_id}>{e.member_name}</option>)}
            </select>
          </Field>
          <Field label="Simulate part payment for">
            <select className="select" value={execForm.simulate_partial_for} onChange={(e) => setExecForm({ ...execForm, simulate_partial_for: e.target.value })}>
              <option value="">No part payment</option>
              {earnings.map((e: any) => <option key={e.id} value={e.member_id}>{e.member_name}</option>)}
            </select>
          </Field>
        </div>
      </Modal>

      <Passbook earningId={passbook?.id ?? null} memberName={passbook?.member_name} onClose={() => setPassbook(null)} />
    </div>
  );
}
