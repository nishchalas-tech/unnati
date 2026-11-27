import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Field, Icon, Modal, Pill, Spinner, useToast } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { patch, post } from '../lib/api';
import { inr, dateShort, titleCase } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/i18n';

export default function Settings() {
  const toast = useToast();
  const { member } = useAuth() as any;
  const { lang, setLang } = useLang();
  const group = useFetch<any>('/group');
  const rates = useFetch<any>('/rate-cards');
  const [form, setForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [rateEdit, setRateEdit] = useState<any>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState({ current_pin: '', new_pin: '' });
  const [textSize, setTextSize] = useState(localStorage.getItem('unnati.textsize') || 'normal');

  useEffect(() => {
    if (group.data && !form) setForm({ ...group.data });
  }, [group.data, form]);

  useEffect(() => {
    localStorage.setItem('unnati.textsize', textSize);
    document.documentElement.setAttribute('data-textsize', textSize);
  }, [textSize]);

  async function saveGroup() {
    setBusy(true);
    try {
      await patch('/group', {
        name: form.name, village: form.village, district: form.district, state: form.state,
        language: form.language, default_margin_pct: Number(form.default_margin_pct),
        payout_approvals_required: Number(form.payout_approvals_required),
        buyer_share_consent: Boolean(form.buyer_share_consent),
      });
      toast.push('Group settings saved. They apply to new orders and future plans.', 'ok');
      group.reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function saveRate() {
    if (!rateEdit?.rate_per_unit) return;
    setBusy(true);
    try {
      const res = await post('/rate-cards', {
        skill_code: rateEdit.skill_code,
        label: rateEdit.label,
        rate_per_unit: Number(rateEdit.rate_per_unit),
      });
      toast.push(`Rate approved as version ${res.version}. Members are notified and past earnings are unchanged.`, 'ok');
      setRateEdit(null);
      rates.reload();
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function savePin() {
    setBusy(true);
    try {
      await post('/auth/pin', pin);
      toast.push('PIN changed. Use the new PIN at your next sign-in.', 'ok');
      setPinOpen(false);
      setPin({ current_pin: '', new_pin: '' });
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  if (group.loading || !form) return <AppShell crumbs={[{ label: 'Settings' }]}><Spinner /></AppShell>;

  return (
    <AppShell crumbs={[{ label: 'Settings' }]}>
      <div className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Group configuration</div>
            <h1>How this group works.</h1>
            <div className="sub">
              These are the rules the system obeys. Changing a rate never rewrites history — it creates a
              new approved version.
            </div>
          </div>
        </div>

        <div className="grid g-2-1" style={{ alignItems: 'start' }}>
          <div className="stack-16">
            <div className="card">
              <div className="card-head"><h3>Group profile</h3><Pill tone="neutral">{form.code}</Pill></div>
              <div className="card-body">
              <div className="grid g2 gap-12">
                <Field label="Group name">
                  <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </Field>
                <Field label="Village / ward">
                  <input className="input" value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} />
                </Field>
                <Field label="District">
                  <input className="input" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
                </Field>
                <Field label="State">
                  <input className="input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
                </Field>
                <Field label="Default margin" hint="Applied when a quote is prepared. The leader can override it per order.">
                  <div className="input-group">
                    <input className="input" inputMode="decimal" value={form.default_margin_pct} onChange={(e) => setForm({ ...form, default_margin_pct: e.target.value })} />
                    <span className="suffix">%</span>
                  </div>
                </Field>
                <Field label="Approvals required for payout" hint="Two is the default. One is allowed only for very small groups.">
                  <select className="select" value={form.payout_approvals_required} onChange={(e) => setForm({ ...form, payout_approvals_required: e.target.value })}>
                    <option value={1}>1 approver</option>
                    <option value={2}>2 approvers</option>
                  </select>
                </Field>
              </div>
              <div className="row between mt-16 panel">
                <div>
                  <div className="strong small">Buyer sharing consent default</div>
                  <div className="tiny muted">Allow reliability reports to be shared with buyers after each delivery.</div>
                </div>
                <button
                  className={`switch ${form.buyer_share_consent ? 'on' : ''}`}
                  onClick={() => setForm({ ...form, buyer_share_consent: !form.buyer_share_consent })}
                  aria-pressed={form.buyer_share_consent}
                >
                  <span />
                </button>
              </div>
              <div className="row gap-8 mt-16">
                <button className="btn btn-primary" onClick={saveGroup} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
                <span className="tiny muted">{form.members} active members</span>
              </div>
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <h3>Approved rate cards</h3>
                <span className="tiny muted">Rates are versioned; the version used is stored on every earning</span>
              </div>
              {rates.loading ? <Spinner /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>Skill</th><th>Label</th><th className="num">Rate / unit</th><th className="num">Version</th><th>Approved</th><th /></tr></thead>
                    <tbody>
                      {(rates.data?.rates || []).map((r: any) => (
                        <tr key={r.id}>
                          <td className="mono small">{r.skill_code}</td>
                          <td className="small">{r.label}</td>
                          <td className="num strong">{inr(r.rate_per_unit)}</td>
                          <td className="num"><Pill tone="neutral">v{r.version}</Pill></td>
                          <td className="small muted">{dateShort(r.approved_on)}</td>
                          <td className="right">
                            <button className="btn btn-sm btn-outline" onClick={() => setRateEdit({ ...r })}>Revise</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="card-note mt-12">
                <Icon name="info" size={13} />
                <span>A rate change never recalculates past earnings. It notifies leaders and applies to new quotes.</span>
              </div>
            </div>
          </div>

          <div className="stack-16">
            <div className="card">
              <div className="card-head"><h3>Your account</h3></div>
              <div className="card-body">
              <div className="row gap-10">
                <div className="avatar avatar-lg" style={{ background: member?.accent || 'var(--forest)' }}>{(member?.name || '?').slice(0, 1)}</div>
                <div>
                  <div className="strong">{member?.name}</div>
                  <div className="tiny muted">{member?.phone} · {titleCase(member?.role || '')}</div>
                </div>
              </div>
              <div className="stack-8 mt-16">
                <button className="btn btn-outline btn-block" onClick={() => setPinOpen(true)}>
                  <Icon name="lock" size={13} /> Change PIN
                </button>
                {(member?.role === 'leader' || member?.role === 'facilitator') && (
                  <Link className="btn btn-ghost btn-block" to="/me">
                    <Icon name="phone" size={13} /> Open my mobile workspace
                  </Link>
                )}
              </div>
              </div>
            </div>

            <div className="card">
              <div className="card-head"><h3>Language & display</h3></div>
              <div className="card-body">
              <Field label="Interface language">
                <div className="segmented">
                  <button className={lang === 'kn' ? 'on' : ''} onClick={() => setLang('kn')}>ಕನ್ನಡ</button>
                  <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
                </div>
              </Field>
              <Field label="Text size" hint="Members use large type on small phones. Pick what is comfortable.">
                <div className="segmented">
                  <button className={textSize === 'normal' ? 'on' : ''} onClick={() => setTextSize('normal')}>Normal</button>
                  <button className={textSize === 'large' ? 'on' : ''} onClick={() => setTextSize('large')}>Large</button>
                  <button className={textSize === 'xl' ? 'on' : ''} onClick={() => setTextSize('xl')}>Extra large</button>
                </div>
              </Field>
              </div>
            </div>

            <div className="card">
              <div className="card-head"><h3>What this build really does</h3></div>
              <div className="card-body">
              <p className="small muted" style={{ margin: 0 }}>
                Every capability is labelled <strong>Working</strong>, <strong>Simulated</strong> or <strong>Planned</strong>.
                Nothing claims to be live that is not.
              </p>
              <Link className="btn btn-outline btn-block mt-12" to="/app/capabilities">
                <Icon name="grid" size={13} /> Read the capability matrix
              </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(rateEdit)}
        onClose={() => setRateEdit(null)}
        title="Revise rate card"
        subtitle={rateEdit ? `${titleCase(rateEdit.skill_code)} · currently ${inr(rateEdit.rate_per_unit)} v${rateEdit.version}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setRateEdit(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveRate} disabled={busy}>{busy ? 'Approving…' : 'Approve new version'}</button>
          </>
        }
      >
        {rateEdit && (
          <>
            <Field label="Label">
              <input className="input" value={rateEdit.label} onChange={(e) => setRateEdit({ ...rateEdit, label: e.target.value })} />
            </Field>
            <Field label="Rate per accepted unit (₹)" hint="Members will be notified of the new version.">
              <input className="input" inputMode="decimal" value={rateEdit.rate_per_unit} onChange={(e) => setRateEdit({ ...rateEdit, rate_per_unit: e.target.value })} />
            </Field>
            <div className="card-note mt-12">
              <Icon name="info" size={13} />
              <span>Earnings already proposed keep the rate they were calculated with.</span>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={pinOpen}
        onClose={() => setPinOpen(false)}
        title="Change your PIN"
        subtitle="A short PIN is easier to remember; it is stored as a salted hash, never in plain text."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setPinOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={savePin} disabled={busy || pin.new_pin.length < 4}>Save PIN</button>
          </>
        }
      >
        <Field label="Current PIN">
          <input className="input" type="password" inputMode="numeric" value={pin.current_pin} onChange={(e) => setPin({ ...pin, current_pin: e.target.value })} />
        </Field>
        <Field label="New PIN" hint="At least 4 digits.">
          <input className="input" type="password" inputMode="numeric" value={pin.new_pin} onChange={(e) => setPin({ ...pin, new_pin: e.target.value })} />
        </Field>
      </Modal>
    </AppShell>
  );
}
