import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon, Modal, Pill, Spinner, useToast } from '../components/ui';
import { useFetch, useOnline } from '../lib/hooks';
import { post } from '../lib/api';
import { inr, num, dateShort, deadlineLabel, titleCase } from '../lib/format';
import { useLang } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { speak, stopSpeaking, speechSupported, hasVoiceFor } from '../lib/speech';
import { queueOrSend, listQueue, subscribe, syncQueue, pendingCount } from '../lib/offline';

type Tab = 'work' | 'earnings' | 'alerts';

export default function MemberApp() {
  const toast = useToast();
  const navigate = useNavigate();
  const { lang, setLang, t } = useLang();
  const { member, logout } = useAuth() as any;
  const online = useOnline();
  const { data, loading, reload } = useFetch<any>('/me/dashboard');
  const [tab, setTab] = useState<Tab>('work');
  const [queue, setQueue] = useState(listQueue());
  const [busy, setBusy] = useState(false);
  const [update, setUpdate] = useState<{ task: any; qty: number } | null>(null);
  const [exception, setException] = useState<{ task: any; type: string } | null>(null);
  const [note, setNote] = useState('');
  const [challenge, setChallenge] = useState<any>(null);
  const [challengeReason, setChallengeReason] = useState('');
  const [query, setQuery] = useState<{ earning: any; topic: string; message: string } | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);

  useEffect(() => subscribe(() => setQueue(listQueue())), []);
  useEffect(() => {
    if (online && pendingCount() > 0) syncQueue().then(() => { setQueue(listQueue()); reload(true); });
  }, [online]);

  const tasks = data?.tasks || [];
  const earnings = data?.earnings || [];
  const summary = data?.summary || { open_tasks: 0, units_pending: 0, earnings_proposed: 0, earnings_paid: 0, unread: 0 };
  const notifications = data?.notifications || [];
  const pending = queue.filter((q) => q.state === 'pending');
  const problems = queue.filter((q) => q.state === 'conflict' || q.state === 'error');

  const latest = useMemo(() => earnings.find((e: any) => e.status !== 'paid') || earnings[0], [earnings]);

  async function saveProgress() {
    if (!update) return;
    setBusy(true);
    const task = update.task;
    const target = Math.min(task.quantity, task.completed + update.qty);
    const res = await queueOrSend({
      allocation_id: task.allocation_id,
      order_id: task.order_id,
      order_code: task.order_code,
      task_name: task.task_name,
      completed_qty: target,
      status: target >= task.quantity ? 'completed' : 'in_progress',
      expected_completion: task.expected_completion,
    });
    setBusy(false);
    setUpdate(null);
    setQueue(listQueue());
    if (res.synced) {
      toast.push('Progress saved and synced.', 'ok');
      reload(true);
    } else if (res.conflicts) {
      toast.push('Another device reported a higher count. The leader will confirm.', 'warn');
    } else {
      toast.push(t('app.offline_saved'), 'warn');
    }
  }

  async function reportProblem() {
    if (!exception) return;
    setBusy(true);
    const task = exception.task;
    await queueOrSend({
      allocation_id: task.allocation_id,
      order_id: task.order_id,
      order_code: task.order_code,
      task_name: task.task_name,
      completed_qty: task.completed,
      status: task.status || 'in_progress',
      expected_completion: task.expected_completion,
      exception_type: exception.type,
      exception_note: note || null,
    });
    setBusy(false);
    setException(null);
    setNote('');
    setQueue(listQueue());
    toast.push(online ? 'Reported. The leader has recovery options ready.' : t('app.offline_saved'), online ? 'ok' : 'warn');
    if (online) reload(true);
  }

  async function submitChallenge() {
    if (!challenge) return;
    setBusy(true);
    try {
      await post(`/orders/${challenge.order_id}/allocation/challenge`, {
        allocation_id: challenge.allocation_id,
        reason: challengeReason,
      });
      toast.push('Your question went to the leader. Nothing changes until she answers.', 'ok');
      setChallenge(null);
      setChallengeReason('');
      reload(true);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function submitQuery() {
    if (!query) return;
    setBusy(true);
    try {
      await post(`/earnings/${query.earning.id}/query`, { topic: query.topic, message: query.message });
      toast.push('Question sent. The reply will appear in Alerts.', 'ok');
      setQuery(null);
      reload(true);
    } catch (e: any) {
      toast.push(e.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function listen(earning: any) {
    if (!speechSupported()) {
      toast.push('This browser cannot play audio. Open the passbook for the written record.', 'danger');
      return;
    }
    setPlaying(earning.id);
    try {
      const res: any = await fetch(`/api/earnings/${earning.id}/passbook?lang=${lang}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('unnati.token')}` },
      }).then((r) => r.json());
      if (!hasVoiceFor(res.lang) && lang === 'kn') {
        toast.push('No Kannada voice is installed on this device. The text is still in Kannada.', 'warn');
      }
      speak(res.text, res.lang, { onEnd: () => setPlaying(null), onError: () => setPlaying(null) });
    } catch {
      setPlaying(null);
      toast.push('Could not load the passbook script.', 'danger');
    }
  }

  async function markAllRead() {
    await post('/notifications/read', {});
    reload(true);
  }

  const unread = summary.unread || 0;

  return (
    <div className="member-app">
      <header className="ma-head">
        <div className="row between">
          <div className="row gap-10">
            <span className="avatar" style={{ background: member?.accent || 'var(--forest)' }}>
              {(member?.name || '?').slice(0, 1)}
            </span>
            <div>
              <div className="ma-hello">{t('app.hello')}, {member?.name?.split(' ')[0]}</div>
              <div className="ma-sub">{member?.group?.name || 'SHG'} · {titleCase(member?.role || 'member')}</div>
            </div>
          </div>
          <div className="row gap-6">
            <button className={`chip chip-sm ${online ? '' : 'chip-warn'}`} onClick={() => navigate('/app')} title="Leader workspace">
              <span className={`dot ${online ? 'dot-ok' : 'dot-warn'}`} />
              {online ? 'Online' : 'Offline'}
            </button>
            <button className="chip chip-sm" onClick={() => setLang(lang === 'kn' ? 'en' : 'kn')}>
              {lang === 'kn' ? 'EN' : 'ಕನ್ನಡ'}
            </button>
          </div>
        </div>

        <div className="ma-summary">
          <div><span>{summary.open_tasks}</span><small>{t('app.work_of')}</small></div>
          <div><span>{num(summary.units_pending)}</span><small>{t('app.pending_units')}</small></div>
          <div><span>{inr(summary.earnings_proposed, { compact: true })}</span><small>{t('app.not_paid_yet')}</small></div>
        </div>
      </header>

      {pending.length > 0 && (
        <div className="ma-sync">
          <Icon name="cloud" size={14} />
          <div className="grow">
            <div className="small strong">{pending.length} {t('app.pending_sync')}</div>
            <div className="tiny muted">{online ? 'Syncing automatically…' : 'No network. Saved on this phone.'}</div>
          </div>
          <button className="btn btn-sm btn-outline" onClick={async () => { await syncQueue(); setQueue(listQueue()); reload(true); }}>
            {t('app.sync_now')}
          </button>
        </div>
      )}

      {problems.length > 0 && (
        <div className="ma-sync ma-sync-danger">
          <Icon name="alert" size={14} />
          <div className="grow">
            <div className="small strong">{problems.length} update{problems.length > 1 ? 's' : ''} need the leader</div>
            <div className="tiny">{problems[0].message || 'Another device recorded a different count.'}</div>
          </div>
        </div>
      )}

      <main className="ma-body">
        {loading && !data ? <Spinner /> : (
          <>
            {tab === 'work' && (
              <>
                <div className="ma-section-title">
                  <span>{t('app.work')} · {tasks.length}</span>
                  <button className="ma-link" onClick={() => reload(true)}><Icon name="refresh" size={12} /> Refresh</button>
                </div>

                {tasks.length === 0 && (
                  <div className="ma-empty">
                    <Icon name="box" size={22} />
                    <div>{t('app.no_tasks')}</div>
                    <small>Your leader will assign work when a new order is approved.</small>
                  </div>
                )}

                {tasks.map((task: any) => {
                  const done = task.completed || 0;
                  const p = task.quantity ? Math.round((done / task.quantity) * 100) : 0;
                  const queued = queue.find((q) => q.allocation_id === task.allocation_id && q.state !== 'synced');
                  return (
                    <div className="ma-card" key={task.allocation_id}>
                      <div className="row between">
                        <div>
                          <div className="ma-task">{lang === 'kn' && task.task_name_kn ? task.task_name_kn : task.task_name}</div>
                          <div className="ma-task-sub">{task.order_title} · {task.order_code}</div>
                        </div>
                        <Pill tone={task.status === 'proposed' ? 'warn' : 'ok'}>{task.status === 'proposed' ? 'Awaiting approval' : task.status}</Pill>
                      </div>

                      <div className="ma-progress">
                        <div className="bar"><span style={{ width: `${p}%` }} /></div>
                        <div className="row between tiny mt-4">
                          <span><strong>{num(queued ? queued.completed_qty : done)}</strong> / {num(task.quantity)} {t('app.completed')}</span>
                          <span className="muted">{p}%</span>
                        </div>
                      </div>

                      <div className="ma-meta">
                        <span><Icon name="calendar" size={12} /> {t('app.due')} {dateShort(task.expected_completion)}</span>
                        <span><Icon name="rupee" size={12} /> {inr(task.rate_per_unit)} {t('app.per_unit')}</span>
                      </div>

                      {task.quality_feedback?.length > 0 && (
                        <div className="ma-quality">
                          {task.quality_feedback.slice(-1).map((f: any, i: number) => (
                            <div key={i}>
                              <Pill tone={f.rejected ? 'warn' : 'ok'}>{f.batch}</Pill>
                              <span> {t('app.accepted')} {f.accepted} · {t('app.rejected')} {f.rejected}</span>
                              {f.defect && <div className="tiny muted">Defect: {titleCase(f.defect)}{f.note ? ` — ${f.note}` : ''}</div>}
                            </div>
                          ))}
                        </div>
                      )}

                      {task.open_rework?.length > 0 && (
                        <div className="ma-alert">
                          <Icon name="alert" size={13} />
                          <span>{t('app.rework')}: {task.open_rework[0].quantity} units — {task.open_rework[0].reason}</span>
                        </div>
                      )}

                      {task.status === 'approved' ? (
                        <>
                          <div className="ma-actions">
                            {[25, 50, 100].map((n) => (
                              <button key={n} className="btn btn-outline" onClick={() => setUpdate({ task, qty: n })}>+{n}</button>
                            ))}
                            <button
                              className="btn btn-primary grow"
                              onClick={() => setUpdate({ task, qty: Math.max(0, task.quantity - done) })}
                            >
                              {t('app.update_progress')}
                            </button>
                          </div>
                          <div className="ma-secondary">
                            <button onClick={() => setChallenge(task)}><Icon name="message" size={12} /> {t('app.challenge')}</button>
                            <button onClick={() => { setException({ task, type: 'material_shortage' }); setNote(''); }}>
                              <Icon name="alert" size={12} /> Report a problem
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="ma-note">
                          This plan is waiting for the group to approve it. You cannot start until it is approved.
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="ma-section-title"><span>{t('app.availability')}</span></div>
                <div className="ma-card">
                  <div className="row between">
                    <div>
                      <div className="strong small">{member?.availability === 'unavailable' ? t('app.unavailable') : t('app.available')}</div>
                      <div className="tiny muted">{t('app.unavailable_note')}</div>
                    </div>
                    <Pill tone={member?.availability === 'unavailable' ? 'danger' : 'ok'}>{titleCase(member?.availability || 'available')}</Pill>
                  </div>
                  {tasks.length > 0 && (
                    <button
                      className="btn btn-outline btn-block mt-12"
                      onClick={() => { setException({ task: tasks[0], type: 'unavailable' }); setNote(''); }}
                    >
                      {t('app.mark_unavailable')}
                    </button>
                  )}
                </div>
              </>
            )}

            {tab === 'earnings' && (
              <>
                <div className="ma-section-title"><span>{t('app.passbook')}</span></div>
                {earnings.length === 0 && (
                  <div className="ma-empty">
                    <Icon name="wallet" size={22} />
                    <div>{t('app.no_earnings')}</div>
                    <small>Earnings appear after your accepted work is inspected.</small>
                  </div>
                )}

                {latest && (
                  <div className="ma-passbook">
                    <div className="row between">
                      <span className="tiny" style={{ letterSpacing: '.08em', textTransform: 'uppercase', opacity: .75 }}>
                        {latest.status === 'paid'
                          ? t('app.paid_to_you')
                          : latest.status === 'approved'
                            ? t('app.approved_pending')
                            : latest.status === 'calculated'
                              ? t('app.calculated')
                              : t('app.total')}
                      </span>
                      <Pill tone={latest.status === 'paid' ? 'ok' : 'warn'}>{titleCase(latest.status)}</Pill>
                    </div>
                    <div className="ma-amount">{inr(latest.proposed_earnings)}</div>
                    <div className="ma-pb-sub">{latest.order_title} · {latest.order_code}</div>
                    <div className="ma-pb-lines">
                      <div><span>{latest.accepted_qty} × {inr(latest.rate)}</span><strong>{inr(latest.base_earnings)}</strong></div>
                      {latest.bonus ? <div><span>{t('app.bonus')}</span><strong>{inr(latest.bonus)}</strong></div> : null}
                      {latest.adjustment ? <div><span>{t('app.adjustment')}</span><strong>{inr(latest.adjustment)}</strong></div> : null}
                    </div>
                    {latest.provisional && <div className="ma-pb-note">{t('app.provisional')}</div>}
                    <div className="ma-actions">
                      <button
                        className="btn btn-light grow"
                        onClick={() => (playing === latest.id ? (stopSpeaking(), setPlaying(null)) : listen(latest))}
                      >
                        <Icon name="volume" size={14} /> {playing === latest.id ? t('app.stop') : t('app.listen')}
                      </button>
                      <button className="btn btn-outline-light" onClick={() => setQuery({ earning: latest, topic: 'rate', message: '' })}>
                        {t('app.raise_question')}
                      </button>
                    </div>
                  </div>
                )}

                <div className="ma-section-title"><span>{t('app.statement')} · {earnings.length}</span></div>
                {earnings.map((e: any) => (
                  <div className="ma-row" key={e.id} onClick={() => setQuery({ earning: e, topic: 'rate', message: '' })}>
                    <div className="grow">
                      <div className="small strong">{e.order_title}</div>
                      <div className="tiny muted">
                        {e.accepted_qty} units{e.created_at ? ` · ${dateShort(e.created_at)}` : ''}
                      </div>
                    </div>
                    <div className="right">
                      <div className="strong">{inr(e.proposed_earnings)}</div>
                      <Pill tone={e.status === 'paid' ? 'ok' : 'warn'}>{titleCase(e.status)}</Pill>
                    </div>
                  </div>
                ))}
              </>
            )}

            {tab === 'alerts' && (
              <>
                <div className="ma-section-title">
                  <span>{t('app.alerts')} {unread ? `· ${unread} new` : ''}</span>
                  {unread > 0 && <button className="ma-link" onClick={markAllRead}>Mark all read</button>}
                </div>
                {notifications.length === 0 && (
                  <div className="ma-empty"><Icon name="bell" size={22} /><div>Nothing new</div><small>Updates from your leader and quality checks appear here.</small></div>
                )}
                {notifications.map((n: any) => (
                  <div className={`ma-row ${n.is_read ? '' : 'ma-row-new'}`} key={n.id}>
                    <div className={`ma-dot ma-dot-${n.kind}`} />
                    <div className="grow">
                      <div className="small strong">{n.title}</div>
                      <div className="tiny muted">{n.body}</div>
                    </div>
                  </div>
                ))}

                {data?.queries?.length > 0 && (
                  <>
                    <div className="ma-section-title"><span>{t('app.asked_leader')}</span></div>
                    {data.queries.map((q: any) => (
                      <div className="ma-card ma-card-tight" key={q.id}>
                        <div className="row between">
                          <span className="tiny muted">{titleCase(q.topic)}</span>
                          <Pill tone={q.status === 'answered' ? 'ok' : 'warn'}>{q.status}</Pill>
                        </div>
                        <div className="small mt-6">"{q.message}"</div>
                        {q.reply && (
                          <div className="ma-reply">
                            <div className="tiny muted">{t('app.reply')}</div>
                            <div className="small">{q.reply}</div>
                          </div>
                        )}
                      </div>
                    ))}
                  </>
                )}

                {data?.challenges?.length > 0 && (
                  <>
                    <div className="ma-section-title"><span>Work questions</span></div>
                    {data.challenges.map((c: any) => (
                      <div className="ma-card ma-card-tight" key={c.id}>
                        <div className="row between">
                          <span className="small">{c.reason}</span>
                          <Pill tone={c.status === 'open' ? 'warn' : 'ok'}>{c.status}</Pill>
                        </div>
                        {c.response && <div className="ma-reply"><div className="small">{c.response}</div></div>}
                      </div>
                    ))}
                  </>
                )}

                <div className="ma-section-title"><span>Account</span></div>
                <button className="ma-row" onClick={() => { logout(); navigate('/login'); }}>
                  <Icon name="logout" size={14} />
                  <span className="grow small">Sign out</span>
                  <Icon name="chevronRight" size={13} />
                </button>
                <Link className="ma-row" to="/app">
                  <Icon name="grid" size={14} />
                  <span className="grow small">Leader workspace</span>
                  <Icon name="chevronRight" size={13} />
                </Link>
              </>
            )}
          </>
        )}
      </main>

      <nav className="ma-tabs">
        {([
          ['work', 'scissors', t('app.work')],
          ['earnings', 'wallet', t('app.earnings')],
          ['alerts', 'bell', t('app.alerts')],
        ] as const).map(([key, icon, label]) => (
          <button key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key as Tab)}>
            <Icon name={icon} size={19} />
            <span>{label}</span>
            {key === 'alerts' && unread > 0 && <i className="ma-badge">{unread}</i>}
          </button>
        ))}
      </nav>

      {/* update progress */}
      <Modal
        open={Boolean(update)}
        onClose={() => setUpdate(null)}
        title="Update your progress"
        subtitle={update ? `${update.task.task_name} · ${update.task.order_title}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setUpdate(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveProgress} disabled={busy}>{t('app.save_update')}</button>
          </>
        }
      >
        {update && (
          <>
            <div className="ma-qty">
              <button onClick={() => setUpdate({ ...update, qty: Math.max(1, update.qty - 5) })}>−</button>
              <div>
                <span className="ma-qty-n">{update.qty}</span>
                <span className="tiny muted">units now</span>
              </div>
              <button onClick={() => setUpdate({ ...update, qty: update.qty + 5 })}>+</button>
            </div>
            <div className="row gap-6 wrap mt-12">
              {[10, 25, 50, 100].map((n) => (
                <button key={n} className="chip" onClick={() => setUpdate({ ...update, qty: n })}>+{n}</button>
              ))}
            </div>
            <div className="inset mt-12 small">
              Today's total will be <strong>{num(Math.min(update.task.quantity, update.task.completed + update.qty))}</strong> of {num(update.task.quantity)} units
              {!online && <div className="tiny muted mt-4">You are offline — this is saved on the phone and syncs automatically.</div>}
            </div>
          </>
        )}
      </Modal>

      {/* report a problem */}
      <Modal
        open={Boolean(exception)}
        onClose={() => setException(null)}
        title="Report a problem"
        subtitle="The leader gets recovery options. Nothing about your work changes until she approves."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setException(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={reportProblem} disabled={busy}>{t('app.send')}</button>
          </>
        }
      >
        <div className="stack-8">
          {[
            ['material_shortage', 'Material has not arrived'],
            ['difficulty', 'The work is harder than expected'],
            ['unavailable', 'I cannot work for a few days'],
            ['delay', 'I am behind schedule'],
          ].map(([key, label]) => (
            <button
              key={key}
              className={`pick-row ${exception?.type === key ? 'on' : ''}`}
              onClick={() => setException(exception ? { ...exception, type: key } : null)}
            >
              <span>{label}</span>
              {exception?.type === key && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
        <div className="field mt-12">
          <label>{t('app.reason')}</label>
          <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="In your own words, what is happening?" />
        </div>
      </Modal>

      {/* challenge allocation */}
      <Modal
        open={Boolean(challenge)}
        onClose={() => setChallenge(null)}
        title="Question this work"
        subtitle="If the quantity, deadline or rate is not possible, say so. The group will answer or replan."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setChallenge(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitChallenge} disabled={busy || !challengeReason.trim()}>{t('app.send')}</button>
          </>
        }
      >
        {challenge && (
          <>
            <div className="inset small mb-12">
              {challenge.task_name} · {challenge.quantity} units by {dateShort(challenge.expected_completion)} ({deadlineLabel(challenge.expected_completion)})
            </div>
            <div className="field">
              <label>What is the problem?</label>
              <textarea className="textarea" rows={4} value={challengeReason} onChange={(e) => setChallengeReason(e.target.value)} placeholder="e.g. I have a family function on those days, I can do 60 units not 90." />
            </div>
          </>
        )}
      </Modal>

      {/* earnings query */}
      <Modal
        open={Boolean(query)}
        onClose={() => setQuery(null)}
        title={t('app.raise_question')}
        subtitle={query ? `${query.earning.order_title} · ${inr(query.earning.proposed_earnings)}` : ''}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setQuery(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitQuery} disabled={busy || !query?.message.trim()}>{t('app.send')}</button>
          </>
        }
      >
        {query && (
          <>
            <div className="segmented mb-12">
              {['rate', 'quantity', 'deduction', 'other'].map((tp) => (
                <button key={tp} className={query.topic === tp ? 'on' : ''} onClick={() => setQuery({ ...query, topic: tp })}>{titleCase(tp)}</button>
              ))}
            </div>
            <div className="inset small mb-12">
              {query.earning.accepted_qty} accepted × {inr(query.earning.rate)} = {inr(query.earning.base_earnings)}
              {query.earning.adjustment ? ` · adjustment ${inr(query.earning.adjustment)}` : ''} · total {inr(query.earning.proposed_earnings)}
            </div>
            <div className="field">
              <label>Your question</label>
              <textarea className="textarea" rows={4} value={query.message} onChange={(e) => setQuery({ ...query, message: e.target.value })} placeholder="e.g. Why is my quantity 80 when I gave 90 pieces?" />
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
