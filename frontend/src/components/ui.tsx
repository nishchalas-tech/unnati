import {
  createPortal,
} from 'react-dom';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { initials as toInitials } from '../lib/format';

/* ------------------------------------------------------------------ icons */
const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5" />,
  box: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><path d="M16 5.2a3.2 3.2 0 0 1 0 6.1M17.5 14.8c2 .7 3.5 2.4 3.5 4.7" /></>,
  wallet: <><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7.5Z" /><path d="M3 8.5h15" /><circle cx="17" cy="13.5" r="1.2" /></>,
  shield: <><path d="M12 3 5 6v6c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H1a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 3 7a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 7 3h.1A1.6 1.6 0 0 0 8.8 1.9V1a2 2 0 1 1 4 0" transform="scale(.86) translate(2 2)" /></>,
  logout: <><path d="M15 17l5-5-5-5M20 12H9" /><path d="M12 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  bell: <><path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" /><path d="M10.5 19a2 2 0 0 0 3 0" /></>,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  chevronLeft: <path d="m15 5-7 7 7 7" />,
  chevronDown: <path d="m5 9 7 7 7-7" />,
  check: <path d="m4 12.5 5 5L20 6.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  alert: <><path d="M12 3.5 21 20H3l9-16.5Z" /><path d="M12 10v4.5M12 17.4v.1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6v.1" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  volume: <><path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" /></>,
  play: <path d="M7 4.5 20 12 7 19.5v-15Z" />,
  pause: <><path d="M8 5v14M16 5v14" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m16.5 16.5 4 4" /></>,
  share: <><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.3 10.8 7.4-3.6M8.3 13.2l7.4 3.6" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 5v6h-6" /></>,
  sparkle: <><path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5Z" /><path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".8" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M8 3v4M16 3v4M3.5 10.5h17" /></>,
  rupee: <><path d="M7 4h10M7 9h10M15.5 4c0 4-3.5 5-8.5 5h-.5l7 10" /></>,
  edit: <><path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m14 6 4 4" /></>,
  filter: <path d="M3.5 5h17l-6.5 8v6l-4 2v-8L3.5 5Z" />,
  lock: <><rect x="4.5" y="10" width="15" height="10.5" rx="2" /><path d="M8 10V7.5a4 4 0 0 1 8 0V10" /></>,
  wifiOff: <><path d="M3 3l18 18" /><path d="M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 3.2-2M19 12a10 10 0 0 0-5.2-2.6M2 8.5A15 15 0 0 1 7 5.6M22 8.5a15 15 0 0 0-7.6-3.4" /><circle cx="12" cy="19" r=".9" /></>,
  sync: <><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  scissors: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><path d="M8 8l12 10M20 6 8 16" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  clipboard: <><rect x="5" y="4.5" width="14" height="16.5" rx="2" /><path d="M9 4.5V3h6v1.5" /><path d="m9 13 2 2 4-4" /></>,
  message: <><path d="M21 12a8 8 0 0 1-8 8H8l-4 3v-6.5A8 8 0 0 1 12 4h1a8 8 0 0 1 8 8Z" /></>,
  arrowUpRight: <path d="M7 17 17 7M8 7h9v9" />,
  arrowLeft: <path d="M20 12H4m6-6-6 6 6 6" />,
  download: <><path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 19h16" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  scale: <><path d="M12 3v18M7 21h10" /><path d="M12 6 4 9l3.5 6L12 12M12 6l8 3-3.5 6L12 12" /></>,
  plant: <><path d="M12 21c0-6 4-9 9-9 0 6-4 9-9 9Z" /><path d="M12 21c0-6-4-9-9-9 0 6 4 9 9 9Z" /><path d="M12 21V9" /></>,
  send: <><path d="m4 12 16-8-6 16-3-6.5L4 12Z" /></>,
  steps: <><circle cx="6" cy="18" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 16l2.5-2.5M14 10l2.5-2.5" /></>,
};

export function Icon({ name, size = 16, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name] || ICONS.info}
    </svg>
  );
}

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="brand-mark" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0F3B33" />
      <path d="M18 42c0-11 6-19 14-19s14 8 14 19" fill="none" stroke="#E8C97A" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M24 42c0-7 3.6-12 8-12s8 5 8 12" fill="none" stroke="#FBF9F4" strokeWidth="2.4" strokeLinecap="round" opacity="0.9" />
      <circle cx="32" cy="17" r="3" fill="#E8C97A" />
    </svg>
  );
}

/* ------------------------------------------------------------- primitives */
export function Pill({
  children,
  tone = 'neutral',
  dot = false,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'gold' | 'ink' | 'outline';
  dot?: boolean;
}) {
  return (
    <span className={`pill pill-${tone}`}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );
}

export function Avatar({ name, accent = 'teal', size = 'md' }: { name?: string; accent?: string; size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'avatar avatar-lg' : size === 'sm' ? 'avatar avatar-sm' : 'avatar';
  return (
    <span className={`${cls} accent-${accent || 'teal'}`} title={name}>
      {toInitials(name)}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'accent' | 'dark';
  icon?: string;
}) {
  return (
    <div className={`stat ${tone === 'accent' ? 'stat-accent' : ''} ${tone === 'dark' ? 'stat-dark' : ''}`}>
      <div className="row between">
        <span className="k">{label}</span>
        {icon && <Icon name={icon} size={14} />}
      </div>
      <span className="v">{value}</span>
      {sub && <span className="s">{sub}</span>}
    </div>
  );
}

export function Bar({ value, tone = 'forest', thin = false, large = false }: { value: number; tone?: 'forest' | 'ochre' | 'sage' | 'danger'; thin?: boolean; large?: boolean }) {
  const toneClass = tone === 'ochre' ? 'bar-ochre' : tone === 'sage' ? 'bar-sage' : tone === 'danger' ? 'bar-danger' : '';
  return (
    <div className={`bar ${thin ? 'bar-thin' : ''} ${large ? 'bar-lg' : ''} ${toneClass}`} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Empty({
  title,
  body,
  icon = 'box',
  action,
}: {
  title: string;
  body?: string;
  icon?: string;
  action?: ReactNode;
}) {
  return (
    <div className="center" style={{ padding: '38px 22px' }}>
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 12,
          background: 'var(--paper-2)',
          border: '1px solid var(--line)',
          display: 'grid',
          placeItems: 'center',
          margin: '0 auto 12px',
          color: 'var(--muted)',
        }}
      >
        <Icon name={icon} size={19} />
      </div>
      <div className="serif" style={{ fontSize: 17, fontWeight: 600 }}>{title}</div>
      {body && <p className="small muted" style={{ maxWidth: 420, margin: '6px auto 0' }}>{body}</p>}
      {action && <div className="mt-16">{action}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="row gap-10 muted small" style={{ padding: 22, justifyContent: 'center' }}>
      <svg width="16" height="16" viewBox="0 0 24 24" className="spin" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" fill="none" opacity="0.22" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </svg>
      {label || 'Loading'}
    </div>
  );
}

export function LoadingCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card card-pad">
      <div className="skeleton" style={{ height: 14, width: '38%', marginBottom: 14 }} />
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 11, width: `${90 - i * 12}%`, marginBottom: 9 }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ modal */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  // Portal keeps the dialog out of any ancestor that could trap a fixed element
  // (transforms, animations, filters) — without it the sheet can land off-screen.
  return createPortal(
    <div className="overlay overlay-center" onClick={onClose} role="dialog" aria-modal="true">
      <div className={`modal ${wide ? 'modal-lg' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3 style={{ fontSize: 19 }}>{title}</h3>
            {subtitle && <div className="small muted mt-4">{subtitle}</div>}
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3 style={{ fontSize: 18 }}>{title}</h3>
            {subtitle && <div className="small muted mt-4">{subtitle}</div>}
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ toast */
type Toast = { id: number; message: string; tone?: 'ok' | 'danger' | 'info' | 'warn' };
const ToastCtx = createContext<{ push: (message: string, tone?: Toast['tone']) => void }>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const counter = useRef(0);
  const push = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = ++counter.current;
    setItems((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 5200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'ok' ? 'toast-ok' : t.tone === 'danger' ? 'toast-danger' : ''}`}>
            <Icon name={t.tone === 'ok' ? 'check' : t.tone === 'danger' ? 'alert' : 'info'} size={15} />
            <span className="grow">{t.message}</span>
            <button onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))} aria-label="Dismiss">
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

/* ----------------------------------------------------------------- charts */
export function BarChart({
  data,
  height = 170,
  valueFormat = (v: number) => String(v),
  accent = 'var(--forest)',
  highlightIndex,
}: {
  data: { label: string; value: number; color?: string; hint?: string }[];
  height?: number;
  valueFormat?: (v: number) => string;
  accent?: string;
  highlightIndex?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const barW = 100 / Math.max(data.length, 1);
  return (
    <div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="chart" style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2="100" y1={height - 24 - (height - 40) * f} y2={height - 24 - (height - 40) * f} className="grid-line" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = ((height - 40) * d.value) / max;
          const x = i * barW + barW * 0.18;
          const w = barW * 0.64;
          return (
            <g key={d.label}>
              <rect
                x={x}
                y={height - 24 - h}
                width={w}
                height={Math.max(0, h)}
                rx="0.7"
                fill={d.color || accent}
                className="bar-fill"
                opacity={highlightIndex === undefined || highlightIndex === i ? 1 : 0.45}
              >
                <title>{`${d.label}: ${valueFormat(d.value)}${d.hint ? ` — ${d.hint}` : ''}`}</title>
              </rect>
            </g>
          );
        })}
        <line x1="0" x2="100" y1={height - 24} y2={height - 24} className="axis-line" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="row" style={{ gap: 0 }}>
        {data.map((d) => (
          <div key={d.label} style={{ width: `${barW}%`, textAlign: 'center', fontSize: 10.5, color: 'var(--muted)', lineHeight: 1.25 }}>
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export function StackedBar({
  segments,
  height = 12,
}: {
  segments: { label: string; value: number; color: string }[];
  height?: number;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0) || 1;
  return (
    <div>
      <div className="row" style={{ height, borderRadius: 999, overflow: 'hidden', background: 'var(--line-soft)' }}>
        {segments.map((s) => (
          <div
            key={s.label}
            title={`${s.label}: ${s.value}`}
            style={{ width: `${(s.value / total) * 100}%`, background: s.color, height: '100%' }}
          />
        ))}
      </div>
      <div className="legend mt-8">
        {segments.map((s) => (
          <span key={s.label}>
            <i style={{ background: s.color }} />
            {s.label} <span className="num strong">{s.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Gauge({
  value,
  label,
  sublabel,
  size = 132,
  color = 'var(--forest)',
}: {
  value: number;
  label: string;
  sublabel?: string;
  size?: number;
  color?: string;
}) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg viewBox="0 0 128 128" width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--line-soft)" strokeWidth="9" />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (clamped / 100) * c}
          style={{ transition: 'stroke-dashoffset 600ms ease' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', textAlign: 'center' }}>
        <div className="serif" style={{ fontSize: 26, lineHeight: 1 }}>{label}</div>
        {sublabel && <div className="tiny muted mt-4">{sublabel}</div>}
      </div>
    </div>
  );
}

export function Sparkline({ points, color = 'var(--forest)', height = 34 }: { points: number[]; color?: string; height?: number }) {
  if (!points.length) return null;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const path = points
    .map((p, i) => {
      const x = (i / Math.max(points.length - 1, 1)) * 100;
      const y = height - ((p - min) / range) * (height - 4) - 2;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ width: '100%', height }}>
      <path d={path} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------- misc */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="row between" style={{ padding: '7px 0', borderBottom: '1px dashed var(--line-soft)' }}>
      <span className="small muted">{label}</span>
      <span className="small strong num">{value}</span>
    </div>
  );
}

export function CapabilityTag({ state }: { state: string }) {
  if (state === 'working') return <span className="tag tag-work">Working</span>;
  if (state === 'simulated') return <span className="tag tag-sim">Simulated</span>;
  return <span className="tag tag-plan">Planned</span>;
}

export function SectionTitle({ title, action, sub }: { title: string; action?: ReactNode; sub?: string }) {
  return (
    <div className="section-head">
      <div>
        <h2>{title}</h2>
        {sub && <div className="small muted mt-4">{sub}</div>}
      </div>
      {action}
    </div>
  );
}

export function Chip({
  children,
  active = false,
  onClick,
  tone,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  tone?: 'warn' | 'ok' | 'danger';
}) {
  const cls = ['chip', active ? 'chip-on' : '', tone ? `chip-${tone}` : ''].filter(Boolean).join(' ');
  return (
    <button className={cls} onClick={onClick} aria-pressed={active}>
      {children}
    </button>
  );
}
