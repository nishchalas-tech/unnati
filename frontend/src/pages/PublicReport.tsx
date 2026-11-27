import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Icon, Pill, Spinner } from '../components/ui';
import { num, pct, dateLong } from '../lib/format';

export default function PublicReport() {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/public/reliability/${token}`)
      .then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => ({}));
          throw new Error(body.detail || 'This share link is not valid');
        }
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) {
    return (
      <div className="public-wrap">
        <div className="public-card public-error">
          <Icon name="lock" size={26} />
          <h1>This link is not active</h1>
          <p>{error}. The group may have withdrawn the share, or the link was copied incompletely.</p>
          <Link className="btn btn-primary" to="/">About UNNATI</Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="public-wrap"><Spinner label="Loading the shared record…" /></div>;
  }

  const d = data.delivery;
  const acceptance = d.delivered_qty ? (d.accepted_qty / d.delivered_qty) * 100 : 0;

  return (
    <div className="public-wrap">
      <div className="public-card">
        <div className="public-head">
          <div className="row gap-10">
            <div className="brand-mark-sm">
              <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
                <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path d="M9 21c2.4-6.4 4.7-9.6 7-9.6s4.6 3.2 7 9.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="16" cy="9.4" r="1.7" fill="currentColor" />
              </svg>
            </div>
            <div>
              <div className="public-brand">UNNATI</div>
              <div className="tiny muted">Verified fulfilment record · shared with consent</div>
            </div>
          </div>
          <Pill tone={d.on_time ? 'ok' : 'warn'} dot>{d.on_time ? 'Delivered on time' : 'Delivered late'}</Pill>
        </div>

        <div className="public-group">
          <h1>{data.group.name}</h1>
          <div className="sub">{[data.group.village, data.group.district, data.group.state].filter(Boolean).join(' · ')}</div>
        </div>

        <div className="public-order">
          <div className="row between">
            <div>
              <div className="eyebrow">Order</div>
              <div className="strong">{data.order.title}</div>
              <div className="tiny muted">{data.order.code} · {data.order.category}</div>
            </div>
            {d.buyer_confirmed && <Pill tone="ok">Buyer confirmed</Pill>}
          </div>

          <div className="public-stats">
            <div><span>{num(d.delivered_qty)}</span><small>units delivered</small></div>
            <div><span>{num(d.accepted_qty)}</span><small>accepted</small></div>
            <div><span>{num(d.rejected_qty)}</span><small>rejected</small></div>
            <div><span>{pct(acceptance, 1)}</span><small>acceptance</small></div>
          </div>

          <table className="public-table">
            <tbody>
              <tr><th>Delivery date</th><td>{dateLong(d.delivery_date)}</td></tr>
              <tr><th>Agreed deadline</th><td>{dateLong(d.deadline)}</td></tr>
              <tr><th>Quality outcome</th><td>{d.quality_outcome || 'Recorded at final inspection'}</td></tr>
              <tr><th>Rework incidents</th><td>{d.rework_count || 0}</td></tr>
            </tbody>
          </table>
        </div>

        {data.shared_with?.length > 0 && (
          <div className="public-consent">
            <div className="eyebrow">Consent</div>
            {data.shared_with.map((s: any, i: number) => (
              <div className="row gap-6 small" key={i}>
                <Icon name="check" size={12} />
                <span>Shared with {s.party} — scope: {s.scope}</span>
              </div>
            ))}
          </div>
        )}

        <p className="public-disclaimer">{data.disclaimer}</p>

        <div className="public-foot">
          <div className="tiny muted">
            UNNATI · Collective Production. Transparent Earnings. · Tech4Bharat 2026, Problem Statement 8.1
          </div>
          <button className="btn btn-sm btn-outline" onClick={() => window.print()}>
            <Icon name="download" size={12} /> Print / save PDF
          </button>
        </div>
      </div>
      <div className="public-note">
        A reliability profile is evidence of past delivery — it is not a credit score and does not approve
        any loan. Figures above come from recorded inspections and buyer confirmation only.
        No member names, phone numbers or earnings are included.
      </div>
    </div>
  );
}
