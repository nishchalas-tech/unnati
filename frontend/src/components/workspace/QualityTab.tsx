import { useEffect, useMemo, useState } from 'react';
import { get, post } from '../../lib/api';
import { dateLong, dateShort, inr, pct, titleCase } from '../../lib/format';
import { Bar, Empty, Field, Icon, Modal, Pill, useToast } from '../ui';

const STAGES = [
  { id: 'material', label: 'Material / input', n: 1 },
  { id: 'mid', label: 'Mid-production', n: 2 },
  { id: 'batch', label: 'Batch completion', n: 3 },
  { id: 'final', label: 'Final acceptance', n: 4 },
];

const DEFECTS = [
  'measurement', 'stitch_quality', 'finishing', 'fabric_shade',
  'weight', 'sealing', 'labelling', 'packaging', 'hygiene', 'dimension', 'other',
];

type ChecklistItem = { item: string };

export default function QualityTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checklists, setChecklists] = useState<Record<string, ChecklistItem[]>>({});
  const [closeRework, setCloseRework] = useState<any>(null);
  const [finalOpen, setFinalOpen] = useState(false);

  const [form, setForm] = useState({
    stage: 'batch',
    batch_code: '',
    allocation_id: '',
    inspected_qty: '',
    accepted_qty: '',
    rejected_qty: '',
    defect_type: 'stitch_quality',
    severity: 'minor',
    inspector: '',
    note: '',
  });
  const [checks, setChecks] = useState<Record<string, 'pass' | 'fail'>>({});

  const [reworkForm, setReworkForm] = useState({ reinspected_qty: '', accepted_after: '', note: '' });
  const [acceptForm, setAcceptForm] = useState({ accepted_qty: '', inspected_qty: '', batch_code: 'FINAL', note: '' });

  useEffect(() => {
    get('/quality/checklists').then((d) => setChecklists(d.checklists || {})).catch(() => {});
  }, []);

  const suggested = checklists[w.order.product_category] || [];
  const totals = w.quality.totals;
  const inspections = w.quality.inspections || [];
  const reworks = w.quality.reworks || [];
  const openReworks = reworks.filter((r: any) => r.status === 'open' || r.status === 'in_progress');

  const stageCounts = useMemo(() => {
    const out: Record<string, number> = {};
    inspections.forEach((i: any) => (out[i.stage] = (out[i.stage] || 0) + 1));
    return out;
  }, [inspections]);

  function setInspected(value: string) {
    const inspected = Number(value) || 0;
    const accepted = Number(form.accepted_qty) || 0;
    setForm((f) => ({
      ...f,
      inspected_qty: value,
      rejected_qty: inspected && accepted ? String(Math.max(0, inspected - accepted)) : f.rejected_qty,
    }));
  }

  async function submitInspection() {
    setBusy(true);
    try {
      const inspected = Number(form.inspected_qty);
      const accepted = Number(form.accepted_qty);
      const body = {
        stage: form.stage,
        batch_code: form.batch_code || undefined,
        allocation_id: form.allocation_id ? Number(form.allocation_id) : undefined,
        inspected_qty: inspected,
        accepted_qty: accepted,
        rejected_qty: Math.max(0, inspected - accepted),
        defect_type: accepted < inspected ? form.defect_type : undefined,
        severity: form.severity,
        inspector: form.inspector || undefined,
        note: form.note || undefined,
        checklist: Object.entries(checks).map(([item, result]) => ({ item, result })),
      };
      const res = await post(`/orders/${w.order.id}/inspections`, body);
      toast.push(
        res.rework_id
          ? `Inspection recorded. Rework task created for ${inspected - accepted} pieces.`
          : 'Inspection recorded with no rejects.',
        'ok',
      );
      setOpen(false);
      setForm({ stage: 'batch', batch_code: '', allocation_id: '', inspected_qty: '', accepted_qty: '', rejected_qty: '', defect_type: 'stitch_quality', severity: 'minor', inspector: '', note: '' });
      setChecks({});
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitClose() {
    setBusy(true);
    try {
      await post(`/rework/${closeRework.id}/close`, {
        reinspected_qty: Number(reworkForm.reinspected_qty),
        accepted_after: Number(reworkForm.accepted_after),
        note: reworkForm.note,
      });
      toast.push('Rework closed. Accepted quantity now feeds earnings.', 'ok');
      setCloseRework(null);
      setReworkForm({ reinspected_qty: '', accepted_after: '', note: '' });
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitFinal() {
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/final-acceptance`, {
        accepted_qty: Number(acceptForm.accepted_qty),
        inspected_qty: Number(acceptForm.inspected_qty || acceptForm.accepted_qty),
        batch_code: acceptForm.batch_code,
        note: acceptForm.note,
      });
      toast.push('Final acceptance recorded. Earnings can now be calculated from accepted quantities.', 'ok');
      setFinalOpen(false);
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack gap-24">
      <div className="grid g4">
        <div className="stat"><span className="k">Inspected</span><span className="v">{totals.inspected}</span><span className="s">units across all checkpoints</span></div>
        <div className="stat"><span className="k">Accepted</span><span className="v">{totals.accepted}</span><span className="s">{totals.acceptance_pct !== null ? `${totals.acceptance_pct}% acceptance` : 'no inspections yet'}</span></div>
        <div className="stat"><span className="k">Rejected</span><span className="v" style={{ color: totals.rejected ? 'var(--danger)' : undefined }}>{totals.rejected}</span><span className="s">recorded with defect type</span></div>
        <div className="stat stat-accent"><span className="k">Open rework</span><span className="v">{totals.open_rework}</span><span className="s">blocks final acceptance</span></div>
      </div>

      <div className="card card-pad">
        <div className="between mb-16">
          <div>
            <h3 style={{ fontSize: 16 }}>Four checkpoints</h3>
            <div className="tiny muted">Quality is recorded during production, not after consolidation</div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
            <Icon name="plus" size={13} /> Record inspection
          </button>
        </div>
        <div className="grid g4" style={{ gap: 10 }}>
          {STAGES.map((s) => {
            const count = stageCounts[s.id] || 0;
            return (
              <div key={s.id} className={`panel-white`} style={{ borderTop: `3px solid ${count ? 'var(--forest)' : 'var(--line)'}` }}>
                <div className="row between">
                  <span className="mono tiny muted">{s.n}</span>
                  {count > 0 ? <Pill tone="ok">{count} recorded</Pill> : <Pill tone="neutral">pending</Pill>}
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6 }}>{s.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid g-3-2" style={{ alignItems: 'start' }}>
        <div className="card card-flush">
          <div className="card-head"><h3>Inspection records</h3></div>
          <div className="table-wrap">
            <table className="tbl tbl-dense">
              <thead>
                <tr><th>Batch</th><th>Stage</th><th>Member</th><th className="num">Insp.</th><th className="num">Acc.</th><th className="num">Rej.</th><th>Defect</th><th>Status</th><th>Date</th></tr>
              </thead>
              <tbody>
                {inspections.map((i: any) => (
                  <tr key={i.id}>
                    <td className="mono small">{i.batch_code}</td>
                    <td className="small">{titleCase(i.stage)}</td>
                    <td className="small">{i.member_name || '—'}</td>
                    <td className="num">{i.inspected_qty}</td>
                    <td className="num">{i.accepted_qty}</td>
                    <td className="num" style={{ color: i.rejected_qty ? 'var(--danger)' : undefined }}>{i.rejected_qty}</td>
                    <td className="small">
                      {i.defect_type ? titleCase(i.defect_type) : '—'}
                      {i.defect_type && <div className="tiny muted">{i.severity}</div>}
                    </td>
                    <td><Pill tone={i.status === 'accepted' ? 'ok' : i.status === 'rework' ? 'warn' : 'danger'}>{titleCase(i.status)}</Pill></td>
                    <td className="small nowrap">{dateShort(i.created_at)}</td>
                  </tr>
                ))}
                {inspections.length === 0 && (
                  <tr><td colSpan={9}><Empty title="No inspections recorded" body="Record the material check first, then batch inspections as the work comes in." icon="clipboard" /></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="stack gap-16">
          <div className="card card-pad">
            <div className="between mb-12">
              <h4 style={{ fontSize: 15 }}>Rework</h4>
              {openReworks.length > 0 && <Pill tone="warn">{openReworks.length} open</Pill>}
            </div>
            {reworks.length === 0 && <p className="small muted">No rework recorded on this order.</p>}
            {reworks.map((r: any) => (
              <div key={r.id} style={{ padding: '10px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <div className="between">
                  <span className="small strong">{r.quantity} pieces · {r.member_name || 'unassigned'}</span>
                  <Pill tone={r.status === 'closed' ? 'ok' : 'warn'}>{titleCase(r.status)}</Pill>
                </div>
                <div className="tiny muted mt-4">{r.reason}</div>
                <div className="tiny muted">
                  Due {dateShort(r.due_date)} · cost impact {inr(r.cost_impact)}
                  {r.status === 'closed' && ` · accepted ${r.accepted_after}/${r.reinspected_qty}`}
                </div>
                {(r.status === 'open' || r.status === 'in_progress') && (
                  <button
                    className="btn btn-sm btn-outline mt-8"
                    onClick={() => {
                      setCloseRework(r);
                      setReworkForm({ reinspected_qty: String(r.quantity), accepted_after: String(r.quantity), note: '' });
                    }}
                  >
                    Reinspect & close
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="card card-pad">
            <h4 style={{ fontSize: 15 }} className="mb-8">Final acceptance</h4>
            <p className="small muted">
              Subjective quality on handmade products stays a human decision. Recording final acceptance
              locks the accepted quantity that earnings will be computed from.
            </p>
            <button className="btn btn-primary btn-sm btn-block mt-12" onClick={() => setFinalOpen(true)}>
              <Icon name="check" size={13} /> Record final acceptance
            </button>
            <div className="tiny muted mt-8">
              {w.order.status === 'earnings' || w.order.status === 'paid' || w.order.status === 'delivered'
                ? 'Final acceptance already recorded for this order.'
                : 'Required before earnings are calculated.'}
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record an inspection"
        subtitle="Accepted and rejected must add up to the inspected quantity."
        wide
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitInspection} disabled={busy || !form.inspected_qty || !form.accepted_qty}>
              {busy ? 'Recording…' : 'Record inspection'}
            </button>
          </>
        }
      >
        <div className="grid g3 gap-12">
          <Field label="Checkpoint">
            <select className="select" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
              {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Batch code" hint="Auto-generated if left blank">
            <input className="input" value={form.batch_code} onChange={(e) => setForm({ ...form, batch_code: e.target.value })} placeholder="B-124" />
          </Field>
          <Field label="Member / assignment">
            <select className="select" value={form.allocation_id} onChange={(e) => setForm({ ...form, allocation_id: e.target.value })}>
              <option value="">Not member-specific</option>
              {w.allocation.allocations.map((a: any) => (
                <option key={a.id} value={a.id}>{a.member_name} — {a.task_name} ({a.quantity})</option>
              ))}
            </select>
          </Field>
          <Field label="Inspected">
            <input className="input" inputMode="numeric" value={form.inspected_qty} onChange={(e) => setInspected(e.target.value)} />
          </Field>
          <Field label="Accepted">
            <input className="input" inputMode="numeric" value={form.accepted_qty} onChange={(e) => setForm({ ...form, accepted_qty: e.target.value })} />
          </Field>
          <Field label="Rejected">
            <input className="input" value={form.rejected_qty} readOnly style={{ background: 'var(--paper-2)' }} />
          </Field>
          <Field label="Defect type">
            <select className="select" value={form.defect_type} onChange={(e) => setForm({ ...form, defect_type: e.target.value })}>
              {DEFECTS.map((d) => <option key={d} value={d}>{titleCase(d)}</option>)}
            </select>
          </Field>
          <Field label="Severity">
            <select className="select" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
              <option value="minor">Minor</option>
              <option value="major">Major</option>
              <option value="critical">Critical</option>
            </select>
          </Field>
          <Field label="Inspector">
            <input className="input" value={form.inspector} onChange={(e) => setForm({ ...form, inspector: e.target.value })} placeholder="Your name" />
          </Field>
        </div>

        <div className="divider-label mt-24 mb-8">Checklist · {w.order.product_category}</div>
        {suggested.map((c) => (
          <div key={c.item} className="row between" style={{ padding: '7px 0', borderBottom: '1px dashed var(--line-soft)' }}>
            <span className="small">{c.item}</span>
            <div className="row gap-4">
              {(['pass', 'fail'] as const).map((v) => (
                <button
                  key={v}
                  className={`btn btn-sm ${checks[c.item] === v ? (v === 'pass' ? 'btn-primary' : 'btn-danger') : 'btn-outline'}`}
                  onClick={() => setChecks({ ...checks, [c.item]: v })}
                >
                  {v === 'pass' ? 'Pass' : 'Fail'}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="mt-16">
          <Field label="Note">
            <textarea className="textarea" style={{ minHeight: 68 }} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="What exactly was wrong and on how many pieces?" />
          </Field>
        </div>
        <div className="banner banner-info mt-16" style={{ fontSize: 12 }}>
          <Icon name="info" />
          <div>Rejects create a rework task automatically — the member is informed, not blamed. Cost and deadline impact are recorded.</div>
        </div>
      </Modal>

      <Modal
        open={Boolean(closeRework)}
        onClose={() => setCloseRework(null)}
        title="Reinspect rework"
        subtitle={closeRework ? `${closeRework.quantity} pieces returned by ${closeRework.member_name || 'the member'}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setCloseRework(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitClose} disabled={busy}>
              {busy ? 'Closing…' : 'Close rework'}
            </button>
          </>
        }
      >
        <div className="grid g2 gap-12">
          <Field label="Reinspected quantity">
            <input className="input" inputMode="numeric" value={reworkForm.reinspected_qty} onChange={(e) => setReworkForm({ ...reworkForm, reinspected_qty: e.target.value })} />
          </Field>
          <Field label="Accepted after rework">
            <input className="input" inputMode="numeric" value={reworkForm.accepted_after} onChange={(e) => setReworkForm({ ...reworkForm, accepted_after: e.target.value })} />
          </Field>
        </div>
        <div className="mt-12">
          <Field label="Note">
            <input className="input" value={reworkForm.note} onChange={(e) => setReworkForm({ ...reworkForm, note: e.target.value })} placeholder="Re-stitched and measured in front of the leader." />
          </Field>
        </div>
      </Modal>

      <Modal
        open={finalOpen}
        onClose={() => setFinalOpen(false)}
        title="Record final group acceptance"
        subtitle="This is the human decision that turns production into payable earnings."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setFinalOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitFinal} disabled={busy || !acceptForm.accepted_qty}>
              {busy ? 'Saving…' : 'Record acceptance'}
            </button>
          </>
        }
      >
        <div className="grid g2 gap-12">
          <Field label="Inspected quantity">
            <input className="input" inputMode="numeric" value={acceptForm.inspected_qty} onChange={(e) => setAcceptForm({ ...acceptForm, inspected_qty: e.target.value })} placeholder={String(w.order.quantity)} />
          </Field>
          <Field label="Accepted quantity">
            <input className="input" inputMode="numeric" value={acceptForm.accepted_qty} onChange={(e) => setAcceptForm({ ...acceptForm, accepted_qty: e.target.value })} placeholder={String(w.order.quantity)} />
          </Field>
        </div>
        <div className="mt-12">
          <Field label="Note">
            <textarea className="textarea" style={{ minHeight: 70 }} value={acceptForm.note} onChange={(e) => setAcceptForm({ ...acceptForm, note: e.target.value })} placeholder="Group inspected the balance and accepted with 14 pieces set aside." />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
