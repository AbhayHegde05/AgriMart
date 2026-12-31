// Admin Portal — Escrow Ledger & Settlement Release Manager
// Ledger rows and settlements go through the FastAPI admin router
// (GET /admin/escrow, POST /admin/escrow/{id}/release|refund).
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import { translateCrop, formatLocalizedNumber } from '../../lib/i18nData'
import { fetchAdminEscrow, releaseEscrow, refundEscrow } from '../../lib/adminApi'
import {
  Search, Lock, CheckCircle2, RotateCcw, ShieldCheck, Clock, Truck
} from 'lucide-react'

function formatTs(iso) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function AutoReleaseCell({ dispatched_at, auto_release_at }) {
  if (!dispatched_at) return <span className="text-muted text-xs">—</span>
  const now = Date.now()
  const releaseMs = auto_release_at ? new Date(auto_release_at).getTime() : null
  const overdue = releaseMs !== null && releaseMs <= now
  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1 text-xs text-muted">
        <Truck className="w-3 h-3 shrink-0" strokeWidth={1.75} />
        <span className="font-mono">{formatTs(dispatched_at)}</span>
      </div>
      {auto_release_at && (
        <div className={`flex items-center gap-1 text-xs font-medium ${overdue ? 'text-status-dispute' : 'text-canopy'}`}>
          <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
          <span className="font-mono">{formatTs(auto_release_at)}</span>
          {overdue && <span className="text-[10px] font-semibold uppercase tracking-wide">(due)</span>}
        </div>
      )}
    </div>
  )
}

function EscrowManager() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [actingId, setActingId] = useState(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    fetchEscrows()
  }, [])

  const fetchEscrows = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const rows = await fetchAdminEscrow()
      setTransactions(Array.isArray(rows) ? rows : [])
    } catch {
      setTransactions([])
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const handleRelease = async (txn) => {
    setActingId(txn.id)
    try {
      await releaseEscrow(txn.id)
      setTransactions(prev =>
        prev.map(t => (t.id === txn.id ? { ...t, escrow_status: 'Released', order_status: 'Completed' } : t))
      )
      toast.success(t('escrow.releaseToast', { amount: formatLocalizedNumber(txn.amount, i18n.language) }))
    } catch {
      toast.error(t('escrow.actionFailed'))
      await fetchEscrows()
    } finally {
      setActingId(null)
    }
  }

  const handleRefund = async (txn) => {
    setActingId(txn.id)
    try {
      await refundEscrow(txn.id)
      setTransactions(prev =>
        prev.map(t => (t.id === txn.id ? { ...t, escrow_status: 'Refunded', order_status: 'Cancelled' } : t))
      )
      toast.info(t('escrow.refundToast', { amount: formatLocalizedNumber(txn.amount, i18n.language) }))
    } catch {
      toast.error(t('escrow.actionFailed'))
      await fetchEscrows()
    } finally {
      setActingId(null)
    }
  }

  const handleExportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`
    const content = [
      ['transaction_id', 'order_id', 'crop_type', 'quantity_kg', 'amount_inr', 'escrow_status', 'order_status', 'dispatched_at', 'auto_release_at', 'created_at'].map(esc).join(','),
      ...transactions.map((txn) => [txn.id, txn.order_id, txn.crop_type, txn.qty, txn.amount, txn.escrow_status, txn.order_status, txn.dispatched_at ?? '', txn.auto_release_at ?? '', txn.created_at].map(esc).join(',')),
    ].join('\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'agrimart-escrow.csv'
    a.click()
    URL.revokeObjectURL(url)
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
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('escrow.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('escrow.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('escrow.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-oat border border-hairline text-xs">
            <span className="text-muted">{`${t('common:status.locked')}: `}</span>
            <span className="font-mono font-bold text-terracotta num-tabular">
              ₹{formatLocalizedNumber(totalLocked, i18n.language)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={transactions.length === 0}
            className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam disabled:opacity-50"
          >
            {t('escrow.exportCsv')}
          </button>
          <div className="px-3.5 py-2 rounded-lg bg-canopy-tint border border-canopy/20 text-xs">
            <span className="text-canopy">{`${t('common:status.released')}: `}</span>
            <span className="font-mono font-bold text-canopy num-tabular">
              ₹{formatLocalizedNumber(totalReleased, i18n.language)}
            </span>
          </div>
        </div>
      </div>

      {failed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20 flex items-center justify-between gap-3">
          <p className="text-sm text-status-dispute">{t('escrow.loadError')}</p>
          <button type="button" onClick={fetchEscrows} className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-surface text-xs font-medium text-status-dispute shrink-0">
            {t('common:actions.refresh')}
          </button>
        </div>
      )}

      {/* Filters & Search */}
      <div className="plane-1 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all', label: t('escrow.tabs.all') },
            { id: 'locked', label: t('common:status.locked') },
            { id: 'released', label: t('common:status.released') },
            { id: 'refunded', label: t('common:status.refunded') }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                filter === tab.id ? 'bg-canopy text-accent-ink' : 'bg-oat text-muted hover:text-loam'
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
            placeholder={t('escrow.searchPlaceholder')}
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
                <th className="py-3.5 px-5">{t('escrow.table.transaction')}</th>
                <th className="py-3.5 px-4">{t('escrow.table.lotDetails')}</th>
                <th className="py-3.5 px-4">{t('escrow.table.amount')}</th>
                <th className="py-3.5 px-4">{t('common:layout.status')}</th>
                <th className="py-3.5 px-4 hidden lg:table-cell">{t('escrow.table.dispatchAutoRelease')}</th>
                <th className="py-3.5 px-5 text-right">{t('escrow.table.settlementActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted">{t('escrow.loading')}</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted">{t('escrow.empty')}</td>
                </tr>
              ) : (
                filtered.map(txn => (
                  <tr key={txn.id} className="hover:bg-oat/40 transition-colors">
                    <td className="py-4 px-5">
                      <p className="font-mono text-xs font-semibold text-loam num-tabular">{txn.id}</p>
                      <p className="font-mono text-xs text-muted num-tabular">{t('orderNumber', { id: txn.order_id })}</p>
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-medium text-loam">{translateCrop(td, txn.crop_type)}</p>
                      <p className="font-mono text-xs text-muted num-tabular">{formatLocalizedNumber(txn.qty, i18n.language)} {t('common:units.kg')}</p>
                    </td>
                    <td className="py-4 px-4">
                      <span className="font-mono font-bold text-loam num-tabular">
                        ₹{formatLocalizedNumber(txn.amount, i18n.language)}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <StatusBadge status={txn.escrow_status} />
                    </td>
                    <td className="py-4 px-4 hidden lg:table-cell">
                      <AutoReleaseCell dispatched_at={txn.dispatched_at} auto_release_at={txn.auto_release_at} />
                    </td>
                    <td className="py-4 px-5 text-right">
                      {txn.escrow_status === 'Locked' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRelease(txn)}
                            disabled={actingId === txn.id}
                            className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            {t('escrow.release')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRefund(txn)}
                            disabled={actingId === txn.id}
                            className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-loam inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            {t('escrow.refund')}
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted">
                          <ShieldCheck className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                          {t('escrow.settled')}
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
        <span>{t('escrow.footerNote')}</span>
      </div>
    </div>
  )
}

export default EscrowManager
