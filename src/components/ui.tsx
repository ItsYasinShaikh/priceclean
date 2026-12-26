import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Copy, FileWarning, Info, Tag, TriangleAlert } from 'lucide-react';
import type { IssueKey } from '../types';
import { ISSUE_LABELS } from '../lib/table';

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'border-pine-700 bg-pine-700' : 'border-line-strong bg-[#E7E3D8]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(20,35,29,0.25)] transition-transform duration-150 ease-out ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

const NOTICE_STYLES = {
  info: {
    wrap: 'border-sky-200 border-l-[3px] border-l-sky-600 bg-sky-50 text-sky-900',
    icon: 'text-sky-700',
    Icon: Info,
  },
  warning: {
    wrap: 'border-amber-200 border-l-[3px] border-l-amber-500 bg-amber-50 text-amber-700',
    icon: 'text-amber-700',
    Icon: TriangleAlert,
  },
  error: {
    wrap: 'border-coral-200 border-l-[3px] border-l-coral-500 bg-coral-50 text-coral-700',
    icon: 'text-coral-600',
    Icon: AlertCircle,
  },
  success: {
    wrap: 'border-pine-200 border-l-[3px] border-l-pine-600 bg-pine-50 text-pine-800',
    icon: 'text-pine-700',
    Icon: CheckCircle2,
  },
} as const;

export function Notice({
  tone = 'info',
  children,
  className = '',
  role,
}: {
  tone?: keyof typeof NOTICE_STYLES;
  children: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
}) {
  const style = NOTICE_STYLES[tone];
  const Icon = style.Icon;
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : undefined)}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-[13px] font-medium leading-relaxed ${style.wrap} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.icon}`} aria-hidden="true" />
      <div className="min-w-0 [&_strong]:font-extrabold">{children}</div>
    </div>
  );
}

const ISSUE_STYLES: Record<IssueKey, { chip: string; icon: string; Icon: typeof AlertCircle }> = {
  'bad-price': {
    chip: 'border-coral-200 bg-coral-50 text-coral-700',
    icon: 'text-coral-600',
    Icon: AlertCircle,
  },
  'missing-name': {
    chip: 'border-coral-200 bg-coral-50 text-coral-700',
    icon: 'text-coral-600',
    Icon: FileWarning,
  },
  'missing-sku': {
    chip: 'border-amber-200 bg-amber-50 text-amber-700',
    icon: 'text-amber-700',
    Icon: Tag,
  },
  'duplicate-sku': {
    chip: 'border-amber-300 bg-amber-50 text-amber-700',
    icon: 'text-amber-700',
    Icon: Copy,
  },
};

export function IssueBadges({ issues, max }: { issues: IssueKey[]; max?: number }) {
  if (issues.length === 0) return null;
  const shown = max ? issues.slice(0, max) : issues;
  const hidden = issues.length - shown.length;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {shown.map((issue) => {
        const style = ISSUE_STYLES[issue];
        const Icon = style.Icon;
        return (
          <span
            key={issue}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold leading-none ${style.chip}`}
          >
            <Icon className={`h-3 w-3 shrink-0 ${style.icon}`} aria-hidden="true" />
            {ISSUE_LABELS[issue]}
          </span>
        );
      })}
      {hidden > 0 ? <span className="text-[11px] font-bold text-ink-muted">+{hidden}</span> : null}
    </span>
  );
}

export function StatBar({
  totalRows,
  validRows,
  flaggedRows,
  issueSummary,
  updated,
  updateActive,
  totalCaption,
  validCaption,
  flaggedCaption,
  updatedCaption,
}: {
  totalRows: number;
  validRows: number;
  flaggedRows: number;
  issueSummary: string;
  updated: number;
  updateActive: boolean;
  totalCaption: string;
  validCaption: string;
  flaggedCaption: string;
  updatedCaption: string;
}) {
  const cells: { label: string; value: string; caption: string; tone?: 'warn' | 'good' | 'muted' }[] = [
    { label: 'Total rows', value: totalRows.toLocaleString(), caption: totalCaption },
    { label: 'Valid rows', value: validRows.toLocaleString(), caption: validCaption, tone: 'good' },
    {
      label: 'Flagged issues',
      value: flaggedRows.toLocaleString(),
      caption: flaggedRows > 0 ? issueSummary || flaggedCaption : flaggedCaption,
      tone: flaggedRows > 0 ? 'warn' : undefined,
    },
    {
      label: 'Updated prices',
      value: updateActive ? updated.toLocaleString() : '—',
      caption: updateActive ? updatedCaption : 'Update Mode is off (Step 1)',
      tone: updateActive ? 'good' : 'muted',
    },
  ];

  return (
    <section aria-label="Summary statistics" className="card overflow-hidden">
      <dl className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4">
        {cells.map((cell) => (
          <div key={cell.label} className="bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
            <dt className="text-xs font-bold text-ink-muted">{cell.label}</dt>
            <dd className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <span
                className={`num font-sans text-[26px] font-extrabold leading-none tracking-[-0.02em] sm:text-[28px] ${
                  cell.tone === 'warn'
                    ? 'text-amber-700'
                    : cell.tone === 'muted'
                      ? 'text-ink-muted'
                      : 'text-ink'
                }`}
              >
                {cell.value}
              </span>
              <span className="text-[11.5px] font-semibold leading-snug text-ink-muted">{cell.caption}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SectionHeading({
  step,
  title,
  description,
  right,
}: {
  step?: string;
  title: string;
  description?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {step ? <p className="eyebrow">{step}</p> : null}
        <h2 className="mt-1 font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[28px]">
          {title}
        </h2>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">{description}</p> : null}
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}
