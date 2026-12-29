import { cn } from '../../lib/utils'

export function Card({
  children,
  className = '',
  variant = 'default',
  padding = 'lg',
  interactive = false,
  ...props
}) {
  const variants = {
    default: 'bg-surface border border-hairline shadow-plane-1',
    elevated: 'bg-surface border border-hairline shadow-plane-2',
    outlined: 'bg-surface border border-hairline',
    oat: 'bg-oat border border-hairline',
    farmer: 'bg-surface border border-hairline shadow-plane-1',
    admin: 'bg-surface border border-hairline shadow-plane-1',
  }

  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
    xl: 'p-8',
  }

  return (
    <div
      className={cn(
        'rounded-2xl transition-all duration-200 ease-tactile',
        variants[variant] || variants.default,
        interactive && 'plane-interactive',
        paddings[padding] ?? paddings.lg,
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ children, className = '', action, title, description }) {
  return (
    <div className={cn('flex items-start justify-between mb-4', className)}>
      <div>
        {title && <h3 className="text-lg font-semibold text-loam">{title}</h3>}
        {description && <p className="text-sm text-muted mt-0.5">{description}</p>}
        {children}
      </div>
      {action && <div className="flex-shrink-0 ml-4">{action}</div>}
    </div>
  )
}

export function CardContent({ children, className = '' }) {
  return <div className={cn(className)}>{children}</div>
}

export function CardFooter({ children, className = '' }) {
  return (
    <div className={cn('flex items-center justify-end gap-3 mt-6 pt-4 border-t border-hairline', className)}>
      {children}
    </div>
  )
}
