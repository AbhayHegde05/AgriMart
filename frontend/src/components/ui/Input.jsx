import { forwardRef } from 'react'
import { AlertCircle } from 'lucide-react'
import { cn } from '../../lib/utils'

const Input = forwardRef(({
  label,
  error,
  helperText,
  leftIcon,
  rightIcon,
  className = '',
  fullWidth = true,
  ...props
}, ref) => {
  const id = props.id || props.name || `input-${Math.random().toString(36).substring(7)}`
  const errorId = `${id}-error`
  const helperId = `${id}-helper`

  return (
    <div className={cn(fullWidth && 'w-full')}>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-loam mb-1.5">
          {label}
          {props.required && <span className="text-status-dispute ml-1" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            {leftIcon}
          </div>
        )}
        <input
          ref={ref}
          id={id}
          className={cn(
            'w-full rounded-xl border transition-all duration-150 ease-tactile',
            'bg-surface text-loam placeholder:text-muted/70',
            'focus:outline-none focus:ring-2 focus:ring-canopy focus:border-transparent',
            'disabled:bg-oat disabled:text-muted disabled:cursor-not-allowed',
            leftIcon ? 'pl-10' : 'pl-4',
            rightIcon ? 'pr-10' : 'pr-4',
            'py-2.5 text-sm',
            error
              ? 'border-status-dispute focus:ring-status-dispute'
              : 'border-hairline hover:border-muted/50',
            className
          )}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          {...props}
        />
        {rightIcon && (
          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-muted">
            {rightIcon}
          </div>
        )}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-xs text-status-dispute flex items-center gap-1" role="alert">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      )}
      {helperText && !error && (
        <p id={helperId} className="mt-1.5 text-xs text-muted">{helperText}</p>
      )}
    </div>
  )
})

Input.displayName = 'Input'
export { Input }
