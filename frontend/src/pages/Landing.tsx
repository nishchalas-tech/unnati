import { Link } from 'react-router-dom';
import { BrandMark, Icon, Pill } from '../components/ui';

const PROMISES = [
  { n: '01', t: 'Price correctly', d: 'Quote-first costing' },
  { n: '02', t: 'Distribute fairly', d: 'Explainable allocation' },
  { n: '03', t: 'Coordinate & recover', d: 'Monitoring + recovery' },
  { n: '04', t: 'Verify quality', d: 'Stage-wise inspection' },
  { n: '05', t: 'Pay transparently', d: 'Earnings + audio passbook' },
  { n: '06', t: 'Prove reliability', d: 'Fulfilment record' },
];

const JOURNEY = [
  { t: 'Order received', d: 'Quantity, specs, price and deadline arrive on a phone call.' },
  { t: 'Verbal work division', d: 'The leader allocates from memory; no capacity view.' },
  { t: 'Home-based production', d: 'Members work in different villages and lanes.' },
  { t: 'Notebook tracking', d: 'Progress lives in calls, messages and diaries.' },
  { t: 'Late quality check', d: 'Defects surface only after consolidation.' },
  { t: 'Estimated payment split', d: 'No verifiable contribution record behind the split.' },
];

const CHAIN = [
  { t: 'Incorrect costing', d: 'Unprofitable even when delivered on time' },
  { t: 'Poor allocation', d: 'One member overloaded, dependent tasks slip' },
  { t: 'Delayed production', d: 'Too little time left for inspection' },
  { t: 'Late defect discovery', d: 'Extra labour and material cost' },
  { t: 'Unrecorded rework', d: 'Member earnings distorted' },
  { t: 'Unclear earnings', d: 'Trust damaged even after a good delivery' },
  { t: 'No delivery record', d: 'Reliability cannot be proven to the next buyer' },
];

const STAGES = [
  {
    n: '01',
    t: 'Quote-first intelligence',
    tag: 'Core differentiator',
    d: 'Voice, text or document intake extracts quantity, specification, deadline and the buyer\'s price. A deterministic engine costs materials, labour, packaging, transport, overhead and contingency, then compares the offer with the group-approved margin — before the group commits.',
    link: 'Loss warned before acceptance, not after delivery',
  },
  {
    n: '02',
    t: 'Explainable, challengeable allocation',
    tag: 'Core differentiator',
    d: 'Skills, availability, per-day capacity, committed workload, dependencies and the deadline produce a feasible plan. Every assignment carries a written reason, and any member can question it — the leader can rerun the plan without her.',
    link: 'Fairness that can be questioned',
  },
  {
    n: '03',
    t: 'Production intelligence & agentic recovery',
    tag: 'Supporting',
    d: 'Members report progress, often offline. The system compares actual progress with the plan, projects the delivery date and detects exceptions. When someone drops out, it analyses the impact, ranks feasible options on deadline, cost and workload, and waits for the leader.',
    link: 'Stateful coordination, human approval',
  },
  {
    n: '04',
    t: 'Quality passport',
    tag: 'Supporting',
    d: 'Four checkpoints — material, mid-production, batch and final acceptance. Every defect links to a batch, task and member; rework carries its own cost and deadline impact. Subjective handmade judgement stays with people.',
    link: 'Defects and rework traceable to pay',
  },
  {
    n: '05',
    t: 'Deterministic earnings & audible passbook',
    tag: 'Core differentiator',
    d: 'Accepted quantity × group-approved rate + approved bonus + approved adjustment. No rate is invented, no deduction is hidden. Each member hears her own statement explained in Kannada or English, can replay it and can raise a question.',
    link: 'Financial transparency members can hear',
  },
  {
    n: '06',
    t: 'Group payout & reliability profile',
    tag: 'Core differentiator',
    d: 'Calculated, proposed, group-approved and paid remain separate states; two designated approvers are required. Completed orders become a consent-shareable fulfilment record: orders, on-time history, accepted quantities, quality outcomes.',
    link: 'Group keeps authority; delivery becomes evidence',
  },
];

const DIFFERENT = [
  { t: 'Quote-first intelligence', d: 'Prevents a loss before the order is accepted.' },
  { t: 'Explainable, challengeable allocation', d: 'Members can question the plan and request an alternative.' },
  { t: 'Audible earnings passbook', d: 'Each member hears her own calculation in her language.' },
  { t: 'Fulfilment reliability profile', d: 'Delivery history becomes consent-based evidence.' },
  { t: 'Exception-driven recovery', d: 'Stateful agent proposes plans; the leader approves them.' },
  { t: 'Quality-to-earnings traceability', d: 'Defects and rework stay linked to batch, task and pay.' },
  { t: 'Fairness audit + deadline risk', d: 'Workload and value imbalance surfaced early.' },
  { t: 'Offline-first + group governance', d: 'Calculated, proposed, approved and paid stay apart.' },
];

const ECOSYSTEM = [
  ['eSaras', 'Product discovery, catalogues, digital commerce', 'Member-level production and order execution'],
  ['LokOS', 'Member, SHG, livelihood and financial records', 'Live order tasks, production, quality, earnings'],
  ['SHE-LEAPS', 'Enterprise onboarding and monitoring (launched June 2026)', 'Detailed order-level fulfilment and recovery'],
  ['GeM Womaniya', 'Access to government buyers and procurement', 'Coordinate the order once accepted'],
  ['ONDC', 'Interoperable digital commerce', 'Production and payout orchestration'],
];

const STACK = [
  ['React + TypeScript', 'Android-first PWA for leaders and members'],
  ['FastAPI (Python)', 'APIs, business rules, validation, permissions'],
  ['LangGraph-style workflow', 'Persistent state, routing, approval pauses, retries'],
  ['PostgreSQL / SQLite', 'Orders, production, quality, finance, audit'],
  ['Optimisation service', 'Feasible allocation with explanations'],
  ['Speech STT + TTS', 'Voice intake and the audible passbook'],
  ['Payment sandbox', 'Simulated payouts, clearly labelled'],
  ['Offline-first sync', 'Queue, duplicate protection, conflict detection'],
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="hero">
        <nav className="lp-nav">
          <Link to="/" className="lp-brand">
            <BrandMark size={30} />
            <span className="n">UNNATI</span>
          </Link>
          <div className="row gap-24 lp-links">
            <a href="#problem">The problem</a>
            <a href="#solution">The six stages</a>
            <a href="#architecture">Architecture</a>
            <a href="#honesty">What is built</a>
          </div>
          <Link to="/login" className="btn btn-accent btn-sm lp-cta">
            Open the workspace
            <Icon name="arrowUpRight" size={13} />
          </Link>
        </nav>

        <div className="hero-inner">
          <div className="hero-badge">
            <Icon name="sparkle" size={12} />
            Tech4Bharat 2026 · PS 8.1 — SHG order fulfilment and pay
          </div>
          <h1>
            Collective production.
            <br />
            <em>Transparent earnings.</em>
          </h1>
          <p className="sub">
            UNNATI is an agentic production and payment orchestration system for women's Self-Help
            Groups. It carries one bulk order from the buyer's first call to the last rupee — pricing
            it correctly, distributing work with reasons, recovering from disruptions, tracing
            quality, and letting every member <em>hear</em> exactly what she earned and why.
          </p>
          <div className="hero-cta">
            <Link to="/login" className="btn btn-accent btn-lg">
              Enter the live workspace
              <Icon name="chevronRight" size={15} />
            </Link>
            <a href="#solution" className="btn btn-lg" style={{ background: 'rgba(255,255,255,.08)', color: '#fff', borderColor: 'rgba(255,255,255,.22)' }}>
              See how one order runs
            </a>
          </div>
          <div className="trust">
            <div><strong>15</strong>members, one shared order record</div>
            <div><strong>6</strong>connected promises, not six apps</div>
            <div><strong>Kannada-first</strong>voice and audible records</div>
            <div><strong>0</strong>model-invented money values</div>
          </div>
        </div>

        <div className="hero-inner">
          <div className="promise-rail">
            {PROMISES.map((p) => (
              <div className="promise" key={p.n}>
                <div className="n">{p.n}</div>
                <div className="t">{p.t}</div>
                <div className="d">{p.d}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------ problem */}
      <section className="lp-section" id="problem">
        <div className="lp-inner">
          <div className="eyebrow">The problem</div>
          <div className="grid g-3-2" style={{ alignItems: 'start' }}>
            <div>
              <h2>The hidden operational chaos behind every bulk SHG order.</h2>
              <p className="lead">
                A group of ten to fifteen women accepts a bulk order. The leader coordinates all of
                them, the buyer expects a quality standard, and the payment has to be split fairly.
                Yet the process is informal and fragmented — and every gap is connected to the next.
              </p>
              <div className="grid g2 mt-24">
                {[
                  ['Bulk work split without capacity planning', 'Ten to fifteen members, no structured view of skills or spare hours.'],
                  ['Material, labour and margin not calculated', 'The group cannot see whether an order is worth accepting.'],
                  ['Defects found only after consolidation', 'Rework arrives when there is no time left to absorb it.'],
                  ['Members cannot verify their own earnings', 'A written ledger is not the same as an understandable one.'],
                ].map(([t, d]) => (
                  <div className="panel-white" key={t as string}>
                    <div className="row gap-8">
                      <Icon name="alert" size={15} />
                      <strong style={{ fontSize: 13.5 }}>{t}</strong>
                    </div>
                    <p className="small muted mt-8" style={{ margin: 0 }}>{d}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card card-pad-lg">
              <div className="divider-label">The informal journey today</div>
              <div className="mt-16">
                {JOURNEY.map((j, i) => (
                  <div className="chain-item" key={j.t}>
                    <span className="chain-num" style={{ background: 'var(--paper-2)', color: 'var(--ink-3)', border: '1px solid var(--line)' }}>{i + 1}</span>
                    <div>
                      <div className="t">{j.t}</div>
                      <div className="d">{j.d}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="inset mt-16" style={{ background: 'var(--ochre-soft)', border: '1px solid #e8d3ac' }}>
                <div className="row between">
                  <div>
                    <div className="label" style={{ color: 'var(--ochre)' }}>Potential underpricing</div>
                    <div className="small" style={{ color: '#7a4f10' }}>
                      Problem-statement figure — not a UNNATI measurement.
                    </div>
                  </div>
                  <div className="serif" style={{ fontSize: 30, color: 'var(--ochre)' }}>30–40%</div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-32">
            <div className="divider-label">Seven connected failures</div>
            <div className="grid g4 mt-16" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
              {CHAIN.map((c, i) => (
                <div key={c.t} style={{ borderTop: '2px solid var(--terracotta)', paddingTop: 11 }}>
                  <div className="row between">
                    <span className="mono muted">{String(i + 1).padStart(2, '0')}</span>
                    <Icon name="arrowUpRight" size={13} className="muted" />
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>{c.t}</div>
                  <div className="small muted">{c.d}</div>
                </div>
              ))}
            </div>
            <p className="small muted mt-16" style={{ maxWidth: '70ch' }}>
              These are not independent problems, which is why a collection of disconnected apps does
              not fix them. UNNATI treats the chain as one workflow with one order record.
            </p>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- solution */}
      <section className="lp-section lp-alt" id="solution">
        <div className="lp-inner">
          <div className="eyebrow">The complete solution</div>
          <h2>Six stages, one order record.</h2>
          <p className="lead">
            A change in one stage updates the others: a rejected batch creates rework, rework moves
            the delivery date, the delivery date moves the deadline risk, and accepted quantities move
            member earnings. That connection is the product.
          </p>
          <div className="grid g3 mt-32">
            {STAGES.map((s) => (
              <div className="step-card" key={s.n}>
                <div className="row between">
                  <span className="idx">{s.n}</span>
                  <Pill tone={s.tag.includes('Core') ? 'gold' : 'neutral'}>{s.tag}</Pill>
                </div>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
                <span className="link">
                  {s.link} <Icon name="chevronRight" size={11} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- differentiators */}
      <section className="lp-section">
        <div className="lp-inner">
          <div className="grid g-2-1" style={{ gap: 44, alignItems: 'center' }}>
            <div>
              <div className="eyebrow">What makes it different</div>
              <h2>Not a dashboard, not a chatbot collection.</h2>
              <p className="lead">
                A generic system can hold orders, tasks, inventory, accounts and payments. UNNATI's
                contribution is to connect them around a single question.
              </p>
              <blockquote className="quote-block mt-24">
                Can this particular SHG complete this particular order profitably, fairly, on time,
                with earnings every member can understand and verify?
              </blockquote>
            </div>
            <div className="card card-pad">
              <div className="divider-label">Eight capabilities</div>
              <div className="mt-12">
                {DIFFERENT.map((d, i) => (
                  <div key={d.t} style={{ padding: '9px 0', borderBottom: i === DIFFERENT.length - 1 ? 'none' : '1px dashed var(--line-soft)' }}>
                    <div className="row gap-8">
                      <span className="mono tiny muted">{String(i + 1).padStart(2, '0')}</span>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{d.t}</span>
                    </div>
                    <div className="small muted" style={{ marginLeft: 25 }}>{d.d}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- architecture */}
      <section className="lp-section lp-dark" id="architecture">
        <div className="lp-inner">
          <div className="eyebrow" style={{ color: '#e8c27c' }}>Agentic architecture</div>
          <h2>A stateful workflow that reasons, acts and escalates.</h2>
          <p className="lead">
            The language model interprets, explains and coordinates. Deterministic services
            calculate, optimise and record. Humans authorise every consequential decision. No model
            invents a rate, a quantity or a payment.
          </p>

          <div className="mt-32" style={{ display: 'grid', gap: 10 }}>
            {[
              ['Interaction layer', 'Leader workspace · member app · voice & document intake · audible passbook'],
              ['Orchestration', 'Goal management · persistent state · routing · tool calls · approval pauses · retries'],
              ['Specialist agents', 'Order & Quote · Allocation · Production · Quality · Earnings · Reliability'],
              ['Deterministic tools', 'Costing engine · allocation solver · quality records · audit · speech · payment sandbox'],
              ['Human authority', 'Quote acceptance · allocation approval · recovery approval · subjective quality · every payout'],
            ].map(([layer, detail], i) => (
              <div
                key={layer}
                style={{
                  border: '1px solid rgba(255,255,255,.14)',
                  borderRadius: 10,
                  padding: '13px 18px',
                  display: 'grid',
                  gridTemplateColumns: '190px 1fr',
                  gap: 18,
                  background: i === 4 ? 'rgba(232,194,124,.08)' : 'rgba(255,255,255,.03)',
                  borderColor: i === 4 ? 'rgba(232,194,124,.32)' : 'rgba(255,255,255,.14)',
                  alignItems: 'center',
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 650, color: i === 4 ? '#e8c27c' : '#fff', letterSpacing: '.02em' }}>
                  {layer}
                </div>
                <div style={{ fontSize: 12.5, color: '#b9cbc3' }}>{detail}</div>
              </div>
            ))}
          </div>

          <div className="grid g3 mt-32">
            {[
              ['The LLM', 'Reasons and coordinates — never calculates authoritative money.'],
              ['Deterministic services', 'Calculate, optimise, validate and record.'],
              ['Humans', 'Authorise payroll, quality judgement and recovery.'],
            ].map(([t, d]) => (
              <div key={t} style={{ borderLeft: '2px solid rgba(232,194,124,.4)', paddingLeft: 14 }}>
                <div style={{ color: '#fff', fontSize: 13.5, fontWeight: 600 }}>{t}</div>
                <div style={{ color: '#b9cbc3', fontSize: 12.5, marginTop: 3 }}>{d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ ecosystem */}
      <section className="lp-section">
        <div className="lp-inner">
          <div className="eyebrow">Existing ecosystem</div>
          <h2>We build on the ecosystem, not instead of it.</h2>
          <p className="lead">
            Public platforms already carry catalogues, records and procurement access. UNNATI proposes
            a connected member-level production-to-earnings workflow that sits alongside them.
          </p>
          <div className="card card-flush mt-24">
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Platform</th>
                    <th>Publicly documented role</th>
                    <th>UNNATI's complementary focus</th>
                  </tr>
                </thead>
                <tbody>
                  {ECOSYSTEM.map(([a, b, c]) => (
                    <tr key={a}>
                      <td className="strong nowrap">{a}</td>
                      <td className="muted">{b}</td>
                      <td>{c}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="small muted mt-12">
            Integrations with LokOS, eSaras, GeM or ONDC are proposed — no partner API access has been
            demonstrated. Sources referenced: PIB; India Budget / Economic Survey.
          </p>
        </div>
      </section>

      {/* -------------------------------------------------------------- honesty */}
      <section className="lp-section lp-alt" id="honesty">
        <div className="lp-inner">
          <div className="grid g2" style={{ gap: 44 }}>
            <div>
              <div className="eyebrow">Trust discipline</div>
              <h2>Estimates are not facts.</h2>
              <p className="lead">
                The system keeps each pair apart in the data model, on screen and in every calculation.
                That is what makes the numbers usable in a real group.
              </p>
              <div className="mt-24" style={{ display: 'grid', gap: 9 }}>
                {[
                  ['Estimated cost', 'Verified cost'],
                  ['Assigned quantity', 'Completed quantity'],
                  ['Completed quantity', 'Accepted quantity'],
                  ['Proposed earnings', 'Approved earnings'],
                  ['Approved payout', 'Actual payment'],
                  ['Claimed delivery', 'Buyer-confirmed delivery'],
                ].map(([a, b]) => (
                  <div key={a} className="row gap-12" style={{ fontSize: 13 }}>
                    <span className="muted" style={{ flex: 1 }}>{a}</span>
                    <Icon name="x" size={12} className="muted" />
                    <span className="strong" style={{ flex: 1 }}>{b}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="card card-pad-lg">
              <div className="divider-label">Capability register</div>
              <p className="small muted mt-12">
                Every capability in the product is labelled honestly. The register is a page in the app,
                not a footnote in a deck.
              </p>
              <div className="mt-16" style={{ display: 'grid', gap: 12 }}>
                <div className="row gap-10">
                  <span className="tag tag-work">Working</span>
                  <span className="small">Implemented and demonstrable end to end in this build.</span>
                </div>
                <div className="row gap-10">
                  <span className="tag tag-sim">Simulated</span>
                  <span className="small">Runs on sandbox payments and illustrative inputs.</span>
                </div>
                <div className="row gap-10">
                  <span className="tag tag-plan">Planned</span>
                  <span className="small">Designed, not built — integrations, IVR, computer vision.</span>
                </div>
              </div>
              <hr className="hairline mt-24" />
              <div className="mt-16 small muted">
                What this build does <strong>not</strong> claim: that it is a marketplace, that AI
                decides fair pay, that a delivery score approves credit, or that unverified
                illustrative numbers are field results.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- feasibility */}
      <section className="lp-section">
        <div className="lp-inner">
          <div className="grid g-1-2" style={{ gap: 44 }}>
            <div>
              <div className="eyebrow">Feasibility</div>
              <h2>Built for low connectivity and low literacy.</h2>
              <p className="lead">
                Kannada-first, voice input, audible records, large actions, minimal typing and
                facilitator-assisted onboarding. A member never loses a progress update because the
                network disappeared.
              </p>
              <div className="mt-24" style={{ display: 'grid', gap: 10 }}>
                {[
                  ['Capture locally', 'Progress is written to the device first.'],
                  ['Queue', 'Pending updates wait with an idempotency key.'],
                  ['Sync when online', 'Batched to the server automatically.'],
                  ['No silent overwrite', 'Conflicts are surfaced to member and leader.'],
                ].map(([t, d]) => (
                  <div key={t} className="row gap-10">
                    <Icon name="check" size={14} className="muted" />
                    <span style={{ fontSize: 13 }}><strong>{t}.</strong> <span className="muted">{d}</span></span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="grid g2" style={{ gap: 10 }}>
                {STACK.map(([t, d]) => (
                  <div className="panel-white" key={t}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{t}</div>
                    <div className="small muted mt-4">{d}</div>
                  </div>
                ))}
              </div>
              <p className="tiny muted mt-12">
                Deployment: one container serving the API and the built PWA; SQLite by default,
                PostgreSQL through a single environment variable.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ CTA */}
      <section className="lp-section lp-dark" style={{ paddingTop: 64, paddingBottom: 64 }}>
        <div className="lp-inner between wrap" style={{ alignItems: 'flex-end', gap: 28 }}>
          <div>
            <div className="eyebrow" style={{ color: '#e8c27c' }}>UNNATI · Together, we rise</div>
            <h2 style={{ maxWidth: '24ch' }}>Take one order from enquiry to a payout the group approves.</h2>
            <p className="lead" style={{ maxWidth: '56ch' }}>
              The demo workspace is seeded with a real-shaped group: 15 members, one order in
              production, one waiting for a quote and three completed deliveries behind the
              reliability profile.
            </p>
          </div>
          <div className="row gap-12">
            <Link to="/login" className="btn btn-accent btn-lg">
              Open the workspace
              <Icon name="chevronRight" size={15} />
            </Link>
          </div>
        </div>
      </section>

      <footer style={{ padding: '26px 40px', borderTop: '1px solid var(--line)', background: 'var(--paper)' }}>
        <div className="lp-inner between wrap small muted">
          <span>UNNATI — Collective Production. Transparent Earnings.</span>
          <span className="row gap-16">
            <a href="#problem">Problem</a>
            <a href="#solution">Solution</a>
            <a href="#honesty">Capabilities</a>
            <Link to="/login">Sign in</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
