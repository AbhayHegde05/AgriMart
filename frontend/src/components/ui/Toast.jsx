import { createContext, useContext, useState, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, CheckCircle2, AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { cn } from '../../lib/utils'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const addToast = useCallback((message, type = 'info', options = {}) => {
    const id = Date.now() + Math.random()
    const toast = { id, message, type, ...options }
    setToasts(prev => [...prev, toast])
    if (options.duration !== 0) {
      setTimeout(() => removeToast(id), options.duration || 4500)
    }
    return id
  }, [removeToast])

  const success = useCallback((message, options) => addToast(message, 'success', options), [addToast])
  const error = useCallback((message, options) => addToast(message, 'error', options), [addToast])
  const warning = useCallback((message, options) => addToast(message, 'warning', options), [addToast])
  const info = useCallback((message, options) => addToast(message, 'info', options), [addToast])

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, success, error, warning, info }}>
      {children}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </ToastContext.Provider>
  )
}

function ToastContainer({ toasts, onRemove }) {
  if (toasts.length === 0) return null

  return createPortal(
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 pointer-events-none">
      {toasts.map(t => (
        <Toast key={t.id} toast={t} onRemove={onRemove} />
      ))}
    </div>,
    document.body
  )
}

function Toast({ toast: item, onRemove }) {
  useEffect(() => {
    if (item.duration !== 0) {
      const timer = setTimeout(() => onRemove(item.id), item.duration || 4500)
      return () => clearTimeout(timer)
    }
  }, [item, onRemove])

  const icons = {
    success: <CheckCircle2 className="w-5 h-5 text-status-verified" strokeWidth={1.75} />,
    error: <AlertCircle className="w-5 h-5 text-status-dispute" strokeWidth={1.75} />,
    warning: <AlertTriangle className="w-5 h-5 text-terracotta" strokeWidth={1.75} />,
    info: <Info className="w-5 h-5 text-canopy" strokeWidth={1.75} />,
  }

  const styles = {
    success: 'bg-surface border-status-verified/30',
    error: 'bg-surface border-status-dispute/30',
    warning: 'bg-surface border-terracotta/30',
    info: 'bg-surface border-hairline',
  }

  return (
    <div
      className={cn(
        'flex items-start gap-3 p-4 rounded-xl border shadow-plane-2 min-w-[300px] max-w-md',
        'pointer-events-auto animate-reveal',
        styles[item.type] || styles.info
      )}
      role="alert"
    >
      <div className="flex-shrink-0 mt-0.5">{icons[item.type] || icons.info}</div>
      <div className="flex-1 min-w-0">
        {item.title && <p className="font-semibold text-loam text-sm">{item.title}</p>}
        <p className="text-sm text-loam mt-0.5">{item.message}</p>
        {item.action && (
          <button
            onClick={() => { item.action(); onRemove(item.id) }}
            className="mt-2 text-xs font-semibold text-canopy hover:underline"
          >
            {item.actionLabel}
          </button>
        )}
      </div>
      <button
        onClick={() => onRemove(item.id)}
        className="flex-shrink-0 p-1 text-muted hover:text-loam rounded-lg hover:bg-oat"
        aria-label="Dismiss"
      >
        <X className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </div>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return context
}

export function toast(message, type = 'info', options = {}) {
  return { message, type, ...options }
}
