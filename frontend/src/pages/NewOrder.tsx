import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { Field, Icon, Pill, useToast } from '../components/ui';
import { post } from '../lib/api';
import { createRecognition, recognitionSupported } from '../lib/speech';
import { useLang } from '../lib/i18n';
import { inr } from '../lib/format';

type Extracted = {
  fields: Record<string, any>;
  evidence: Record<string, string>;
  missing_fields: string[];
  confidence: number;
  source_text: string;
};

const CATEGORIES = [
  { id: 'garments', label: 'Garments & uniforms', hint: 'cutting · stitching · finishing' },
  { id: 'food', label: 'Food products', hint: 'preparation · weighing · labelling' },
  { id: 'handicrafts', label: 'Handicrafts', hint: 'material prep · assembly · finishing' },
  { id: 'packaged', label: 'Packaged goods', hint: 'assembly · labelling · sealing' },
];

export default function NewOrder() {
  const navigate = useNavigate();
  const toast = useToast();
  const { lang } = useLang();
  const [step, setStep] = useState(1);
  const [channel, setChannel] = useState<'voice' | 'text' | 'document'>('voice');
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const recognition = useRef<any>(null);

  const [form, setForm] = useState({
    title: '',
    buyer_name: '',
    buyer_phone: '',
    product_category: 'garments',
    quantity: '',
    unit: 'units',
    deadline: '',
    offered_price: '',
    quality_requirements: '',
    material_requirements: '',
    packaging: '',
    delivery_location: '',
  });
  const [specs, setSpecs] = useState<Array<{ k: string; v: string }>>([]);

  useEffect(() => {
    return () => recognition.current?.stop?.();
  }, []);

  function toggleMic() {
    if (listening) {
      recognition.current?.stop?.();
      setListening(false);
      return;
    }
    const rec = createRecognition(
      lang === 'kn' ? 'kn-IN' : 'en-IN',
      (transcript, isFinal) => {
        setText((prev) => (isFinal ? `${prev} ${transcript}`.trim() : `${prev} ${transcript}`.trim()));
      },
      (msg) => toast.push(msg, 'danger'),
      () => setListening(false),
    );
    if (!rec) {
      toast.push('This browser cannot capture voice. Type or paste the order instead.', 'danger');
      setChannel('text');
      return;
    }
    recognition.current = rec;
    rec.start();
    setListening(true);
  }

  async function loadSample() {
    try {
      const res = await fetch('/api/orders/sample-transcript', {
        headers: { Authorization: `Bearer ${localStorage.getItem('unnati.token')}` },
      });
      const data = await res.json();
      setText(data.text);
    } catch {
      setText(
        'We need 1,000 school uniforms, size 26 to 34, navy blue cotton 120 GSM, delivered to the BEO office in Kolar within 12 days. Offered price 2 lakh. Packing 10 pieces per bundle.',
      );
    }
  }

  async function runExtraction() {
    if (!text.trim()) {
      setError('Record, type or paste the buyer requirement first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await post<Extracted>('/orders/extract', { text });
      setExtracted(res);
      const f = res.fields || {};
      setForm((prev) => ({
        ...prev,
        title: f.title || prev.title,
        buyer_name: f.buyer_name || prev.buyer_name,
        product_category: f.product_category || prev.product_category,
        quantity: f.quantity ? String(f.quantity) : prev.quantity,
        deadline: f.deadline || prev.deadline,
        offered_price: f.offered_price ? String(f.offered_price) : prev.offered_price,
        quality_requirements: f.quality_requirements || prev.quality_requirements,
        material_requirements: f.material_requirements || prev.material_requirements,
        packaging: f.specs?.packing || prev.packaging,
        delivery_location: f.specs?.delivery || prev.delivery_location,
      }));
      setSpecs(Object.entries(f.specs || {}).map(([k, v]) => ({ k, v: String(v) })));
      setStep(2);
    } catch (err: any) {
      setError(err?.message || 'Extraction failed');
    } finally {
      setBusy(false);
    }
  }

  async function createOrder() {
    setBusy(true);
    setError(null);
    try {
      const body = {
        ...form,
        quantity: Number(form.quantity),
        offered_price: Number(form.offered_price),
        specs: Object.fromEntries(specs.filter((s) => s.k).map((s) => [s.k, s.v])),
        channel,
        transcript: text,
        confidence: extracted?.confidence ?? 1,
        missing_fields: extracted?.missing_fields ?? [],
      };
      const order = await post<any>('/orders', body);
      toast.push(`Order ${order.code} captured. Next: run the cost sheet.`, 'ok');
      navigate(`/app/orders/${order.id}?tab=quote`);
    } catch (err: any) {
      setError(err?.message || 'Could not create the order');
    } finally {
      setBusy(false);
    }
  }

  const missing = extracted?.missing_fields || [];
  const ready = form.quantity && form.offered_price && form.deadline && form.product_category;

  return (
    <AppShell crumbs={[{ label: 'Orders', to: '/app/orders' }, { label: 'Capture' }]}>
      <div className="page" style={{ maxWidth: 960 }}>
        <div className="page-head">
          <div>
            <div className="eyebrow">Quote-first intake</div>
            <h1>Capture the buyer's order.</h1>
            <div className="sub">
              Speak, type or paste. UNNATI extracts the requirements, flags what is missing and asks you
              to confirm before anything is costed. Nothing is priced from an unconfirmed record.
            </div>
          </div>
        </div>

        <div className="row gap-0 mb-24 intake-steps" style={{ borderBottom: '1px solid var(--line)' }}>
          {[
            [1, 'Capture'],
            [2, 'Confirm details'],
            [3, 'Create order'],
          ].map(([n, label]) => (
            <div
              key={n as number}
              className="row gap-8"
              style={{
                padding: '11px 16px',
                borderBottom: step === n ? '2px solid var(--forest)' : '2px solid transparent',
                marginBottom: -1,
                color: step >= (n as number) ? 'var(--forest)' : 'var(--muted)',
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              <span
                style={{
                  width: 21, height: 21, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  fontSize: 11,
                  background: step > (n as number) ? 'var(--forest)' : step === n ? 'var(--forest)' : 'var(--paper-2)',
                  color: step >= (n as number) ? '#fff' : 'var(--muted)',
                }}
              >
                {step > (n as number) ? <Icon name="check" size={11} /> : n}
              </span>
              {label}
            </div>
          ))}
        </div>

        {error && (
          <div className="banner banner-danger mb-16">
            <Icon name="alert" /><div>{error}</div>
          </div>
        )}

        {step === 1 && (
          <div className="grid g-3-2" style={{ alignItems: 'start' }}>
            <div className="card card-pad-lg">
              <div className="row gap-6 mb-16">
                {[
                  { id: 'voice', label: 'Voice note', icon: 'mic' },
                  { id: 'text', label: 'Type it', icon: 'edit' },
                  { id: 'document', label: 'Paste document', icon: 'file' },
                ].map((c) => (
                  <button
                    key={c.id}
                    className={`chip ${channel === c.id ? 'active' : ''}`}
                    onClick={() => setChannel(c.id as any)}
                  >
                    <Icon name={c.icon} size={13} /> {c.label}
                  </button>
                ))}
              </div>

              {channel === 'voice' && (
                <div className="mb-16">
                  <div className="row gap-12 wrap">
                    <button
                      className={`btn ${listening ? 'btn-accent' : 'btn-primary'}`}
                      onClick={toggleMic}
                      disabled={!recognitionSupported() && !listening}
                    >
                      <Icon name={listening ? 'pause' : 'mic'} size={15} />
                      {listening ? 'Listening… stop' : 'Start recording'}
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={loadSample}>
                      Use a sample transcript
                    </button>
                  </div>
                  <p className="tiny muted mt-8">
                    {recognitionSupported()
                      ? 'Speech is recognised on the device in Kannada or English. You can correct the transcript below before extraction.'
                      : 'This browser cannot recognise speech. Type or paste the order — the rest of the flow is identical.'}
                  </p>
                </div>
              )}

              <Field
                label={channel === 'document' ? 'Pasted requirement / order letter' : 'Transcript or requirement text'}
                hint="Include quantity, product, size/specification, deadline and the buyer's price."
              >
                <textarea
                  className="textarea"
                  style={{ minHeight: 168 }}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="e.g. 400 millet snack packets of 100g, printed pouch, delivered within 7 days, offered price ₹14,000…"
                />
              </Field>

              <div className="row between mt-16">
                <span className="tiny muted">{text.trim().split(/\s+/).filter(Boolean).length} words captured</span>
                <button className="btn btn-primary" onClick={runExtraction} disabled={busy}>
                  {busy ? 'Extracting…' : 'Extract details'}
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>

            <div className="stack gap-16">
              <div className="card card-pad">
                <div className="divider-label">What happens next</div>
                <ol className="reasons mt-12" style={{ lineHeight: 1.6 }}>
                  <li>Requirements are extracted with the words that support each field.</li>
                  <li>Missing fields are listed — you confirm or correct them.</li>
                  <li>A deterministic cost sheet is prepared, not an AI guess.</li>
                  <li>You compare the offer against the group-approved margin.</li>
                </ol>
              </div>
              <div className="panel">
                <div className="row gap-8"><Icon name="shield" size={14} className="muted" /><strong style={{ fontSize: 13 }}>Nothing is committed here</strong></div>
                <p className="small muted mt-8" style={{ margin: 0 }}>
                  Creating the order does not accept it. Acceptance is a separate, recorded decision made
                  after the viability check.
                </p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid g-3-2" style={{ alignItems: 'start' }}>
            <div className="card card-pad-lg">
              <div className="between mb-16">
                <h3 style={{ fontSize: 17 }}>Confirm what the buyer asked for</h3>
                <Pill tone={extracted && extracted.confidence >= 0.75 ? 'ok' : 'warn'}>
                  {Math.round((extracted?.confidence || 0) * 100)}% of key fields found
                </Pill>
              </div>

              {missing.length > 0 && (
                <div className="banner banner-warn mb-16">
                  <Icon name="alert" />
                  <div>
                    <div className="banner-title">Please fill in what the extractor could not find</div>
                    {missing.map((m) => (
                      <span className="tag" key={m} style={{ marginRight: 6 }}>{m.replace(/_/g, ' ')}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid g2 gap-16">
                <Field label="Order title">
                  <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="School uniforms — 1,000 units" />
                </Field>
                <Field label="Buyer">
                  <input className="input" value={form.buyer_name} onChange={(e) => setForm({ ...form, buyer_name: e.target.value })} placeholder="Buyer name" />
                </Field>
                <Field label="Product category">
                  <select className="select" value={form.product_category} onChange={(e) => setForm({ ...form, product_category: e.target.value })}>
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label} — {c.hint}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Quantity">
                  <div className="row gap-8">
                    <input className="input" inputMode="numeric" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                    <input className="input" style={{ width: 110 }} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
                  </div>
                </Field>
                <Field label="Deadline">
                  <input className="input" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
                </Field>
                <Field label="Buyer's offered price (₹)" hint={form.offered_price ? `${inr(form.offered_price)} in total` : undefined}>
                  <input className="input" inputMode="numeric" value={form.offered_price} onChange={(e) => setForm({ ...form, offered_price: e.target.value })} />
                </Field>
              </div>

              <hr className="hairline mt-16 mb-16" />
              <div className="fieldlabel mb-8">Specifications</div>
              {specs.map((s, i) => (
                <div className="row gap-8 mb-8" key={i}>
                  <input className="input input-sm" style={{ width: 150 }} value={s.k} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} placeholder="size" />
                  <input className="input input-sm grow" value={s.v} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} placeholder="26 to 34" />
                  <button className="btn btn-ghost btn-icon" onClick={() => setSpecs(specs.filter((_, j) => j !== i))} aria-label="Remove">
                    <Icon name="x" size={13} />
                  </button>
                </div>
              ))}
              <button className="btn btn-outline btn-sm" onClick={() => setSpecs([...specs, { k: '', v: '' }])}>
                <Icon name="plus" size={12} /> Add specification
              </button>

              <div className="grid g2 gap-16 mt-16">
                <Field label="Quality requirements">
                  <textarea className="textarea" style={{ minHeight: 74 }} value={form.quality_requirements} onChange={(e) => setForm({ ...form, quality_requirements: e.target.value })} />
                </Field>
                <Field label="Material requirements">
                  <textarea className="textarea" style={{ minHeight: 74 }} value={form.material_requirements} onChange={(e) => setForm({ ...form, material_requirements: e.target.value })} />
                </Field>
                <Field label="Packaging">
                  <input className="input" value={form.packaging} onChange={(e) => setForm({ ...form, packaging: e.target.value })} />
                </Field>
                <Field label="Delivery location">
                  <input className="input" value={form.delivery_location} onChange={(e) => setForm({ ...form, delivery_location: e.target.value })} />
                </Field>
              </div>

              <div className="row between mt-24">
                <button className="btn btn-ghost" onClick={() => setStep(1)}>
                  <Icon name="arrowLeft" size={14} /> Back to capture
                </button>
                <button className="btn btn-primary" onClick={() => setStep(3)} disabled={!ready}>
                  Review order <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>

            <div className="card card-pad">
              <div className="divider-label">Extraction evidence</div>
              <p className="tiny muted mt-8">
                Each field below is tied to the phrase it came from. This is what makes a voice note
                auditable rather than a black box.
              </p>
              <div className="mt-12">
                {Object.entries(extracted?.evidence || {}).map(([k, v]) => (
                  <div key={k} style={{ padding: '8px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                    <div className="tiny label-ink" style={{ fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', fontSize: 9.5, color: 'var(--muted)' }}>{k.replace(/_/g, ' ')}</div>
                    <div className="small">"{v}"</div>
                  </div>
                ))}
                {!Object.keys(extracted?.evidence || {}).length && <p className="small muted">No evidence captured.</p>}
              </div>
              <hr className="hairline mt-16" />
              <div className="small muted mt-12" style={{ lineHeight: 1.6 }}>
                <strong>Transcript</strong>
                <div className="mt-4" style={{ maxHeight: 130, overflow: 'auto' }}>{extracted?.source_text || text}</div>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid g-3-2" style={{ alignItems: 'start' }}>
            <div className="card card-pad-lg">
              <div className="eyebrow">Ready to create</div>
              <h2 style={{ fontSize: 24 }}>{form.title || 'Untitled order'}</h2>
              <div className="order-meta mt-12">
                <div className="m"><span className="k">Buyer</span><span className="v">{form.buyer_name || '—'}</span></div>
                <div className="m"><span className="k">Quantity</span><span className="v">{form.quantity} {form.unit}</span></div>
                <div className="m"><span className="k">Deadline</span><span className="v">{form.deadline || '—'}</span></div>
                <div className="m"><span className="k">Offer</span><span className="v">{form.offered_price ? inr(form.offered_price) : '—'}</span></div>
                <div className="m"><span className="k">Per unit</span><span className="v">{form.quantity && form.offered_price ? inr(Number(form.offered_price) / Number(form.quantity), { decimals: 1 }) : '—'}</span></div>
              </div>

              <hr className="hairline mt-16 mb-16" />
              <div className="divider-label">Specifications</div>
              <div className="grid g2 mt-12" style={{ gap: 8 }}>
                {specs.filter((s) => s.k).map((s) => (
                  <div className="row between small" key={s.k}>
                    <span className="muted">{s.k}</span>
                    <span className="strong">{s.v}</span>
                  </div>
                ))}
                {!specs.filter((s) => s.k).length && <span className="small muted">No specifications recorded.</span>}
              </div>

              {(form.quality_requirements || form.material_requirements) && (
                <>
                  <hr className="hairline mt-16 mb-16" />
                  <div className="grid g2" style={{ gap: 16 }}>
                    {form.quality_requirements && (
                      <div><div className="fieldlabel">Quality</div><p className="small mt-4">{form.quality_requirements}</p></div>
                    )}
                    {form.material_requirements && (
                      <div><div className="fieldlabel">Material</div><p className="small mt-4">{form.material_requirements}</p></div>
                    )}
                  </div>
                </>
              )}

              <div className="banner banner-info mt-24">
                <Icon name="sparkle" />
                <div>
                  <div className="banner-title">Next: the cost sheet</div>
                  Creating the order also prepares the task structure from the
                  {' '}{CATEGORIES.find((c) => c.id === form.product_category)?.label.toLowerCase()} template. You will
                  then see materials, labour, packaging, transport, overhead and contingency before deciding.
                </div>
              </div>

              <div className="row between mt-24">
                <button className="btn btn-ghost" onClick={() => setStep(2)}>
                  <Icon name="arrowLeft" size={14} /> Back
                </button>
                <button className="btn btn-primary btn-lg" onClick={createOrder} disabled={busy || !ready}>
                  {busy ? 'Creating…' : 'Create order'}
                  <Icon name="chevronRight" size={15} />
                </button>
              </div>
            </div>

            <div className="stack gap-16">
              <div className="panel">
                <div className="row gap-8"><Icon name="clock" size={14} className="muted" /><strong style={{ fontSize: 13 }}>Deadline sanity check</strong></div>
                <p className="small muted mt-8" style={{ margin: 0 }}>
                  Orders shorter than the production window will be flagged by the allocation engine, not
                  silently accepted.
                </p>
              </div>
              <div className="panel">
                <div className="row gap-8"><Icon name="lock" size={14} className="muted" /><strong style={{ fontSize: 13 }}>Audit</strong></div>
                <p className="small muted mt-8" style={{ margin: 0 }}>
                  The capture channel, transcript and every confirmation are written to the audit trail with
                  your name and the timestamp.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
