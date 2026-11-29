import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { ArrowLeft, ShieldCheck, AlertTriangle, ShieldAlert, type LucideIcon } from 'lucide-react'
import type { RiskLevel } from '../engine/detect'

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-teal text-white hover:bg-teal-dark shadow-card',
  secondary: 'bg-surface text-ink border border-line hover:border-teal/40 hover:bg-teal-soft/50',
  ghost: 'text-teal hover:bg-teal-soft',
  danger: 'bg-danger-ink text-white hover:bg-[#741611] shadow-card',
}

export function Button({
  variant = 'primary', icon: Icon, size = 'md', className, children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: LucideIcon; size?: 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex min-w-0 items-center justify-center gap-3 rounded-2xl text-center font-semibold leading-tight transition-colors [overflow-wrap:break-word]',
        'disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]',
        size === 'lg' ? 'min-h-[4.5rem] px-7 text-xl' : 'min-h-[3.5rem] px-5 text-base',
        VARIANTS[variant], className,
      )}
    >
      {Icon && <Icon aria-hidden className={size === 'lg' ? 'size-7' : 'size-5'} strokeWidth={2.2} />}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx('inline-flex size-12 shrink-0 items-center justify-center rounded-full text-ink hover:bg-ink/5 transition-colors', className)}
    >
      <Icon aria-hidden className="size-6" />
    </button>
  )
}

export function Card({ children, className, as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' }) {
  return <Tag className={cx('rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6', className)}>{children}</Tag>
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-10 place-items-center rounded-xl bg-teal text-white">
        <ShieldCheck aria-hidden className="size-6" strokeWidth={2.2} />
      </span>
      {!compact && <span className="text-xl font-bold tracking-tight">ClearCall</span>}
    </div>
  )
}

/** Shared page shell: header with optional back button, content area, and optional sticky footer. */
export function Screen({
  title, onBack, backLabel, right, children, footer,
}: { title?: string; onBack?: () => void; backLabel?: string; right?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[var(--app-h)] w-full max-w-xl flex-col">
      <header className="flex min-h-16 items-center gap-2 px-4 pt-3 sm:px-6">
        {onBack ? <IconButton icon={ArrowLeft} label={backLabel ?? 'Back'} onClick={onBack} className="-ml-2" /> : <Logo />}
        {title && <h1 className="min-w-0 flex-1 text-xl font-bold leading-tight [overflow-wrap:break-word]">{title}</h1>}
        {!title && <div className="flex-1" />}
        {right}
      </header>
      <main className="cc-enter flex flex-1 flex-col gap-5 px-4 pb-6 pt-2 sm:px-6">{children}</main>
      {footer && (
        <div className="sticky bottom-0 border-t border-line bg-canvas/95 px-4 py-4 backdrop-blur sm:px-6">{footer}</div>
      )}
    </div>
  )
}

export function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string; sample?: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-3 text-lg font-semibold">{label}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(6.5rem, 1fr))` }}>
        {options.map((o) => {
          const active = o.value === value
          return (
            <label
              key={o.value}
              className={cx(
                'flex min-h-[3.5rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 px-3 py-2 text-center font-medium transition-colors',
                'has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal',
                active ? 'border-teal bg-teal-soft text-teal-dark' : 'border-line bg-surface hover:border-teal/40',
              )}
            >
              <input type="radio" className="sr-only" checked={active} onChange={() => onChange(o.value)} name={label} />
              {o.sample}
              <span>{o.label}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

const RISK_STYLE: Record<RiskLevel, { cls: string; icon: LucideIcon }> = {
  none: { cls: 'bg-teal-soft text-teal-dark border-teal/20', icon: ShieldCheck },
  caution: { cls: 'bg-amber-soft text-amber-ink border-amber-line', icon: AlertTriangle },
  high: { cls: 'bg-danger-soft text-danger-ink border-danger-line', icon: ShieldAlert },
}

/** Risk indicator: always colour + icon + text. */
export function RiskBadge({ risk, label, large }: { risk: RiskLevel; label: string; large?: boolean }) {
  const { cls, icon: Icon } = RISK_STYLE[risk]
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full border font-semibold leading-tight', large ? 'px-4 py-2 text-lg' : 'px-3 py-1 text-sm', cls)}>
      <Icon aria-hidden className={large ? 'size-6' : 'size-4'} strokeWidth={2.4} />
      {label}
    </span>
  )
}

export function TextField({ label, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-medium">{label}</span>
      <input
        {...rest}
        className="min-h-[3.5rem] w-full rounded-2xl border-2 border-line bg-surface px-4 text-base outline-none focus:border-teal focus-visible:outline-none"
      />
    </label>
  )
}

/** Animated voice level bars. */
export function VoiceBars({ active, tone = 'teal' }: { active: boolean; tone?: 'teal' | 'danger' }) {
  return (
    <span aria-hidden className="flex h-6 items-center gap-1">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cx('w-1.5 rounded-full', tone === 'teal' ? 'bg-teal' : 'bg-danger-ink', active ? 'cc-bar h-6' : 'h-2 opacity-40')}
          style={{ animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  )
}
