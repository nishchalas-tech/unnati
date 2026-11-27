import { useEffect, useMemo, useState } from 'react';
import { post } from '../../lib/api';
import { dateShort, deadlineLabel, inr, num, timeAgo, titleCase } from '../../lib/format';
import { Bar, Empty, Field, Icon, Modal, Pill, Spinner, useToast } from '../ui';

export default function ProductionTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [recovery, setRecovery] = useState<any>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [trigger, setTrigger] = useState<{ type: string; allocationIds?: number[]; source: any } | null>(null);

  const risk = w.risk;
  const rows = risk?.rows || [];
  const openExceptions = (w.exceptions || []).filter((e: any) => !e.resolved);
  const trace = (w.agent_trace || []).filter((t: any) => ['Production Agent', 'Allocation Agent'].includes(t.agent));

  async function previewRecovery(ex: any) {
    setBusy(true);
    setTrigger({ type: ex?.type || 'member_unavailable', allocationIds: ex?.allocation_id ? [ex.allocation_id] : undefined, source: ex });
    try {
      const res = await post(`/orders/${w.order.id}/recovery/preview`, {
        trigger: ex?.type || 'member_unavailable',
        allocation_ids: ex?.allocation_id ? [ex.allocation_id] : undefined,
        note: ex?.note,
      });
      setRecovery(res);
      const recommended = (res.options || []).find((o: any) => o.recommended) || res.options?.[0];
      setSelected(recommended?.id || null);
    } catch (e: any) {
      toast.push(e.message, 'danger');
      setTrigger(null);
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!recovery || !selected) return;
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/recovery/approve`, {
        plan_id: recovery.plan_id,
        option_id: selected,
        note,
      });
      toast.push(`Recovery approved. Plan version ${res.plan_version} created and members notified.`, 'ok');
      setRecovery(null);
      setTrigger(null);
      setNote('');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function resolve(ex: any) {
    try {
      await post(`/orders/${w.order.id}/exceptions/${ex.id}/resolve`, { note: 'Handled directly with the member.' });
      toast.push('Exception closed without changing the plan.', 'ok');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    }
  }

  const option = useMemo(() => (recovery?.options || []).find((o: any) => o.id === selected), [recovery, selected]);

  const levelTone = risk?.level === 'critical' ? 'danger' : risk?.level === 'high' ? 'warn' : risk?.level === 'medium' ? 'warn' : 'ok';

  return (
    <div className="stack gap-24">
      <div className="grid g4">
        <div className="stat">
          <span className="k">Deadline risk</span>
          <span className="v" style={{ textTransform: 'capitalize', color: risk?.level === 'critical' ? 'var(--danger)' : undefined }}>{risk?.level || '—'}</span>
          <span className="s">{risk ? `${risk.days_left} days left` : ''}</span>
        </div>
        <div className="stat">
          <span className="k">Projected finish</span>
          <span className="v" style={{ fontSize: 22 }}>{dateShort(risk?.projected_finish)}</span>
          <span className="s">{risk?.late_days > 0 ? `${risk.late_days} day(s) after the deadline` : 'inside the deadline'}</span>
        </div>
        <div className="stat">
          <span className="k">Reported complete</span>
          <span className="v">{num(rows.reduce((a: number, r: any) => a + r.completed, 0))}</span>
          <span className="s">of {num(rows.reduce((a: number, r: any) => a + r.assigned, 0))} assigned units</span>
        </div>
        <div className="stat">
          <span className="k">Disruptions</span>
          <span className="v">{openExceptions.length}</span>
          <span className="s">{openExceptions.length ? 'awaiting your decision' : 'none open'}</span>
        </div>
      </div>

      {openExceptions.length > 0 && (
        <div className="card card-flush" style={{ borderColor: '#e6cfa5' }}>
          <div className="card-head" style={{ background: 'var(--warn-soft)' }}>
            <div className="row gap-8">
              <Icon name="alert" size={15} />
              <h3 style={{ fontSize: 16 }}>Exception needs a decision</h3>
            </div>
            <Pill tone="warn">Nothing changed automatically</Pill>
          </div>
          {openExceptions.map((ex: any) => (
            <div key={ex.id} className="alert-row" style={{ alignItems: 'center' }}>
              <div className="alert-icon high"><Icon name="users" /></div>
              <div style={{ minWidth: 0 }}>
                <div className="t">{ex.member_name} — {titleCase(ex.type)}</div>
                <div className="d">{ex.note} <span className="muted">· reported {timeAgo(ex.reported_at)}</span></div>
              </div>
              <div className="row gap-6" style={{ marginLeft: 'auto' }}>
                <button className="btn btn-sm btn-ghost" onClick={() => resolve(ex)}>Mark handled</button>
                <button className="btn btn-sm btn-accent" onClick={() => previewRecovery(ex)} disabled={busy}>
                  <Icon name="sparkle" size={13} /> Preview recovery
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid g-3-2" style={{ alignItems: 'start' }}>
        <div className="card card-flush">
          <div className="card-head">
            <div>
              <h3>Progress against the approved plan</h3>
              <div className="tiny muted">Reported quantities until inspection confirms them</div>
            </div>
            <button className="btn btn-sm btn-outline" onClick={() => previewRecovery(null)} disabled={busy}>
              <Icon name="refresh" size={12} /> Simulate a disruption
            </button>
          </div>
          <div className="table-wrap">
            <table className="tbl tbl-dense">
              <thead>
                <tr><th>Member</th><th>Task</th><th className="num">Assigned</th><th className="num">Reported</th><th className="num">Remaining</th><th style={{ width: 110 }}>Progress</th><th>Projected</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.allocation_id}>
                    <td className="small">{r.member}</td>
                    <td className="small">{r.task}</td>
                    <td className="num">{r.assigned}</td>
                    <td className="num">{r.completed}</td>
                    <td className="num">{r.remaining}</td>
                    <td>
                      <div className="row gap-6">
                        <div style={{ width: 56 }}><Bar value={r.reported_pct} thin tone={r.at_risk ? 'danger' : 'forest'} /></div>
                        <span className="tiny muted num">{Math.round(r.reported_pct)}%</span>
                      </div>
                    </td>
                    <td className="small nowrap">
                      {dateShort(r.projected_finish)}
                      {r.at_risk && <div className="tiny" style={{ color: 'var(--danger)' }}>at risk</div>}
                    </td>
                    <td className="right">
                      {r.exception && !r.exception.resolved && <Pill tone="danger">exception</Pill>}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={8}><Empty title="No approved allocations yet" body="Approve an allocation plan first, then progress appears here." icon="layers" /></td></tr>
                )}
              </tbody>
            </table>
          </div>
          {risk && (
            <div className="card-body" style={{ borderTop: '1px solid var(--line-soft)' }}>
              <p className="tiny muted" style={{ margin: 0 }}>{risk.note}</p>
            </div>
          )}
        </div>

        <div className="stack gap-16">
          <div className="card card-pad">
            <div className="between mb-12">
              <h4 style={{ fontSize: 15 }}>Agent trace</h4>
              <Pill tone="gold">stateful</Pill>
            </div>
            <div className="trace">
              {trace.map((t: any) => (
                <div className={`trace-item ${t.status === 'waiting' ? 'waiting' : ''}`} key={t.id}>
                  <span className="trace-dot" />
                  <div className="trace-agent">{t.agent}</div>
                  <div className="trace-title">{t.title}</div>
                  <div className="trace-detail">{t.detail}</div>
                  <div className="trace-meta">
                    <span className="tag">{t.tool}</span>
                    <span>{timeAgo(t.created_at)}</span>
                  </div>
                </div>
              ))}
              {trace.length === 0 && <p className="small muted">No agent activity yet on this order.</p>}
            </div>
          </div>
          <div className="panel">
            <div className="row gap-8"><Icon name="lock" size={14} className="muted" /><strong style={{ fontSize: 12.5 }}>Human-in-the-loop</strong></div>
            <p className="tiny muted mt-8" style={{ margin: 0 }}>
              The production agent may detect, analyse and propose. Only you can approve a change to the
              approved plan — and every change creates a new, auditable version.
            </p>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(recovery)}
        onClose={() => { setRecovery(null); setTrigger(null); }}
        title="Recovery options"
        subtitle={
          recovery?.impact
            ? `${recovery.impact.affected_units} units affected across ${recovery.impact.affected_allocations} assignment(s) · deadline ${dateShort(recovery.impact.deadline)}`
            : ''
        }
        wide
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => { setRecovery(null); setTrigger(null); }}>Cancel</button>
            <button className="btn btn-primary" onClick={approve} disabled={busy || !selected}>
              {busy ? 'Applying…' : 'Approve this plan'}
            </button>
          </>
        }
      >
        {!recovery ? (
          <Spinner label="Analysing impact and capacity" />
        ) : (
          <>
            <div className="grid g4 gap-8 mb-16">
              <div className="inset"><div className="label">Affected</div><div className="small strong">{recovery.impact.affected_units} units</div></div>
              <div className="inset"><div className="label">Members</div><div className="small strong">{recovery.impact.members.join(', ') || '—'}</div></div>
              <div className="inset"><div className="label">Spare capacity</div><div className="small strong">{recovery.impact.candidate_capacity} units</div></div>
              <div className="inset"><div className="label">Days left</div><div className="small strong">{recovery.impact.days_left}</div></div>
            </div>

            <div className="stack gap-10">
              {(recovery.options || []).map((o: any) => (
                <button
                  key={o.id}
                  className={`option ${selected === o.id ? 'selected' : ''}`}
                  onClick={() => setSelected(o.id)}
                >
                  <div className="between">
                    <span className="o-title">
                      {o.title}
                      {o.recommended && <Pill tone="gold">Recommended</Pill>}
                      <Pill tone={o.risk === 'low' ? 'ok' : o.risk === 'medium' ? 'warn' : 'danger'}>{o.risk} risk</Pill>
                    </span>
                    <span className="row" style={{ width: 18, height: 18, borderRadius: '50%', border: `1.5px solid ${selected === o.id ? 'var(--forest)' : 'var(--line-strong)'}`, background: selected === o.id ? 'var(--forest)' : 'transparent', placeItems: 'center' }}>
                      {selected === o.id && <Icon name="check" size={11} className="" />}
                    </span>
                  </div>
                  <div className="o-desc">{o.description}</div>
                  <div className="o-stats">
                    <div className="o-stat"><div className="k">Finish</div><div className="v">{dateShort(o.completion)}</div></div>
                    <div className="o-stat"><div className="k">Deadline</div><div className="v" style={{ color: o.late_days ? 'var(--danger)' : 'var(--ok)' }}>{o.late_days ? `${o.late_days}d late` : 'on time'}</div></div>
                    <div className="o-stat"><div className="k">Cost impact</div><div className="v">{o.cost_impact ? `+${inr(o.cost_impact)}` : 'none'}</div></div>
                    <div className="o-stat"><div className="k">Units moved</div><div className="v">{o.workload_impact || 0}</div></div>
                  </div>
                  {o.assignments?.length > 0 && (
                    <div className="mt-12 small muted">
                      {o.assignments.map((a: any, i: number) => (
                        <div key={i}>{a.quantity} units of {a.task} → {a.to_member}</div>
                      ))}
                    </div>
                  )}
                </button>
              ))}
            </div>

            {option && (
              <div className="banner banner-info mt-16" style={{ fontSize: 12.5 }}>
                <Icon name="info" />
                <div>
                  <strong>Trade-off:</strong> {option.tradeoff}
                  {option.unplaced_units > 0 && ` · ${option.unplaced_units} units would still be unplaced.`}
                </div>
              </div>
            )}

            <div className="mt-16">
              <Field label="Note for the audit record">
                <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approved after speaking with the member." />
              </Field>
            </div>

            <p className="tiny muted mt-12">
              Approving creates a new plan version, notifies the members who receive the work, records the
              cost impact if any, and keeps the earlier approved plan intact for audit.
            </p>
          </>
        )}
      </Modal>
    </div>
  );
}
