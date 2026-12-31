import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, AlertCircle } from 'lucide-react'
import { cn } from '../../lib/utils'

const Select = forwardRef(({
  label,
  error,
  helperText,
  options = [],
  placeholder,
  className = '',
  fullWidth = true,
  searchable = false,
  ...props
}, ref) => {
  const { t } = useTranslation('common')
  const placeholderText = placeholder ?? t('select.placeholder')
  const id = props.id || props.name || `select-${Math.random().toString(36).substring(7)}`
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
        <select
          ref={ref}
          id={id}
          className={cn(
            'w-full rounded-xl border transition-all duration-150 ease-tactile appearance-none',
            'bg-surface text-loam text-sm',
            'focus:outline-none focus:ring-2 focus:ring-canopy focus:border-transparent',
            'disabled:bg-oat disabled:text-muted disabled:cursor-not-allowed',
            'pl-4 pr-10 py-2.5',
            error
              ? 'border-status-dispute focus:ring-status-dispute'
              : 'border-hairline hover:border-muted/50',
            className
          )}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          {...props}
        >
          <option value="" disabled>{placeholderText}</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-muted">
          <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
        </div>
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

Select.displayName = 'Select'
export { Select }
