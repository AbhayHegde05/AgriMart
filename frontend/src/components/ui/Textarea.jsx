import { forwardRef } from 'react'
import { AlertCircle } from 'lucide-react'
import { cn } from '../../lib/utils'

const Textarea = forwardRef(({
  label,
  error,
  helperText,
  className = '',
  fullWidth = true,
  rows = 4,
  resize = 'vertical',
  ...props
}, ref) => {
  const id = props.id || props.name || `textarea-${Math.random().toString(36).substring(7)}`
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
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        style={{ resize }}
        className={cn(
          'w-full rounded-xl border transition-all duration-150 ease-tactile',
          'bg-surface text-loam text-sm placeholder:text-muted/70',
          'focus:outline-none focus:ring-2 focus:ring-canopy focus:border-transparent',
          'disabled:bg-oat disabled:text-muted disabled:cursor-not-allowed',
          'p-3.5',
          error
            ? 'border-status-dispute focus:ring-status-dispute'
            : 'border-hairline hover:border-muted/50',
          className
        )}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? errorId : helperText ? helperId : undefined}
        {...props}
      />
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

Textarea.displayName = 'Textarea'
export { Textarea }
