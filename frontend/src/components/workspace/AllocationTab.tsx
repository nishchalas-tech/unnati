import { useEffect, useMemo, useState } from 'react';
import { post } from '../../lib/api';
import { dateShort, inr, num } from '../../lib/format';
import { Avatar, Bar, Drawer, Empty, Field, Icon, Modal, Pill, Spinner, StackedBar, useToast } from '../ui';

export default function AllocationTab({ w, reload }: { w: any; reload: (silent?: boolean) => void }) {
  const toast = useToast();
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<any>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [excludeId, setExcludeId] = useState<number | ''>('');
  const [comparison, setComparison] = useState<any>(null);
  const [challenge, setChallenge] = useState<any>(null);
  const [challengeText, setChallengeText] = useState('');
  const [respondTo, setRespondTo] = useState<any>(null);
  const [respondText, setRespondText] = useState('');
  const [members, setMembers] = useState<any[]>([]);

  const plan = w.allocation;
  const hasPlan = plan.allocations.length > 0;

  useEffect(() => {
    fetch('/api/members', { headers: { Authorization: `Bearer ${localStorage.getItem('unnati.token')}` } })
      .then((r) => r.json())
      .then((d) => setMembers(d.members || []))
      .catch(() => {});
  }, []);

  async function generate() {
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/allocation/generate`, { fairness_weight: 1 });
      setPreview(res);
      toast.push(
        res.feasible
          ? 'A feasible plan is ready. Review the reasons, then approve it.'
          : 'A plan was generated but some units could not be placed — see the shortfall.',
        res.feasible ? 'ok' : 'danger',
      );
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function approve(source: 'preview' | 'fresh') {
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/allocation/approve`, { fairness_weight: 1 });
      toast.push(`Plan version ${res.plan_version} approved. Members have been notified.`, 'ok');
      setPreview(null);
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function runCompare() {
    if (!excludeId) return;
    setBusy(true);
    try {
      const res = await post(`/orders/${w.order.id}/allocation/compare`, { exclude_member_ids: [Number(excludeId)] });
      setComparison(res);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitChallenge() {
    if (!challenge || !challengeText.trim()) return;
    setBusy(true);
    try {
      await post(`/orders/${w.order.id}/allocation/challenge`, {
        allocation_id: challenge.id,
        reason: challengeText,
      });
      toast.push('Challenge recorded. You can answer it or rerun the plan without that member.', 'ok');
      setChallenge(null);
      setChallengeText('');
      reload(true);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function respond(action: string) {
    if (!respondTo) return;
    setBusy(true);
    try {
      await post(`/challenges/${respondTo.id}/respond`, {
        action,
        response: respondText,
        exclude_member_id: respondTo.member_id || undefined,
      });
      toast.push(action === 'reroll' ? 'Plan rerun without that member; a new version was created.' : 'Response sent to the member.', 'ok');
      setRespondTo(null);
      setRespondText('');
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  const fairness = w.fairness;
  const openChallenges = (w.challenges || []).filter((c: any) => c.status === 'open');
  const segments = useMemo(
    () => (fairness.rows || []).slice(0, 8).map((r: any, i: number) => ({
      label: r.member,
      value: Math.round(r.value),
      color: ['#14463c', '#a86b1f', '#2c4a6e', '#5c7d6d', '#a4402c', '#6b3f5e', '#94a89e', '#c9a227'][i % 8],
    })),
    [fairness],
  );

  if (!hasPlan && !preview) {
    return (
      <div className="grid g-2-1" style={{ alignItems: 'start' }}>
        <div className="card card-pad-lg">
          <div className="eyebrow">Stage 02 · explainable allocation</div>
          <h2 style={{ fontSize: 23 }}>Distribute the work with a reason for every member.</h2>
          <p className="lead mt-8">
            The solver reads skills, availability, per-day capacity, work already committed on other
            orders, task dependencies and the deadline. It places the order inside real capacity, not
            by dividing the quantity by the number of women.
          </p>
          <div className="grid g2 mt-24">
            {[
              ['Skill eligibility', 'Nobody is given work she has not been trained for.'],
              ['Capacity, not headcount', 'Shares follow each member’s stated daily output.'],
              ['Committed workload', 'Time already promised elsewhere is deducted first.'],
              ['Deadline feasibility', 'Projected finish per assignment is calculated, not guessed.'],
            ].map(([t, d]) => (
              <div className="panel-white" key={t}>
                <strong style={{ fontSize: 13 }}>{t}</strong>
                <div className="small muted mt-4">{d}</div>
              </div>
            ))}
          </div>
          <div className="row gap-8 mt-24">
            <button className="btn btn-primary btn-lg" onClick={generate} disabled={busy}>
              {busy ? 'Solving…' : 'Generate a feasible plan'} <Icon name="chevronRight" size={15} />
            </button>
          </div>
        </div>
        <div className="card card-pad">
          <div className="divider-label">Task structure</div>
          <div className="mt-12">
            {w.tasks.map((t: any) => (
              <div key={t.id} className="row between" style={{ padding: '9px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <div>
                  <div className="small strong">{t.sequence}. {t.name}</div>
                  <div className="tiny muted">{t.skill_code} · {inr(t.rate_per_unit)}/unit</div>
                </div>
                <span className="num small">{num(t.quantity)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------ preview mode */
  if (preview && !hasPlan) {
    return (
      <div className="stack gap-16">
        <div className="card card-pad">
          <div className="between wrap">
            <div>
              <div className="eyebrow" style={{ marginBottom: 4 }}>Plan preview</div>
              <h3 style={{ fontSize: 19 }}>Nothing is assigned until you approve this.</h3>
            </div>
            <div className="row gap-12">
              <div className="right">
                <div className="label">Coverage</div>
                <div className="serif" style={{ fontSize: 22 }}>{preview.coverage_pct}%</div>
              </div>
              <div className="right">
                <div className="label">Members used</div>
                <div className="serif" style={{ fontSize: 22 }}>{preview.summary.members_used}</div>
              </div>
              <div className="right">
                <div className="label">Projected finish</div>
                <div className="serif" style={{ fontSize: 22 }}>{dateShort(preview.summary.projected_completion)}</div>
              </div>
            </div>
          </div>
          {!preview.feasible && (
            <div className="banner banner-warn mt-16">
              <Icon name="alert" />
              <div>
                <div className="banner-title">Capacity shortfall</div>
                {preview.infeasible.map((i: any, idx: number) => (
                  <div key={idx} className="small">{i.task}: {i.shortfall} units unplaced — {i.reason}</div>
                ))}
                <div className="tiny mt-4">You can still approve the partial plan and cover the rest with a recovery step or a longer deadline.</div>
              </div>
            </div>
          )}
          <div className="row gap-8 mt-16">
            <button className="btn btn-primary" onClick={() => approve('preview')} disabled={busy}>
              <Icon name="check" size={14} /> Approve plan v{preview.plan_version}
            </button>
            <button className="btn btn-outline" onClick={generate} disabled={busy}>
              <Icon name="refresh" size={13} /> Regenerate
            </button>
            <button className="btn btn-ghost" onClick={() => setPreview(null)}>Discard preview</button>
          </div>
        </div>

        <div className="grid g-3-2" style={{ alignItems: 'start' }}>
          <div className="card card-flush">
            <div className="card-head"><h3 style={{ fontSize: 16 }}>{preview.allocations.length} assignments</h3></div>
            <div className="table-wrap">
              <table className="tbl tbl-dense">
                <thead>
                  <tr><th>Member</th><th>Task</th><th className="num">Qty</th><th className="num">Value</th><th>Expected finish</th><th>Skill fit</th></tr>
                </thead>
                <tbody>
                  {preview.allocations.map((a: any, i: number) => (
                    <tr key={i}>
                      <td><div className="row gap-8"><Avatar name={a.member_name} size="sm" /><span className="small">{a.member_name}</span></div></td>
                      <td className="small">{a.task_name}</td>
                      <td className="num">{num(a.quantity)}</td>
                      <td className="num">{inr(a.value)}</td>
                      <td className="small">{dateShort(a.expected_completion)}</td>
                      <td><Pill tone={a.proficiency >= 4 ? 'ok' : 'neutral'}>{a.proficiency}/5</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card card-pad">
            <div className="between">
              <h4 style={{ fontSize: 15 }}>Fairness check</h4>
              <Pill tone={preview.fairness.hhi < 1800 ? 'ok' : 'warn'}>{preview.fairness.balance}</Pill>
            </div>
            <div className="tiny muted mt-4">Index {preview.fairness.hhi}</div>
            <div className="mt-16">
              {preview.fairness.rows.slice(0, 6).map((r: any) => (
                <div key={r.member_id} style={{ marginBottom: 9 }}>
                  <div className="row between tiny">
                    <span>{r.member}</span>
                    <span className="num muted">{r.value_share_pct}% value · {r.utilisation_pct}% capacity</span>
                  </div>
                  <div style={{ marginTop: 5 }}>
                    <Bar value={r.utilisation_pct} thin tone={r.utilisation_pct > 95 ? 'danger' : 'forest'} />
                  </div>
                </div>
              ))}
            </div>
            {preview.fairness.flags.map((f: any, i: number) => (
              <div key={i} className="small muted mt-8" style={{ display: 'flex', gap: 6 }}>
                <Icon name="info" size={13} /> {f.text}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------- live plan */
  return (
    <div className="stack gap-24">
      <div className="grid g4">
        <div className="stat"><span className="k">Plan version</span><span className="v">v{plan.current_version}</span><span className="s">{plan.allocations.length} live assignments</span></div>
        <div className="stat"><span className="k">Members engaged</span><span className="v">{new Set(plan.allocations.map((a: any) => a.member_id)).size}</span><span className="s">of {members.filter((m) => m.role === 'member' || m.role === 'leader').length} in the group</span></div>
        <div className="stat"><span className="k">Equity index</span><span className="v">{fairness.hhi}</span><span className="s">{fairness.balance}</span></div>
        <div className="stat"><span className="k">Open challenges</span><span className="v">{openChallenges.length}</span><span className="s">member questions to answer</span></div>
      </div>

      {openChallenges.length > 0 && (
        <div className="card card-flush">
          <div className="card-head">
            <h3 style={{ fontSize: 16 }}>Allocation challenges</h3>
            <Pill tone="warn">{openChallenges.length} open</Pill>
          </div>
          {openChallenges.map((c: any) => (
            <div key={c.id} className="alert-row" style={{ alignItems: 'center' }}>
              <div className="alert-icon medium"><Icon name="scale" /></div>
              <div style={{ minWidth: 0 }}>
                <div className="t">{c.member} questioned her assignment</div>
                <div className="d">"{c.reason}"</div>
              </div>
              <button className="btn btn-sm btn-outline" style={{ marginLeft: 'auto' }} onClick={() => { setRespondTo(c); setRespondText(''); }}>
                Respond
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid g-3-2" style={{ alignItems: 'start' }}>
        <div className="card card-flush">
          <div className="card-head">
            <div>
              <h3>Assignments</h3>
              <div className="tiny muted">Every row carries the reasoning behind it</div>
            </div>
            <div className="row gap-8">
              <button className="btn btn-outline btn-sm" onClick={() => setCompareOpen(true)}>
                <Icon name="scale" size={13} /> Compare alternative
              </button>
              <button className="btn btn-outline btn-sm" onClick={generate} disabled={busy}>
                <Icon name="refresh" size={13} /> New plan
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table className="tbl tbl-dense">
              <thead>
                <tr>
                  <th>Member</th><th>Task</th><th className="num">Qty</th>
                  <th className="num">Value</th><th>Finish by</th><th>Reported</th><th />
                </tr>
              </thead>
              <tbody>
                {plan.allocations.map((a: any) => (
                  <tr key={a.id}>
                    <td>
                      <div className="row gap-8">
                        <Avatar name={a.member_name} accent={a.member_accent} size="sm" />
                        <span className="small">{a.member_name}</span>
                      </div>
                    </td>
                    <td className="small">{a.task_name}</td>
                    <td className="num">{num(a.quantity)}</td>
                    <td className="num">{inr(a.value)}</td>
                    <td className="small nowrap">{dateShort(a.expected_completion)}</td>
                    <td style={{ minWidth: 92 }}>
                      <div className="row gap-6">
                        <div style={{ width: 52 }}><Bar value={a.progress?.pct || 0} thin /></div>
                        <span className="tiny muted num">{a.progress?.completed ?? 0}</span>
                      </div>
                    </td>
                    <td className="right">
                      <button className="btn btn-ghost btn-sm" onClick={() => setDrawer(a)} title="Why this member?">
                        Why <Icon name="chevronRight" size={11} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="stack gap-16">
          <div className="card card-pad">
            <div className="between">
              <h4 style={{ fontSize: 15 }}>Fairness audit</h4>
              <Pill tone={fairness.hhi < 1800 ? 'ok' : 'warn'}>{fairness.balance}</Pill>
            </div>
            <p className="tiny muted mt-4">{fairness.note}</p>
            <div className="mt-16">
              {fairness.rows.map((r: any) => (
                <div key={r.member_id} style={{ marginBottom: 10 }}>
                  <div className="row between tiny">
                    <span className="truncate" style={{ maxWidth: 130 }}>{r.member}</span>
                    <span className="num muted">{r.value_share_pct}% · {r.units}u</span>
                  </div>
                  <div style={{ marginTop: 5 }}>
                    <Bar value={r.utilisation_pct} thin tone={r.utilisation_pct > 95 ? 'danger' : 'ochre'} />
                  </div>
                </div>
              ))}
            </div>
            {fairness.flags.length > 0 && (
              <div className="mt-16">
                {fairness.flags.map((f: any, i: number) => (
                  <div key={i} className="small" style={{ display: 'flex', gap: 7, marginBottom: 6, color: f.level === 'high' ? 'var(--danger)' : 'var(--ink-2)' }}>
                    <Icon name={f.level === 'high' ? 'alert' : 'info'} size={13} /> <span>{f.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card card-pad">
            <div className="label mb-8">Value across the group</div>
            {segments.length ? <StackedBar segments={segments} /> : <span className="small muted">No plan yet.</span>}
            <p className="tiny muted mt-12" style={{ margin: 0 }}>
              The system makes concentration visible; it never forces equal payouts. Rates are decided by
              the group and recorded on the rate card.
            </p>
          </div>
        </div>
      </div>

      {/* why drawer */}
      <Drawer
        open={Boolean(drawer)}
        onClose={() => setDrawer(null)}
        title={drawer ? `Why ${drawer.member_name}?` : ''}
        subtitle={drawer ? `${drawer.quantity} units of ${drawer.task_name} · plan v${drawer.plan_version}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setDrawer(null)}>Close</button>
            <button
              className="btn btn-outline"
              onClick={() => {
                setChallenge(drawer);
                setDrawer(null);
                setChallengeText('');
              }}
            >
              <Icon name="scale" size={13} /> Record a challenge
            </button>
          </>
        }
      >
        {drawer && (
          <>
            <div className="row between mb-8">
              <div className="label">Why this member, in recorded facts</div>
              {drawer.explanation?.derived && <span className="pill pill-neutral tiny">derived</span>}
            </div>
            <ul className="reasons mb-16">
              {(drawer.explanation?.reasons || []).map((r: string, i: number) => <li key={i}>{r}</li>)}
            </ul>
            <div className="grid g2 gap-8 mb-16 factor-grid">
              {Object.entries(drawer.explanation?.factors || {}).map(([k, v]) => (
                <div key={k} className="inset">
                  <div className="tiny label" style={{ textTransform: 'uppercase' }}>{k.replace(/_/g, ' ')}</div>
                  <div className="small strong num">
                    {typeof v === 'object' && v
                      ? (v as any).code
                        ? `${(v as any).code} · ${(v as any).proficiency}★`
                        : JSON.stringify(v)
                      : String(v)}
                  </div>
                </div>
              ))}
            </div>
            <div className="divider-label mb-8">Eligible alternatives</div>
            {(drawer.explanation?.alternatives || []).length === 0 && (
              <p className="small muted">
                No other available member holds this skill, so this task had only one possible holder.
              </p>
            )}
            {(drawer.explanation?.alternatives || []).map((alt: any) => (
              <div key={alt.member_id} className="row between" style={{ padding: '8px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <div>
                  <div className="small strong">{alt.member_name}</div>
                  <div className="tiny muted">
                    {alt.proficiency ? `${alt.proficiency}★` : alt.note}
                    {alt.note && alt.proficiency ? ` · ${alt.note}` : ''}
                  </div>
                </div>
                <div className="right">
                  <div className="tiny muted">already holds</div>
                  <div className="small num">{alt.current_units ?? alt.spare_units ?? 0}u</div>
                </div>
              </div>
            ))}
            <div className="banner banner-gold mt-16" style={{ fontSize: 12 }}>
              <Icon name="info" />
              <div>{drawer.explanation?.fairness_note || 'Balanced against capacity share.'}</div>
            </div>
          </>
        )}
      </Drawer>

      {/* compare modal */}
      <Modal
        open={compareOpen}
        onClose={() => { setCompareOpen(false); setComparison(null); }}
        title="What if this member were not available?"
        subtitle="Generates an alternative feasible plan and shows exactly what moves."
        wide
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => { setCompareOpen(false); setComparison(null); }}>Close</button>
            <button className="btn btn-primary" onClick={runCompare} disabled={busy || !excludeId}>
              {busy ? 'Solving…' : 'Generate alternative'}
            </button>
          </>
        }
      >
        <Field label="Member to exclude">
          <select className="select" value={excludeId} onChange={(e) => setExcludeId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Select a member…</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name} — {m.skills?.map((s: any) => s.skill).join(', ')}</option>
            ))}
          </select>
        </Field>
        {comparison && (
          <div className="mt-24">
            <div className="grid g2 gap-12">
              <div className="panel-white">
                <div className="label">Current plan</div>
                <div className="small mt-8">Coverage <strong className="num">{comparison.baseline.coverage_pct}%</strong></div>
                <div className="small">Equity index <strong className="num">{comparison.baseline.fairness.hhi}</strong></div>
                <div className="small">Finish <strong>{dateShort(comparison.baseline.projected_completion)}</strong></div>
              </div>
              <div className="panel-white" style={{ borderColor: comparison.alternative.feasible ? 'var(--ok)' : 'var(--warn)' }}>
                <div className="label">Without {comparison.excluded.join(', ')}</div>
                <div className="small mt-8">Coverage <strong className="num">{comparison.alternative.coverage_pct}%</strong></div>
                <div className="small">Equity index <strong className="num">{comparison.alternative.fairness.hhi}</strong></div>
                <div className="small">Finish <strong>{dateShort(comparison.alternative.projected_completion)}</strong></div>
              </div>
            </div>
            <div className="divider-label mt-24 mb-8">What moves</div>
            {comparison.deltas.length === 0 && <p className="small muted">Nothing changes — another member with spare capacity absorbs the work.</p>}
            {comparison.deltas.map((d: any, i: number) => (
              <div key={i} className="row between small" style={{ padding: '7px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                <span>{d.member}</span>
                <span className="num muted">{d.before} → {d.after} <strong style={{ color: d.delta > 0 ? 'var(--ok)' : 'var(--danger)' }}>({d.delta > 0 ? '+' : ''}{d.delta})</strong></span>
              </div>
            ))}
            {!comparison.alternative.feasible && (
              <div className="banner banner-warn mt-16" style={{ fontSize: 12 }}>
                <Icon name="alert" />
                <div>
                  Excluding her leaves a shortfall: {comparison.alternative.infeasible.map((x: any) => `${x.shortfall} units of ${x.task}`).join(', ')}.
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(challenge)}
        onClose={() => setChallenge(null)}
        title="Record a challenge"
        subtitle={challenge ? `${challenge.member_name} · ${challenge.quantity} units of ${challenge.task_name}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setChallenge(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitChallenge} disabled={busy || !challengeText.trim()}>
              Record challenge
            </button>
          </>
        }
      >
        <Field label="What is being questioned?" hint="A member can also raise this from her own phone; it arrives here the same way.">
          <textarea
            className="textarea"
            value={challengeText}
            onChange={(e) => setChallengeText(e.target.value)}
            placeholder="I have a tailoring exam for three days and cannot finish 180 pieces by Friday."
          />
        </Field>
      </Modal>

      <Modal
        open={Boolean(respondTo)}
        onClose={() => setRespondTo(null)}
        title="Respond to the challenge"
        subtitle={respondTo ? `${respondTo.member}: "${respondTo.reason}"` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setRespondTo(null)}>Cancel</button>
            <button className="btn btn-outline" onClick={() => respond('answer')} disabled={busy || !respondText.trim()}>
              Send explanation
            </button>
            <button className="btn btn-primary" onClick={() => respond('reroll')} disabled={busy}>
              {busy ? 'Working…' : 'Rerun without her'}
            </button>
          </>
        }
      >
        <p className="small muted">
          Rerunning creates a new plan version that redistributes her work to eligible members with spare
          capacity. The original approved plan stays in the record.
        </p>
        <div className="mt-16">
          <Field label="Explanation to the member">
            <textarea className="textarea" value={respondText} onChange={(e) => setRespondText(e.target.value)} placeholder="You had the highest spare capacity for this skill; I have now moved 60 pieces to Renuka." />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
