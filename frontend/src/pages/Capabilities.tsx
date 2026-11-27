import { useState } from 'react';
import { AppShell } from '../components/Layout';
import { CapabilityTag, Icon, Pill, Spinner, SectionTitle } from '../components/ui';
import { useFetch } from '../lib/hooks';
import { titleCase } from '../lib/format';
import { useAuth } from '../lib/auth';

const HITL: Array<[string, string, string]> = [
  ['Requirement extraction', 'Order & Quote agent', 'Leader confirms or edits every extracted field before a draft order exists.'],
  ['Costing & offer', 'Order & Quote agent', 'The engine prepares; the leader accepts, revises or declines. A thin quote needs a written reason.'],
  ['Allocation', 'Allocation agent', 'The group approves the plan. Any member can challenge her own assignment.'],
  ['Recovery', 'Production agent', 'The leader approves an option. Nothing changes in the plan until then.'],
  ['Quality', 'Quality agent', 'Inspectors record; a human makes the final acceptance call with the buyer.'],
  ['Earnings', 'Earnings agent', 'Members review their own calculation and can raise a query.'],
  ['Payout', 'Earnings agent', 'Two approvers authorise; execution is a separate recorded step.'],
  ['Sharing', 'Reliability agent', 'The group records consent before any report leaves the group.'],
];

const AGENTS: Array<[string, string, string, string]> = [
  ['Order & Quote', 'Intake to priced offer', 'Extract requirements, flag missing fields, build the six-line cost sheet, compare with the offer, warn on loss, prepare the version to decide on.', 'Leader decision'],
  ['Allocation', 'Plan the work', 'Balance skills, availability, capacity, existing workload, dependencies and deadlines; produce a written reason per assignment and a fairness audit.', 'Group approval'],
  ['Production', 'Watch and recover', 'Read progress and exceptions against the deadline, simulate impact, rank recovery options by time, cost and workload, pause for approval.', 'Leader approval'],
  ['Quality', 'Check at four stages', 'Material, mid-production, batch and final checkpoints with category checklists; defects, severity, rework and reinspection linked to batch and member.', 'Human final call'],
  ['Earnings', 'Calculate and explain', 'Accepted quantity × approved rate + bonus + adjustment, with a spoken passbook in Kannada and English and a query route.', 'Group review'],
  ['Reliability', 'Prove the record', 'Fulfilment history from recorded deliveries and final inspections, shared only with consent, never a credit score.', 'Consent'],
];

const PRINCIPLES = [
  'The group decides; the model prepares.',
  'Money is computed deterministically, never generated.',
  'Every number states whether it is estimated, entered, verified or approved.',
  'Allocation is explainable and challengeable by the member affected.',
  'Recovery is proposed, never applied silently.',
  'Quality findings attach to a batch and a stage before they attach to a person.',
  'No percentage is ever taken from a woman’s earnings.',
  'A reliability profile is evidence, not a credit score.',
];

export default function Capabilities() {
  const { data, loading } = useFetch<any>('/capabilities');
  const { member } = useAuth() as any;
  const [filter, setFilter] = useState('all');
  const caps = data?.capabilities || [];
  const legend = data?.legend || {};
  const shown = filter === 'all' ? caps : caps.filter((c: any) => c.state === filter);
  const counts = ['working', 'simulated', 'planned'].reduce((acc: any, k) => ({ ...acc, [k]: caps.filter((c: any) => c.state === k).length }), {});

  return (
    <AppShell crumbs={[{ label: 'Capabilities' }]}>
      <div className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Honest by design</div>
            <h1>What is built, what is simulated, what is planned.</h1>
            <div className="sub">
              A public-service system should not overstate itself. Every capability in this build carries
              one of three labels, and the label is the same in the interface, the API and this page.
            </div>
          </div>
          <Pill tone="neutral" dot>Version {member?.group?.code || 'UNNATI'} · PS 8.1</Pill>
        </div>

        <div className="grid g3 mb-24">
          {(['working', 'simulated', 'planned'] as const).map((k) => (
            <button
              key={k}
              className={`stat ${filter === k ? 'stat-accent' : ''}`}
              onClick={() => setFilter(filter === k ? 'all' : k)}
              style={{ textAlign: 'left', cursor: 'pointer' }}
            >
              <span className="k">{titleCase(k)}</span>
              <span className="v">{counts[k] || 0}</span>
              <span className="s">{legend[k]}</span>
            </button>
          ))}
        </div>

        {loading ? <Spinner /> : (
          <div className="stack-10">
            {shown.map((c: any) => (
              <div className="cap-row" key={c.name}>
                <CapabilityTag state={c.state} />
                <div className="grow">
                  <div className="strong small">{c.name}</div>
                  <div className="small muted mt-2">{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        <SectionTitle title="Six agents, one order memory" sub="Orchestrated goal loop with routing, retries and approval pauses. The deterministic tools below the agents are the only things allowed to compute money, capacity or fairness." />
        <div className="card card-flush mb-24">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th style={{ width: 150 }}>Agent</th><th style={{ width: 150 }}>Responsibility</th><th>What it actually does in this build</th><th style={{ width: 130 }}>Human gate</th></tr></thead>
              <tbody>
                {AGENTS.map(([name, resp, does, gate]) => (
                  <tr key={name}>
                    <td className="strong small">{name}</td>
                    <td className="small muted">{resp}</td>
                    <td className="small">{does}</td>
                    <td><Pill tone="gold">{gate}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <SectionTitle title="Where a human must decide" sub="The system pauses at these points rather than proceeding. An approval pause is a stored state, not a dialog box." />
        <div className="grid g2 mb-24">
          {HITL.map(([point, agent, detail]) => (
            <div className="panel" key={point}>
              <div className="row between">
                <strong className="small">{point}</strong>
                <span className="tiny muted">{agent}</span>
              </div>
              <p className="small muted mt-6" style={{ margin: 0 }}>{detail}</p>
            </div>
          ))}
        </div>

        <SectionTitle title="Eight principles the build is held to" />
        <div className="grid g2">
          {PRINCIPLES.map((p, i) => (
            <div className="principle" key={p}>
              <span className="principle-n">{String(i + 1).padStart(2, '0')}</span>
              <span>{p}</span>
            </div>
          ))}
        </div>

        <div className="card-note mt-24">
          <Icon name="info" size={13} />
          <span>
            Known limits in this build: the allocation solver is a capacity-weighted water-filling
            algorithm with a fairness rebalance (OR-Tools can replace it without changing the written
            reasons); the extraction step is rule-based (an LLM can be enabled by environment variable);
            payments settle in a sandbox. None of these limits is hidden in the interface.
          </span>
        </div>
      </div>
    </AppShell>
  );
}
