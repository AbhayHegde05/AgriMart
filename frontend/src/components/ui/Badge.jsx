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
import { cn } from '../../lib/utils'

export function Badge({ children, variant = 'default', size = 'md', className = '', dot = false, icon }) {
  const variants = {
    default: 'bg-oat text-loam border border-hairline',
    primary: 'bg-canopy-tint text-canopy border border-canopy/15',
    success: 'bg-canopy-tint text-status-verified border border-status-verified/20',
    warning: 'bg-terracotta-tint text-status-escrow border border-terracotta/25',
    danger: 'bg-red-50 text-status-dispute border border-red-200',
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
  const statusConfig = {
    pending: { label: 'Pending', variant: 'warning', Icon: Clock },
    accepted: { label: 'Accepted', variant: 'success', Icon: CheckCircle2 },
    dispatched: { label: 'Dispatched', variant: 'info', Icon: Truck },
    completed: { label: 'Completed', variant: 'success', Icon: CheckCircle2 },
    disputed: { label: 'Disputed', variant: 'danger', Icon: AlertTriangle },
    active: { label: 'Active', variant: 'success', Icon: CircleDot },
    inactive: { label: 'Inactive', variant: 'default', Icon: Circle },
    locked: { label: 'Locked', variant: 'warning', Icon: Lock },
    released: { label: 'Released', variant: 'success', Icon: Unlock },
    refunded: { label: 'Refunded', variant: 'danger', Icon: RotateCcw },
    open: { label: 'Open', variant: 'warning', Icon: FolderOpen },
    resolved: { label: 'Resolved', variant: 'success', Icon: CheckCircle2 },
    'picked up': { label: 'Picked Up', variant: 'info', Icon: Package },
    'in transit': { label: 'In Transit', variant: 'info', Icon: Truck },
    arrived: { label: 'Arrived', variant: 'success', Icon: MapPin },
  }

  const config = statusConfig[status?.toLowerCase()] || { label: status, variant: 'default' }
  const IconComp = config.Icon

  return (
    <Badge
      variant={config.variant}
      size={size}
      icon={IconComp ? <IconComp className="w-3.5 h-3.5" strokeWidth={1.75} /> : null}
    >
      {config.label}
    </Badge>
  )
}

export function GradeBadge({ grade, size = 'md' }) {
  const variants = { A: 'success', B: 'warning', C: 'danger' }
  return (
    <Badge variant={variants[grade] || 'default'} size={size}>
      Grade {grade}
    </Badge>
  )
}
