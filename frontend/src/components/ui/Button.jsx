import { forwardRef } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'

const Button = forwardRef(({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  disabled = false,
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  type = 'button',
  ...props
}, ref) => {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold rounded-xl transition-all duration-200 ease-tactile focus:outline-none focus:ring-2 focus:ring-canopy focus:ring-offset-2 focus:ring-offset-canvas disabled:opacity-50 disabled:cursor-not-allowed'

  const variants = {
    primary: 'bg-canopy text-accent-ink hover:bg-canopy-hover shadow-plane-1 hover:-translate-y-0.5',
    secondary: 'bg-surface text-loam border border-hairline hover:bg-oat',
    outline: 'bg-transparent text-canopy border border-canopy hover:bg-canopy-tint',
    ghost: 'bg-transparent text-muted hover:bg-oat hover:text-loam',
    danger: 'bg-status-dispute text-accent-ink hover:opacity-90 shadow-plane-1',
    success: 'bg-status-verified text-accent-ink hover:bg-canopy shadow-plane-1',
    farmer: 'bg-canopy text-accent-ink hover:bg-canopy-hover shadow-plane-1',
    amber: 'bg-terracotta text-accent-ink hover:bg-terracotta-hover shadow-plane-1',
  }

  const sizes = {
    sm: 'px-3 py-1.5 text-sm gap-1.5',
    md: 'px-4 py-2.5 text-sm gap-2',
    lg: 'px-6 py-3 text-base gap-2',
    xl: 'px-7 py-3.5 text-base gap-2.5',
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(baseStyles, variants[variant] || variants.primary, sizes[size], fullWidth && 'w-full', className)}
      {...props}
    >
      {loading ? (
        <Loader2 className="animate-spin w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <>
          {leftIcon && <span aria-hidden="true">{leftIcon}</span>}
          {children}
          {rightIcon && <span aria-hidden="true">{rightIcon}</span>}
        </>
      )}
    </button>
  )
})

Button.displayName = 'Button'
export { Button }
