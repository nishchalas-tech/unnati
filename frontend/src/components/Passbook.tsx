import { useEffect, useState } from 'react';
import { get, post } from '../lib/api';
import { speak, stopSpeaking, speechSupported, hasVoiceFor } from '../lib/speech';
import { useLang } from '../lib/i18n';
import { inr } from '../lib/format';
import { Field, Icon, Modal, Pill, useToast } from './ui';

type Props = {
  earningId: number | null;
  onClose: () => void;
  memberName?: string;
  compact?: boolean;
};

export default function Passbook({ earningId, onClose, memberName }: Props) {
  const { lang } = useLang();
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'kn' | 'en'>(lang === 'kn' ? 'kn' : 'en');
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState({ topic: 'quantity', message: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!earningId) return;
    setData(null);
    get(`/earnings/${earningId}/passbook?lang=${voiceLang}`)
      .then(setData)
      .catch((e) => toast.push(e.message, 'danger'));
    return () => stopSpeaking();
  }, [earningId, voiceLang]);

  useEffect(() => stopSpeaking, []);

  if (!earningId) return null;

  const st = data?.statement;
  const kannadaVoice = speechSupported() && hasVoiceFor('kn-IN');

  function play() {
    if (!data) return;
    if (!speechSupported()) {
      toast.push('This browser cannot play speech. The written explanation is below.', 'danger');
      return;
    }
    if (voiceLang === 'kn' && !kannadaVoice) {
      toast.push('No Kannada voice is installed on this device — showing the Kannada text and playing the English statement.', 'info');
    }
    speak(
      data.text,
      voiceLang === 'kn' && kannadaVoice ? 'kn-IN' : 'en-IN',
      { onStart: () => setPlaying(true), onEnd: () => setPlaying(false), onError: (m) => { setPlaying(false); toast.push(m, 'danger'); } },
    );
  }

  async function sendQuestion() {
    if (!question.message.trim()) return;
    setBusy(true);
    try {
      await post(`/earnings/${earningId}/query`, question);
      toast.push('Question sent to the leader. You will see the reply here.', 'ok');
      setAskOpen(false);
      setQuestion({ topic: 'quantity', message: '' });
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        open={Boolean(earningId)}
        onClose={() => {
          stopSpeaking();
          onClose();
        }}
        title="Earnings passbook"
        subtitle={`${memberName || st?.member_name || ''} · spoken explanation of one calculation`}
        wide
      >
        {!data ? (
          <div className="skeleton" style={{ height: 220 }} />
        ) : (
          <>
            <div className="passbook">
              <div className="between">
                <div className="pb-label">{data.title}</div>
                <div className="row gap-4">
                  <button className={`btn btn-sm ${voiceLang === 'kn' ? 'btn-accent' : 'btn-outline'}`} onClick={() => setVoiceLang('kn')}>ಕನ್ನಡ</button>
                  <button className={`btn btn-sm ${voiceLang === 'en' ? 'btn-accent' : 'btn-outline'}`} onClick={() => setVoiceLang('en')}>English</button>
                </div>
              </div>
              <div className="pb-amount">{inr(st.proposed_earnings)}</div>
              <div className="pb-sub">
                {st.accepted_qty} accepted units · {inr(st.rate, { decimals: 2 })} per unit blended ·{' '}
                <span style={{ color: '#e8c27c' }}>{st.status}</span>
              </div>
              <div className="pb-actions">
                <button className="pb-btn primary" onClick={play}>
                  <Icon name={playing ? 'pause' : 'play'} size={14} />
                  {playing ? 'Playing…' : 'Listen'}
                </button>
                <button className="pb-btn" onClick={() => { stopSpeaking(); setPlaying(false); }}>
                  <Icon name="x" size={13} /> Stop
                </button>
                <button className="pb-btn" onClick={() => setAskOpen(true)}>
                  <Icon name="message" size={13} /> Ask about this
                </button>
              </div>
              <div className="pb-script">{data.text}</div>
            </div>

            <div className="grid g2 mt-24" style={{ gap: 16 }}>
              <div className="card card-pad">
                <div className="divider-label">The calculation</div>
                <div className="mt-12">
                  {[
                    ['Accepted quantity', `${st.accepted_qty} units`],
                    ['Approved rate (blended)', `${inr(st.rate, { decimals: 2 })} / unit`],
                    ['Base earnings', inr(st.base_earnings)],
                    ['Approved bonus', inr(st.bonus)],
                    ['Approved adjustment', inr(st.adjustment)],
                  ].map(([k, v]) => (
                    <div key={k} className="row between small" style={{ padding: '6px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                      <span className="muted">{k}</span>
                      <span className="strong num">{v}</span>
                    </div>
                  ))}
                  {st.adjustment_reason && (
                    <p className="tiny muted mt-8">Adjustment reason: {st.adjustment_reason}</p>
                  )}
                  <div className="row between mt-12">
                    <strong>Proposed earnings</strong>
                    <strong className="num" style={{ fontSize: 18 }}>{inr(st.proposed_earnings)}</strong>
                  </div>
                </div>
              </div>
              <div className="card card-pad">
                <div className="divider-label">Line by line</div>
                <div className="mt-12">
                  {(data.lines || []).map((l: any, i: number) => (
                    <div key={i} style={{ padding: '7px 0', borderBottom: '1px dashed var(--line-soft)' }}>
                      <div className="between">
                        <span className="small strong">{l.label}</span>
                        <span className="small num">{inr(l.amount)}</span>
                      </div>
                      <div className="tiny muted">
                        {l.quantity} units × {inr(l.rate, { decimals: 2 })}
                        {l.verified ? ' · accepted by inspection' : ' · reported, awaiting inspection'}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="banner banner-info mt-16" style={{ fontSize: 12 }}>
                  <Icon name="info" />
                  <div>
                    {kannadaVoice || voiceLang === 'en'
                      ? 'Speech is generated on this device; nothing is uploaded.'
                      : 'A Kannada voice is not installed on this device. The Kannada text is shown and English audio is used.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="row between mt-16">
              <span className="tiny muted">
                Payment happens only after the group approves the payout. Sandbox transactions are labelled.
              </span>
              <Pill tone={st.status === 'paid' ? 'ok' : st.status === 'approved' ? 'gold' : 'neutral'}>{st.status}</Pill>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={askOpen}
        onClose={() => setAskOpen(false)}
        title="Ask the leader about this amount"
        subtitle="The question and the reply stay attached to this earnings record."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setAskOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={sendQuestion} disabled={busy || !question.message.trim()}>
              {busy ? 'Sending…' : 'Send question'}
            </button>
          </>
        }
      >
        <Field label="What is it about?">
          <select className="select" value={question.topic} onChange={(e) => setQuestion({ ...question, topic: e.target.value })}>
            <option value="quantity">The quantity counted for me</option>
            <option value="rate">The rate applied</option>
            <option value="bonus">A bonus</option>
            <option value="adjustment">A deduction or adjustment</option>
            <option value="other">Something else</option>
          </select>
        </Field>
        <div className="mt-16">
          <Field label="Your question">
            <textarea
              className="textarea"
              placeholder="Why are 6 pieces not counted in my accepted quantity?"
              value={question.message}
              onChange={(e) => setQuestion({ ...question, message: e.target.value })}
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
