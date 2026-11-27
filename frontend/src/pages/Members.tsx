import { useState } from 'react';
import { AppShell } from '../components/Layout';
import { Avatar, Bar, Drawer, Field, Icon, Modal, Pill, Spinner, useToast } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { patch, post, put } from '../lib/api';
import { num, pct, titleCase } from '../lib/format';

const SKILLS = ['cutting', 'stitching', 'finishing', 'packing', 'food_prep'];
const AVAILABILITY = ['available', 'partial', 'unavailable'];

export default function Members() {
  const toast = useToast();
  const { data, loading, reload } = useFetch<any>('/members');
  const [edit, setEdit] = useState<any>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<any>({ name: '', capacity_per_day: 30, availability: 'available', role: 'member' });
  const [skills, setSkills] = useState<Array<{ skill: string; proficiency: number; units_per_day: number }>>([]);
  const [newMember, setNewMember] = useState({ name: '', name_kn: '', phone: '', pin: '1111', capacity_per_day: 30 });

  const members = data?.members || [];
  const active = members.filter((m: any) => m.is_active);
  const totalCapacity = active.reduce((a: number, m: any) => a + (m.capacity_per_day || 0), 0);

  function openEdit(m: any) {
    setEdit(m);
    setForm({ name: m.name, capacity_per_day: m.capacity_per_day, availability: m.availability, role: m.role });
    setSkills((m.skills || []).map((s: any) => ({ skill: s.skill, proficiency: s.proficiency, units_per_day: s.units_per_day })));
  }

  async function saveMember() {
    if (!edit) return;
    setBusy(true);
    try {
      await patch(`/members/${edit.id}`, {
        capacity_per_day: Number(form.capacity_per_day),
        availability: form.availability,
        role: form.role,
      });
      await put(`/members/${edit.id}/skills`, skills.filter((s) => s.skill));
      toast.push(`${edit.name} updated. New plans will use the new capacity and skills.`, 'ok');
      setEdit(null);
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function addMember() {
    setBusy(true);
    try {
      await post('/members', {
        ...newMember,
        capacity_per_day: Number(newMember.capacity_per_day),
        skills: ['stitching'].map((skill) => ({ skill, proficiency: 3, units_per_day: Number(newMember.capacity_per_day) })),
      });
      toast.push(`${newMember.name} added to the group. Set her skills next.`, 'ok');
      setAddOpen(false);
      setNewMember({ name: '', name_kn: '', phone: '', pin: '1111', capacity_per_day: 30 });
      reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell crumbs={[{ label: 'Members & skills' }]}>
      <div className="page page-wide">
        <div className="page-head">
          <div>
            <div className="eyebrow">The group</div>
            <h1>Members, skills and real capacity.</h1>
            <div className="sub">
              The allocation engine is only as fair as this data. Capacity is what a member says she can
              actually produce in a day — not a target set for her.
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
            <Icon name="plus" size={14} /> Add member
          </button>
        </div>

        <div className="grid g4 mb-24">
          <div className="stat"><span className="k">Active members</span><span className="v">{active.length}</span><span className="s">of {members.length} on record</span></div>
          <div className="stat"><span className="k">Daily capacity</span><span className="v">{num(totalCapacity)}</span><span className="s">units across the group</span></div>
          <div className="stat"><span className="k">Available today</span><span className="v">{active.filter((m: any) => m.availability === 'available').length}</span><span className="s">{active.filter((m: any) => m.availability === 'unavailable').length} unavailable</span></div>
          <div className="stat stat-accent"><span className="k">Committed work</span><span className="v">{num(active.reduce((a: number, m: any) => a + (m.committed_units || 0), 0))}</span><span className="s">units already promised</span></div>
        </div>

        <div className="card card-flush">
          {loading ? (
            <Spinner />
          ) : (
            <div className="table-wrap">
              <table className="tbl tbl-lg members-table">
                <thead>
                  <tr>
                    <th>Member</th><th className="hide-md">Role</th><th className="skills-col">Skills</th>
                    <th className="num hide-md">Capacity/day</th>
                    <th>Availability</th><th className="num">Open work</th>
                    <th className="hide-sm" style={{ width: 130 }}>Load</th><th />
                  </tr>
                </thead>
                <tbody>
                  {members.map((m: any) => {
                    const load = m.gross_capacity ? Math.min(100, ((m.committed_units || 0) / m.gross_capacity) * 100) : 0;
                    return (
                      <tr key={m.id} className="row-click" onClick={() => openEdit(m)}>
                        <td>
                          <div className="row gap-10">
                            <Avatar name={m.name} accent={m.accent} />
                            <div>
                              <div className="cell-main">{m.name}</div>
                              <div className="cell-sub">{m.name_kn} · {m.phone}</div>
                              <div className="cell-sub only-sm">{m.committed_units || 0} units promised</div>
                            </div>
                          </div>
                        </td>
                        <td className="hide-md"><Pill tone={m.role === 'leader' ? 'gold' : 'neutral'}>{m.role === 'leader' ? 'Leader' : 'Member'}</Pill></td>
                        <td>
                          <div className="row gap-4 wrap">
                            {(m.skills || []).map((s: any) => (
                              <span className="tag" key={s.skill}>{s.skill} {s.proficiency}★</span>
                            ))}
                            {!m.skills?.length && <span className="tiny muted">no skills recorded</span>}
                          </div>
                        </td>
                        <td className="num hide-md">{m.capacity_per_day}</td>
                        <td>
                          <Pill tone={m.availability === 'available' ? 'ok' : m.availability === 'partial' ? 'warn' : 'danger'}>
                            {titleCase(m.availability)}
                          </Pill>
                        </td>
                        <td className="num">{m.open_units}</td>
                        <td className="hide-sm">
                          <div className="row gap-8">
                            <div className="grow"><Bar value={load} thin tone={load > 90 ? 'danger' : 'ochre'} /></div>
                            <span className="tiny muted num">{Math.round(load)}%</span>
                          </div>
                        </td>
                        <td className="right"><Icon name="chevronRight" size={14} className="muted" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid g3 mt-24">
          {[
            ['Capacity is self-reported', 'A member can change her own availability; the leader can update capacity after a conversation.'],
            ['Skills decide eligibility', 'The solver never assigns a task a member is not trained for — no exceptions for convenience.'],
            ['Committed work is deducted', 'Time already promised on another live order is subtracted before a new plan is built.'],
          ].map(([t, d]) => (
            <div className="panel" key={t}>
              <strong style={{ fontSize: 13 }}>{t}</strong>
              <p className="small muted mt-8" style={{ margin: 0 }}>{d}</p>
            </div>
          ))}
        </div>
      </div>

      <Drawer
        open={Boolean(edit)}
        onClose={() => setEdit(null)}
        title={edit?.name || ''}
        subtitle={edit ? `${edit.name_kn || ''} · ${edit.phone}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveMember} disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        {edit && (
          <>
            <div className="grid g2 gap-12">
              <Field label="Daily capacity (units)">
                <input className="input" inputMode="numeric" value={form.capacity_per_day} onChange={(e) => setForm({ ...form, capacity_per_day: e.target.value })} />
              </Field>
              <Field label="Availability">
                <select className="select" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })}>
                  {AVAILABILITY.map((a) => <option key={a} value={a}>{titleCase(a)}</option>)}
                </select>
              </Field>
              <Field label="Role" hint="Leaders can approve quotes, plans and payouts.">
                <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="member">Member</option>
                  <option value="leader">Leader / designated approver</option>
                  <option value="facilitator">Facilitator</option>
                </select>
              </Field>
              <div className="field">
                <label>Committed work</label>
                <div className="inset small">
                  {edit.committed_units} units · {pct(edit.gross_capacity ? (edit.committed_units / edit.gross_capacity) * 100 : 0)} of her 14-day capacity
                </div>
              </div>
            </div>

            <div className="divider-label mt-24 mb-12">Skills</div>
            {skills.map((s, i) => (
              <div key={i} className="row gap-8 mb-8">
                <select
                  className="select input-sm"
                  style={{ width: 130 }}
                  value={s.skill}
                  onChange={(e) => setSkills(skills.map((x, j) => (j === i ? { ...x, skill: e.target.value } : x)))}
                >
                  {SKILLS.map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}
                </select>
                <div className="row gap-4">
                  {[1, 2, 3, 4, 5].map((p) => (
                    <button
                      key={p}
                      className={`btn btn-sm ${s.proficiency === p ? 'btn-primary' : 'btn-outline'}`}
                      style={{ padding: '3px 8px' }}
                      onClick={() => setSkills(skills.map((x, j) => (j === i ? { ...x, proficiency: p } : x)))}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  className="input input-sm"
                  style={{ width: 90 }}
                  inputMode="numeric"
                  value={s.units_per_day}
                  onChange={(e) => setSkills(skills.map((x, j) => (j === i ? { ...x, units_per_day: Number(e.target.value) } : x)))}
                  title="Units per day for this skill"
                />
                <button className="btn btn-ghost btn-icon" onClick={() => setSkills(skills.filter((_, j) => j !== i))} aria-label="Remove skill">
                  <Icon name="x" size={13} />
                </button>
              </div>
            ))}
            <button className="btn btn-outline btn-sm" onClick={() => setSkills([...skills, { skill: 'stitching', proficiency: 3, units_per_day: Number(form.capacity_per_day) }])}>
              <Icon name="plus" size={12} /> Add skill
            </button>
            <p className="tiny muted mt-12">
              Proficiency affects speed weighting in the plan. Units per day is the realistic daily output for
              that specific skill.
            </p>
          </>
        )}
      </Drawer>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a member"
        subtitle="She can sign in with her phone number and PIN, or a facilitator can help her."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setAddOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={addMember} disabled={busy || !newMember.name || !newMember.phone}>
              {busy ? 'Adding…' : 'Add member'}
            </button>
          </>
        }
      >
        <div className="grid g2 gap-12">
          <Field label="Name (English)">
            <input className="input" value={newMember.name} onChange={(e) => setNewMember({ ...newMember, name: e.target.value })} />
          </Field>
          <Field label="Name (Kannada)">
            <input className="input" value={newMember.name_kn} onChange={(e) => setNewMember({ ...newMember, name_kn: e.target.value })} />
          </Field>
          <Field label="Phone number">
            <input className="input" inputMode="numeric" value={newMember.phone} onChange={(e) => setNewMember({ ...newMember, phone: e.target.value })} placeholder="9000000016" />
          </Field>
          <Field label="PIN">
            <input className="input" value={newMember.pin} onChange={(e) => setNewMember({ ...newMember, pin: e.target.value })} />
          </Field>
          <Field label="Daily capacity (units)">
            <input className="input" inputMode="numeric" value={newMember.capacity_per_day} onChange={(e) => setNewMember({ ...newMember, capacity_per_day: Number(e.target.value) })} />
          </Field>
        </div>
        <p className="tiny muted mt-12">
          She starts with stitching at proficiency 3 — adjust her skills from the member list afterwards.
        </p>
      </Modal>
    </AppShell>
  );
}
