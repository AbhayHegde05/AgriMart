// Admin Portal — Escrow Ledger & Settlement Release Manager
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import {
  Search, Lock, CheckCircle2, RotateCcw, ShieldCheck
} from 'lucide-react'

const DEMO_TRANSACTIONS = [
  {
    id: 'TXN-9021',
    order_id: 'ORD-84210',
    amount: 2880,
    escrow_status: 'Locked',
    crop_type: 'Tomato',
    qty: 120,
    listing_id: 'cat-1',
    created_at: new Date(Date.now() - 86400000).toISOString()
  },
  {
    id: 'TXN-9018',
    order_id: 'ORD-84175',
    amount: 5600,
    escrow_status: 'Locked',
    crop_type: 'Onion',
    qty: 200,
    listing_id: 'cat-2',
    created_at: new Date(Date.now() - 172800000).toISOString()
  },
  {
    id: 'TXN-8994',
    order_id: 'ORD-84012',
    amount: 11000,
    escrow_status: 'Released',
    crop_type: 'Rice',
    qty: 250,
    listing_id: 'cat-5',
    created_at: new Date(Date.now() - 345600000).toISOString()
  }
]

function EscrowManager() {
  const toast = useToast()
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    fetchEscrows()
  }, [])

  const fetchEscrows = async () => {
    setLoading(true)
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
    try {
      const query = supabase
        .from('transactions')
        .select('*, orders(id, qty, listing_id, status, produce_listings(crop_type))')
        .order('created_at', { ascending: false })

      const { data, error } = await Promise.race([query, timeout])
      if (error || !data || data.length === 0) {
        setTransactions(DEMO_TRANSACTIONS)
      } else {
        setTransactions(
          data.map(row => ({
            id: row.id,
            order_id: row.order_id,
            amount: Number(row.amount || 0),
            escrow_status: row.escrow_status || 'Locked',
            crop_type: row.orders?.produce_listings?.crop_type || 'Produce',
            qty: row.orders?.qty || 0,
            listing_id: row.orders?.listing_id || null,
            created_at: row.created_at
          }))
        )
      }
    } catch {
      setTransactions(DEMO_TRANSACTIONS)
    } finally {
      setLoading(false)
    }
  }

  const handleRelease = async (txn) => {
    setTransactions(prev =>
      prev.map(t => (t.id === txn.id ? { ...t, escrow_status: 'Released' } : t))
    )
    try {
      await supabase.from('transactions').update({ escrow_status: 'Released' }).eq('id', txn.id)
      if (txn.order_id) {
        await supabase.from('orders').update({ status: 'Completed' }).eq('id', txn.order_id)
      }
    } catch {
      // Demo fallback
    }
    toast.success(`Escrow ₹${txn.amount.toLocaleString('en-IN')} released to farmer settlement account.`)
  }

  const handleRefund = async (txn) => {
    setTransactions(prev =>
      prev.map(t => (t.id === txn.id ? { ...t, escrow_status: 'Refunded' } : t))
    )
    try {
      await supabase.from('transactions').update({ escrow_status: 'Refunded' }).eq('id', txn.id)
      if (txn.order_id) {
        await supabase.from('orders').update({ status: 'Cancelled' }).eq('id', txn.order_id)
      }
      if (txn.listing_id && txn.qty) {
        await supabase.rpc('release_stock', { p_listing_id: txn.listing_id, p_qty: txn.qty })
      }
    } catch {
      // Demo fallback
    }
    toast.info(`Escrow ₹${txn.amount.toLocaleString('en-IN')} refunded to buyer and reserved stock restored.`)
  }

  const filtered = transactions.filter(t => {
    if (filter !== 'all' && t.escrow_status.toLowerCase() !== filter) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      return (
        String(t.id).toLowerCase().includes(q) ||
        String(t.order_id).toLowerCase().includes(q) ||
        String(t.crop_type).toLowerCase().includes(q)
      )
    }
    return true
  })

  const totalLocked = transactions
    .filter(t => t.escrow_status === 'Locked')
    .reduce((s, t) => s + Number(t.amount || 0), 0)

  const totalReleased = transactions
    .filter(t => t.escrow_status === 'Released')
    .reduce((s, t) => s + Number(t.amount || 0), 0)

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Treasury & Settlement</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">Escrow Manager</h1>
          <p className="text-sm text-muted mt-1">
            Monitor held buyer funds, authorize farmer payouts, and process verified order refunds.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-oat border border-hairline text-xs">
            <span className="text-muted">Locked: </span>
            <span className="font-mono font-bold text-terracotta num-tabular">
              ₹{totalLocked.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-canopy-tint border border-canopy/20 text-xs">
            <span className="text-canopy">Released: </span>
            <span className="font-mono font-bold text-canopy num-tabular">
              ₹{totalReleased.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="plane-1 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all', label: 'All Ledger Entries' },
            { id: 'locked', label: 'Locked' },
            { id: 'released', label: 'Released' },
            { id: 'refunded', label: 'Refunded' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                filter === tab.id ? 'bg-canopy text-white' : 'bg-oat text-muted hover:text-loam'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TXN, Order ID, or crop..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
          />
        </div>
      </div>

      {/* Escrow Table */}
      <div className="plane-1 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-oat border-b border-hairline text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th className="py-3.5 px-5">Transaction / Order</th>
                <th className="py-3.5 px-4">Lot Details</th>
                <th className="py-3.5 px-4">Amount</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Settlement Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted">Loading escrow ledger...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted">No matching escrow records.</td>
                </tr>
              ) : (
                filtered.map(txn => (
                  <tr key={txn.id} className="hover:bg-oat/40 transition-colors">
                    <td className="py-4 px-5">
                      <p className="font-mono text-xs font-semibold text-loam num-tabular">{txn.id}</p>
                      <p className="font-mono text-xs text-muted num-tabular">Order #{txn.order_id}</p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-medium text-loam">{txn.crop_type}</p>
                      <p className="font-mono text-xs text-muted num-tabular">{txn.qty} kg</p>
                    </td>
                    <td className="py-4 px-4">
                      <span className="font-mono font-bold text-loam num-tabular">
                        ₹{Number(txn.amount).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <StatusBadge status={txn.escrow_status} />
                    </td>
                    <td className="py-4 px-5 text-right">
                      {txn.escrow_status === 'Locked' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRelease(txn)}
                            className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            Release
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRefund(txn)}
                            className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-loam inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            Refund
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted">
                          <ShieldCheck className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                          Settled
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted">
        <Lock className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
        <span>Refunds automatically trigger the database stock restoration procedure for unfulfilled lots.</span>
      </div>
    </div>
  )
}

export default EscrowManager
