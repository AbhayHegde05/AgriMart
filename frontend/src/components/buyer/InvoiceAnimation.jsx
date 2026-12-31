/**
 * InvoiceAnimation — billing-style receipt animation shown after a verified
 * payment. Renders a compact animated receipt that counts up to the total,
 * ticks each line item, and shows a DEMO badge when is_test is true.
 *
 * Usage:
 *   <InvoiceAnimation invoice={normalizedInvoice} onDone={() => ...} />
 *
 * Props:
 *   invoice   — normalizeInvoice() output (required)
 *   onDone    — called once the animation finishes (optional)
 *   className — extra CSS classes on the root (optional)
 */
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Receipt } from 'lucide-react'
import { formatMoney } from '../../lib/invoiceFormat'

const TICK_MS = 320   // delay per line item tick
const COUNT_MS = 900  // total amount counter duration

function useCountUp(target, durationMs, run) {
  const [value, setValue] = useState(0)
  const rafRef = useRef(null)

  useEffect(() => {
    if (!run || !target) return
    const start = performance.now()
    const step = (now) => {
      const elapsed = now - start
      const progress = Math.min(elapsed / durationMs, 1)
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3)
      setValue(Math.round(target * eased * 100) / 100)
      if (progress < 1) rafRef.current = requestAnimationFrame(step)
      else setValue(target)
    }
    rafRef.current = requestAnimationFrame(step)
    return () => rafRef.current && cancelAnimationFrame(rafRef.current)
  }, [run, target, durationMs])

  return value
}

export default function InvoiceAnimation({ invoice, onDone, className = '' }) {
  const [tickedItems, setTickedItems] = useState([])
  const [phase, setPhase] = useState('idle') // idle | ticking | counting | done
  const doneCalledRef = useRef(false)

  const items = invoice?.line_items ?? []
  const total = invoice?.total ?? 0
  const isDemo = invoice?.is_test ?? false

  const displayAmount = useCountUp(total, COUNT_MS, phase === 'counting' || phase === 'done')

  // Kick off the animation sequence on mount
  useEffect(() => {
    if (!invoice) return
    setPhase('ticking')
    setTickedItems([])

    let idx = 0
    const tickNext = () => {
      if (idx >= items.length) {
        setPhase('counting')
        setTimeout(() => {
          setPhase('done')
          if (!doneCalledRef.current) {
            doneCalledRef.current = true
            onDone?.()
          }
        }, COUNT_MS + 200)
        return
      }
      setTickedItems(prev => [...prev, idx])
      idx++
      setTimeout(tickNext, TICK_MS)
    }
    // Small initial delay so the component is painted before animation starts
    const timer = setTimeout(tickNext, 120)
    return () => clearTimeout(timer)
  }, [invoice]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!invoice) return null

  return (
    <div className={`relative bg-surface border border-hairline rounded-2xl shadow-plane-2 overflow-hidden ${className}`}>
      {/* Demo banner */}
      {isDemo && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-bold tracking-widest uppercase">
            DEMO
          </span>
          <span className="text-[11px] text-amber-700 font-medium">
            Test mode — no real payment captured
          </span>
        </div>
      )}

      {/* Header */}
      <div className="px-5 py-4 bg-oat border-b border-hairline flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-canopy/10 border border-canopy/20 flex items-center justify-center">
          <Receipt className="w-4.5 h-4.5 text-canopy" strokeWidth={1.75} />
        </div>
        <div>
          <p className="text-xs font-semibold text-canopy uppercase tracking-wider">
            {isDemo ? 'Demo Invoice' : 'Invoice'}
          </p>
          <p className="font-mono text-xs text-muted">{invoice.invoice_number}</p>
        </div>
        {phase === 'done' && (
          <CheckCircle2
            className="w-5 h-5 text-status-verified ml-auto animate-[scale-in_0.25s_ease-out]"
            strokeWidth={1.75}
          />
        )}
      </div>

      {/* Line items */}
      <div className="px-5 py-3 space-y-2">
        {items.map((item, idx) => {
          const ticked = tickedItems.includes(idx)
          return (
            <div
              key={idx}
              className={`flex items-center justify-between gap-3 transition-all duration-300 ${
                ticked ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className={`w-3.5 h-3.5 rounded-full border-2 flex-shrink-0 transition-colors duration-200 ${
                  ticked ? 'bg-canopy border-canopy' : 'border-hairline'
                }`} />
                <span className="text-xs text-loam truncate">
                  {item.description}
                  <span className="text-muted ml-1">
                    {item.qty} {item.unit} × {formatMoney(item.price, invoice.currency)}
                  </span>
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-loam num-tabular flex-shrink-0">
                {ticked ? formatMoney(item.amount, invoice.currency) : '—'}
              </span>
            </div>
          )
        })}
      </div>

      {/* Total counter */}
      <div className="px-5 py-4 border-t border-hairline bg-oat flex items-center justify-between">
        <span className="text-sm font-semibold text-loam">Total</span>
        <span
          className={`font-mono text-xl font-bold num-tabular transition-colors duration-300 ${
            phase === 'done' ? 'text-canopy' : 'text-loam'
          }`}
        >
          {formatMoney(displayAmount, invoice.currency)}
        </span>
      </div>

      {/* Escrow note */}
      {invoice.payment && (
        <div className="px-5 py-2.5 border-t border-hairline bg-canvas">
          <p className="text-[11px] text-muted">
            Escrow:{' '}
            <span className={`font-medium ${
              invoice.payment.escrow_status === 'Released' ? 'text-status-verified' : 'text-status-escrow'
            }`}>
              {isDemo
                ? `${invoice.payment.escrow_status} (simulated)`
                : invoice.payment.escrow_status}
            </span>
            {invoice.payment.razorpay_payment_id && (
              <span className="text-muted/60 font-mono ml-2">
                · {invoice.payment.razorpay_payment_id.slice(0, 18)}…
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  )
}
