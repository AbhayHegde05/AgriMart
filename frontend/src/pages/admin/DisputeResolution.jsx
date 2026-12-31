// Admin Portal — Order Dispute Resolution Desk
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge, Modal } from '../../components/ui'
import {
  translateCrop,
  toDataKey,
  formatLocalizedNumber,
} from '../../lib/i18nData'
import {
  Scale, Eye, CheckCircle2, RotateCcw, FileText, AlertCircle
} from 'lucide-react'

const generateMockDisputes = () => [
  {
    id: 'DSP-401',
    order_id: 'ORD-84102',
    status: 'Open',
    reason: 'Grade mismatch on crate arrival — 15% bruised produce reported at Bengaluru hub.',
    amount: 4200,
    crop_type: 'Tomato',
    raised_by: 'Sahyadri Fresh Mart (Buyer)',
    evidence_urls: ['crate-inspection-01.jpg', 'weighbridge-slip.pdf'],
    created_at: new Date(Date.now() - 3600000 * 14).toISOString()
  },
  {
    id: 'DSP-398',
    order_id: 'ORD-83944',
    status: 'Resolved',
    resolution: 'Released to Farmer',
    reason: 'Delayed transit checkpoint scan due to highway weather diversion.',
    amount: 6800,
    crop_type: 'Onion',
    raised_by: 'Ramesh Gowda (Farmer)',
    evidence_urls: ['dispatch-manifest.pdf'],
    created_at: new Date(Date.now() - 86400000 * 3).toISOString()
  }
]

function DisputeResolution() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [disputes, setDisputes] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [activeDispute, setActiveDispute] = useState(null)

  useEffect(() => {
    fetchDisputes()
  }, [])

  const fetchDisputes = async () => {
    setLoading(true)
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
    try {
      const query = supabase
        .from('disputes')
        .select('*, orders(id, total_amt, produce_listings(crop_type)), raised_by_user:users(email)')
        .order('created_at', { ascending: false })

      const { data, error } = await Promise.race([query, timeout])
      if (error || !data || data.length === 0) {
        setDisputes(generateMockDisputes())
      } else {
        setDisputes(
          data.map(d => ({
            id: d.id,
            order_id: d.order_id,
            status: d.status || 'Open',
            resolution: d.resolution || null,
            reason: d.reason || t('disputes.fallbackReason'),
            amount: Number(d.orders?.total_amt || 0),
            crop_type: d.orders?.produce_listings?.crop_type || t('common:defaults.produce'),
            raised_by: d.raised_by_user?.email || t('disputes.fallbackRaisedBy'),
            evidence_urls: d.evidence_urls || [],
            created_at: d.created_at
          }))
        )
      }
    } catch {
      setDisputes(generateMockDisputes())
    } finally {
      setLoading(false)
    }
  }

  const translateResolution = (resolution) => {
    if (resolution === 'Released to Farmer') return t('disputes.resolution.releasedToFarmer')
    if (resolution === 'Refunded to Buyer') return t('disputes.resolution.refundedToBuyer')
    return resolution
  }

  const translateReason = (dispute) =>
    td(`disputeReasons.${toDataKey(String(dispute.id || ''))}`, {
      defaultValue: dispute.reason,
    })

  const translateRaisedBy = (value) => {
    if (!value) return value
    const match = String(value).match(/^(.+?)\s*\((Buyer|Farmer)\)$/)
    if (!match) return value
    return `${match[1]} (${t(`common:profile.${match[2].toLowerCase()}`)})`
  }

  const handleResolve = async (disputeId, decision) => {
    const storedLabel = decision === 'refund' ? 'Refunded to Buyer' : 'Released to Farmer'
    const displayLabel = decision === 'refund'
      ? t('disputes.resolution.refundedToBuyer')
      : t('disputes.resolution.releasedToFarmer')
    setDisputes(prev =>
      prev.map(d => (d.id === disputeId ? { ...d, status: 'Resolved', resolution: storedLabel } : d))
    )
    try {
      await supabase
        .from('disputes')
        .update({ status: 'Resolved', resolution: storedLabel })
        .eq('id', disputeId)
    } catch {
      // Demo fallback
    }
    toast.success(t('disputes.resolvedToast', { id: disputeId, resolution: displayLabel }))
    setActiveDispute(null)
  }

  const filtered = disputes.filter(d => {
    if (filter === 'open') return d.status === 'Open'
    if (filter === 'resolved') return d.status === 'Resolved'
    return true
  })

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('disputes.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('disputes.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('disputes.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {[
            { id: 'all', label: t('disputes.tabs.all') },
            { id: 'open', label: t('disputes.tabs.open') },
            { id: 'resolved', label: t('common:status.resolved') }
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
      </div>

      {loading ? (
        <div className="plane-1 p-10 text-center text-sm text-muted">{t('disputes.loading')}</div>
      ) : filtered.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-2">
          <Scale className="w-9 h-9 text-muted mx-auto" strokeWidth={1.5} />
          <p className="font-display text-lg font-semibold text-loam">{t('disputes.emptyTitle')}</p>
          <p className="text-xs text-muted">{t('disputes.emptySubtitle')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(dispute => (
            <div key={dispute.id} className="plane-1 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-muted num-tabular">#{dispute.id}</span>
                  <span className="font-mono text-xs text-muted num-tabular">{t('orderNumber', { id: dispute.order_id })}</span>
                  <StatusBadge status={dispute.status === 'Open' ? 'Disputed' : 'Completed'} />
                  {dispute.resolution && (
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-canopy-tint text-canopy">
                      {translateResolution(dispute.resolution)}
                    </span>
                  )}
                </div>

                <h3 className="font-display text-xl font-semibold text-loam">
                  {t('disputes.escrowClaim', { crop: translateCrop(td, dispute.crop_type) })} —{' '}
                  <span className="font-mono num-tabular">₹{formatLocalizedNumber(dispute.amount, i18n.language)}</span>
                </h3>
                <p className="text-sm text-muted max-w-2xl">{translateReason(dispute)}</p>
                <p className="text-xs text-muted">{t('disputes.raisedBy')} <span className="text-loam font-medium">{translateRaisedBy(dispute.raised_by)}</span></p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveDispute(dispute)}
                  className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('disputes.reviewEvidence')}
                </button>
                {dispute.status === 'Open' && (
                  <button
                    type="button"
                    onClick={() => handleResolve(dispute.id, 'release')}
                    className="btn-canopy text-xs px-3.5 py-2 inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t('disputes.releaseToFarmer')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeDispute && (
        <Modal
          isOpen={Boolean(activeDispute)}
          onClose={() => setActiveDispute(null)}
          title={t('disputes.modalTitle', { id: activeDispute.id })}
          size="md"
        >
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-oat space-y-2">
              <div className="flex justify-between">
                <span className="text-muted">{t('disputes.orderId')}</span>
                <span className="font-mono font-semibold text-loam num-tabular">{activeDispute.order_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('disputes.escrowAtStake')}</span>
                <span className="font-mono font-bold text-loam num-tabular">
                  ₹{formatLocalizedNumber(activeDispute.amount, i18n.language)}
                </span>
              </div>
              <div className="pt-2 border-t border-hairline">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('disputes.claimSummary')}</p>
                <p className="text-loam">{translateReason(activeDispute)}</p>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted mb-2">{t('disputes.submittedEvidence')}</p>
              {activeDispute.evidence_urls?.length > 0 ? (
                <div className="space-y-2">
                  {activeDispute.evidence_urls.map((doc) => (
                    <div key={doc} className="flex items-center gap-2 p-2.5 rounded-lg border border-hairline bg-canvas text-xs text-loam">
                      <FileText className="w-4 h-4 text-canopy shrink-0" strokeWidth={1.75} />
                      <span className="font-mono">{doc}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('disputes.noAttachments')}
                </p>
              )}
            </div>

            {activeDispute.status === 'Open' && (
              <div className="flex flex-col sm:flex-row justify-end gap-2 pt-3 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => handleResolve(activeDispute.id, 'refund')}
                  className="px-4 py-2 rounded-lg border border-status-dispute/30 bg-status-dispute/10 text-status-dispute hover:bg-status-dispute hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('disputes.refundBuyer')}
                </button>
                <button
                  type="button"
                  onClick={() => handleResolve(activeDispute.id, 'release')}
                  className="btn-canopy text-xs px-4 py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('disputes.releaseToFarmer')}
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}

export default DisputeResolution
