// Admin Portal — Farmer & Buyer KYC Verification Queue
// Users come from GET /admin/users and verification toggles go through
// PATCH /admin/users/{id}/verify (FastAPI admin router).
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import {
  fetchPendingKycDocuments, decideKycDocument,
} from '../../lib/marketApi'
import { fetchAdminUsers, setUserVerified } from '../../lib/adminApi'
import { badgesForProfile } from '../../lib/trustBadges'
import { translateDistrict, formatLocalizedNumber, formatLocalizedDate } from '../../lib/i18nData'
import {
  Search, ShieldCheck, ShieldX, CheckCircle2, Clock, MapPin, UserCheck, FileText
} from 'lucide-react'

// Packed farmer-credentials reference -> readable chips for the admin queue.
function parseFarmerCredentials(reference, t, i18n) {
  if (!reference || typeof reference !== 'string') return []
  const fields = {}
  for (const part of reference.split('|')) {
    const idx = part.indexOf(':')
    if (idx > 0) fields[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
  }
  if (!fields.survey && !fields.crop) return []
  const num = (v) => formatLocalizedNumber(Number(v) || 0, i18n.language)
  const chips = []
  if (fields.land) chips.push({ label: t('kycPanel.farmerCredentials.landRecord'), value: t(`kycPanel.farmerCredentials.landRecordTypes.${fields.land}`, { defaultValue: fields.land }) })
  if (fields.survey) chips.push({ label: t('kycPanel.farmerCredentials.survey'), value: fields.survey })
  if (fields.acres) chips.push({ label: t('kycPanel.farmerCredentials.acres'), value: `${num(fields.acres)} ac` })
  if (fields.id) chips.push({ label: t('kycPanel.farmerCredentials.identity'), value: fields.id })
  if (fields.crop) chips.push({ label: t('kycPanel.farmerCredentials.crop'), value: fields.crop })
  if (fields.season) chips.push({ label: t('kycPanel.farmerCredentials.season'), value: t(`kycPanel.farmerCredentials.seasons.${fields.season}`, { defaultValue: fields.season }) })
  if (fields.qty_kg) chips.push({ label: t('kycPanel.farmerCredentials.quantity'), value: `${num(fields.qty_kg)} kg` })
  if (fields.yield_kg_per_acre) chips.push({ label: t('kycPanel.farmerCredentials.yield'), value: `${num(fields.yield_kg_per_acre)} kg/ac` })
  if (fields.mandi) chips.push({ label: t('kycPanel.farmerCredentials.mandi'), value: fields.mandi })
  if (fields.fpo) chips.push({ label: t('kycPanel.farmerCredentials.fpo'), value: fields.fpo })
  if (fields.tier) chips.push({ label: t('kycPanel.farmerCredentials.tier'), value: t(`kycPanel.farmerCredentials.tiers.${fields.tier}`, { defaultValue: fields.tier }), tier: fields.tier })
  return chips
}

function UserVerification() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [kycDocs, setKycDocs] = useState([])
  const [kycLoading, setKycLoading] = useState(true)
  const [kycActingId, setKycActingId] = useState(null)
  const [verifyingId, setVerifyingId] = useState(null)
  const [usersFailed, setUsersFailed] = useState(false)
  const [bulkActing, setBulkActing] = useState(false)

  useEffect(() => {
    fetchUsers()
    loadKycDocuments()
  }, [])

  // Marketplace KYC document queue. Request failures leave the panel in its
  // empty state instead of breaking the verification page.
  const loadKycDocuments = async () => {
    setKycLoading(true)
    try {
      const rows = await fetchPendingKycDocuments()
      setKycDocs(Array.isArray(rows) ? rows.filter((row) => row && (row.id ?? row.document_id) != null) : [])
    } catch {
      setKycDocs([])
    } finally {
      setKycLoading(false)
    }
  }

  const handleKycDecision = async (doc, decision) => {
    setKycActingId(doc.id)
    try {
      const result = await decideKycDocument(doc.id, decision)
      if (!result) throw new Error('degraded')
      await loadKycDocuments()
      toast.success(decision === 'approve' ? t('kycPanel.approvedToast') : t('kycPanel.rejectedToast'))
    } catch {
      toast.error(t('kycPanel.failedToast'))
    } finally {
      setKycActingId(null)
    }
  }

  const handleBulkApprove = async () => {
    if (bulkActing || kycDocs.length === 0) return
    setBulkActing(true)
    let ok = 0
    for (const doc of kycDocs) {
      try {
        const result = await decideKycDocument(doc.id, 'approve')
        if (result) ok++
      } catch { /* count successes only */ }
    }
    await loadKycDocuments()
    setBulkActing(false)
    if (ok > 0) toast.success(t('kycPanel.bulkApproved', { count: formatLocalizedNumber(ok, i18n.language) }))
    else toast.error(t('kycPanel.failedToast'))
  }

  const downloadCsv = (filename, headers, rows) => {
    const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`
    const content = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportUsers = () => {
    downloadCsv('agrimart-users.csv',
      ['id', 'email', 'role', 'full_name', 'district', 'is_verified', 'trust_score', 'created_at'],
      users.map((u) => [u.id, u.email, u.role, u.full_name, u.district, u.is_verified ? 'verified' : 'pending', u.trust_score, u.created_at]))
  }

  const fetchUsers = async () => {
    setLoading(true)
    setUsersFailed(false)
    try {
      const rows = await fetchAdminUsers()
      setUsers(Array.isArray(rows) ? rows : [])
    } catch {
      setUsers([])
      setUsersFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (userId, role, verify) => {
    setVerifyingId(userId)
    try {
      await setUserVerified(userId, verify)
      setUsers(prev =>
        prev.map(u => (u.id === userId ? { ...u, is_verified: verify } : u))
      )
      toast.success(verify ? t('verification.approvedToast') : t('verification.revokedToast'))
    } catch {
      toast.error(t('verification.actionFailed'))
    } finally {
      setVerifyingId(null)
    }
  }

  const filtered = users.filter(u => {
    if (filter === 'pending' && u.is_verified) return false
    if (filter === 'verified' && !u.is_verified) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      return (
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.district || '').toLowerCase().includes(q) ||
        (u.biz_name || '').toLowerCase().includes(q)
      )
    }
    return true
  })

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('verification.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('verification.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('verification.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono num-tabular">
          <span className="px-3 py-1.5 rounded-lg bg-oat border border-hairline text-loam">
            {t('verification.pendingCount', { pending: formatLocalizedNumber(users.filter(u => !u.is_verified).length, i18n.language) })}
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-canopy-tint border border-canopy/20 text-canopy">
            {t('verification.verifiedCount', { verified: formatLocalizedNumber(users.filter(u => u.is_verified).length, i18n.language) })}
          </span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="plane-1 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-2">
          {[
            { id: 'all', label: t('verification.tabs.all') },
            { id: 'pending', label: t('verification.tabs.pending') },
            { id: 'verified', label: t('common:status.verified') }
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

        <button
          type="button"
          onClick={handleExportUsers}
          disabled={users.length === 0}
          className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam shrink-0 disabled:opacity-50"
        >
          {t('verification.exportCsv')}
        </button>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('verification.searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
          />
        </div>
      </div>

      {usersFailed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20 flex items-center justify-between gap-3">
          <p className="text-sm text-status-dispute">{t('verification.loadError')}</p>
          <button type="button" onClick={fetchUsers} className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-surface text-xs font-medium text-status-dispute shrink-0">
            {t('common:actions.refresh')}
          </button>
        </div>
      )}

      {/* Verification Table */}
      <div className="plane-1 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-oat border-b border-hairline text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th className="py-3.5 px-5">{t('verification.table.participant')}</th>
                <th className="py-3.5 px-4">{t('verification.table.role')}</th>
                <th className="py-3.5 px-4">{t('verification.table.districtCredentials')}</th>
                <th className="py-3.5 px-4">{t('common:layout.status')}</th>
                <th className="py-3.5 px-5 text-right">{t('verification.table.action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted">{t('verification.loading')}</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted">{t('verification.empty')}</td>
                </tr>
              ) : (
                filtered.map(item => (
                  <tr key={item.id} className="hover:bg-oat/40 transition-colors">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-canopy-tint flex items-center justify-center text-canopy shrink-0">
                          <UserCheck className="w-4 h-4" strokeWidth={1.75} />
                        </div>
                        <div>
                          <p className="font-semibold text-loam">{item.full_name}</p>
                          <p className="text-xs text-muted">{item.email}</p>
                          {badgesForProfile(item).length > 0 && (
                            <span className="flex flex-wrap gap-1 mt-1">
                              {badgesForProfile(item).map((badge) => (
                                <span key={badge} className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-canopy-tint text-canopy border border-canopy/20">
                                  {t(`common:badges.${badge}`)}
                                </span>
                              ))}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span className="px-2.5 py-1 rounded-md bg-oat border border-hairline text-xs font-medium capitalize text-loam">
                        {t(`common:profile.${item.role}`, { defaultValue: item.role })}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-xs text-muted">
                      <p className="flex items-center gap-1 text-loam font-medium">
                        <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                        {translateDistrict(td, item.district)}
                      </p>
                      {item.gstin && (
                        <p className="font-mono mt-0.5 num-tabular">{t('verification.gstin', { gstin: item.gstin })}</p>
                      )}
                      {item.role === 'farmer' && (
                        <p className="font-mono mt-0.5 num-tabular">{t('verification.trustScore', { score: formatLocalizedNumber(item.trust_score, i18n.language) })}</p>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <StatusBadge status={item.is_verified ? 'Verified' : 'Pending'} />
                    </td>
                    <td className="py-4 px-5 text-right">
                      {item.is_verified ? (
                        <button
                          type="button"
                          onClick={() => handleVerify(item.id, item.role, false)}
                          disabled={verifyingId === item.id}
                          className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-muted inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <ShieldX className="w-3.5 h-3.5" strokeWidth={1.75} />
                          {t('verification.revoke')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleVerify(item.id, item.role, true)}
                          disabled={verifyingId === item.id}
                          className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                          {t('verification.approve')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* KYC Document Review Panel */}
      <div className="plane-1 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-loam flex items-center gap-2">
              <FileText className="w-4 h-4 text-canopy" strokeWidth={1.75} />
              {t('kycPanel.title')}
            </h2>
            <p className="text-xs text-muted mt-0.5">{t('kycPanel.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-lg bg-oat border border-hairline text-xs font-semibold text-loam num-tabular">
              {t('kycPanel.pendingCount', { count: formatLocalizedNumber(kycDocs.length, i18n.language) })}
            </span>
            {kycDocs.length > 1 && (
              <button
                type="button"
                onClick={handleBulkApprove}
                disabled={bulkActing || kycActingId}
                className="px-3 py-1.5 rounded-lg bg-canopy text-accent-ink text-xs font-semibold hover:bg-canopy-hover disabled:opacity-50"
              >
                {bulkActing ? t('kycPanel.bulkApproving') : t('kycPanel.bulkApprove', { count: formatLocalizedNumber(kycDocs.length, i18n.language) })}
              </button>
            )}
          </div>
        </div>

        {kycLoading ? (
          <div className="py-8 text-center text-sm text-muted">{t('kycPanel.loading')}</div>
        ) : kycDocs.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted">{t('kycPanel.empty')}</div>
        ) : (
          <div className="divide-y divide-hairline">
            {kycDocs.map((doc) => (
              <div
                key={doc.id ?? doc.document_id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-semibold text-loam">
                      {doc.document_type
                        ? t(`kycPanel.documentTypes.${doc.document_type}`, { defaultValue: doc.document_type })
                        : t('kycPanel.documentType')}
                    </span>
                    <StatusBadge status={doc.status || 'Pending'} size="sm" />
                  </div>
                  {doc.document_type === 'farmer_credentials' && parseFarmerCredentials(doc.reference, t, i18n).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {parseFarmerCredentials(doc.reference, t, i18n).map((chip) => (
                        <span
                          key={chip.label}
                          className={`text-[11px] px-2 py-0.5 rounded-full border num-tabular ${
                            chip.tier === 'large'
                              ? 'bg-canopy-tint border-canopy/25 text-canopy font-semibold'
                              : 'bg-oat border-hairline text-loam'
                          }`}
                        >
                          {chip.label}: <span className="font-mono font-semibold">{chip.value}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted font-mono num-tabular break-all">
                      {t('kycPanel.reference', { reference: doc.reference ?? doc.document_reference ?? '—' })}
                    </p>
                  )}
                  <p className="text-[11px] text-muted">
                    {doc.submitted_by || doc.submitter_name || doc.farmer_name || doc.buyer_name || doc.user_email || t('common:defaults.user')}
                    {doc.created_at || doc.submitted_at
                      ? ` · ${formatLocalizedDate(doc.created_at || doc.submitted_at, i18n.language)}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => handleKycDecision(doc, 'approve')}
                    disabled={kycActingId === doc.id}
                    className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t('kycPanel.approve')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleKycDecision(doc, 'reject')}
                    disabled={kycActingId === doc.id}
                    className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-muted inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <ShieldX className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t('kycPanel.reject')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-status-verified" strokeWidth={1.75} />
          {t('verification.footerVerified')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} />
          {t('verification.footerPending')}
        </span>
      </div>
    </div>
  )
}

export default UserVerification
