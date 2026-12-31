import {
  Clock,
  CheckCircle2,
  Truck,
  AlertTriangle,
  CircleDot,
  Circle,
  Lock,
  Unlock,
  RotateCcw,
  FolderOpen,
  Package,
  MapPin,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../lib/utils'

export function Badge({ children, variant = 'default', size = 'md', className = '', dot = false, icon }) {
  const variants = {
    default: 'bg-oat text-loam border border-hairline',
    primary: 'bg-canopy-tint text-canopy border border-canopy/15',
    success: 'bg-canopy-tint text-status-verified border border-status-verified/20',
    warning: 'bg-terracotta-tint text-status-escrow border border-terracotta/25',
    danger: 'bg-status-dispute-tint text-status-dispute border border-status-dispute/25',
    info: 'bg-oat text-canopy border border-hairline',
    farmer: 'bg-canopy-tint text-canopy border border-canopy/20',
    outline: 'bg-transparent border border-hairline text-muted',
  }

  const sizes = {
    sm: 'px-2.5 py-0.5 text-xs gap-1',
    md: 'px-3 py-1 text-xs gap-1.5',
    lg: 'px-3.5 py-1.5 text-sm gap-2',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center font-semibold rounded-full',
        variants[variant] || variants.default,
        sizes[size] || sizes.md,
        className
      )}
    >
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full', dot === true ? 'bg-current' : dot)} />}
      {icon && <span className="inline-flex items-center shrink-0">{icon}</span>}
      {children}
    </span>
  )
}

export function StatusBadge({ status, size = 'md' }) {
  const { t } = useTranslation('common')
  const statusConfig = {
    pending: { labelKey: 'status.pending', variant: 'warning', Icon: Clock },
    accepted: { labelKey: 'status.accepted', variant: 'success', Icon: CheckCircle2 },
    dispatched: { labelKey: 'status.dispatched', variant: 'info', Icon: Truck },
    completed: { labelKey: 'status.completed', variant: 'success', Icon: CheckCircle2 },
    disputed: { labelKey: 'status.disputed', variant: 'danger', Icon: AlertTriangle },
    active: { labelKey: 'status.active', variant: 'success', Icon: CircleDot },
    inactive: { labelKey: 'status.inactive', variant: 'default', Icon: Circle },
    locked: { labelKey: 'status.locked', variant: 'warning', Icon: Lock },
    released: { labelKey: 'status.released', variant: 'success', Icon: Unlock },
    refunded: { labelKey: 'status.refunded', variant: 'danger', Icon: RotateCcw },
    open: { labelKey: 'status.open', variant: 'warning', Icon: FolderOpen },
    resolved: { labelKey: 'status.resolved', variant: 'success', Icon: CheckCircle2 },
    verified: { labelKey: 'status.verified', variant: 'success', Icon: CheckCircle2 },
    cancelled: { labelKey: 'status.cancelled', variant: 'default', Icon: Circle },
    fulfilled: { labelKey: 'status.fulfilled', variant: 'success', Icon: CheckCircle2 },
    rejected: { labelKey: 'status.rejected', variant: 'danger', Icon: AlertTriangle },
    'picked up': { labelKey: 'status.pickedUp', variant: 'info', Icon: Package },
    'in transit': { labelKey: 'status.inTransit', variant: 'info', Icon: Truck },
    arrived: { labelKey: 'status.arrived', variant: 'success', Icon: MapPin },
  }

  const key = status?.toLowerCase()
  const config = statusConfig[key] || { label: status, variant: 'default' }
  const IconComp = config.Icon

  return (
    <Badge
      variant={config.variant}
      size={size}
      icon={IconComp ? <IconComp className="w-3.5 h-3.5" strokeWidth={1.75} /> : null}
    >
      {config.labelKey ? t(config.labelKey) : config.label}
    </Badge>
  )
}

export function GradeBadge({ grade, size = 'md' }) {
  const { t } = useTranslation('common')
  const variants = { A: 'success', B: 'warning', C: 'danger' }
  return (
    <Badge variant={variants[grade] || 'default'} size={size}>
      {t('grade', { grade })}
    </Badge>
  )
}
