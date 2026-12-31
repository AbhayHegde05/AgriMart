// WalletPayouts - Editorial Escrow Ledger & Instant Bank Transfers
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import {
  Loader2, IndianRupee, Clock, Banknote, ShieldCheck,
  Building2, RefreshCw, Send
} from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui/Badge'
import {
  translateCrop,
  translateDataValue,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '../../lib/i18nData'
import { cancelPayout, fetchMyPayouts, schedulePayout } from '../../lib/paymentsApi'
import { buildPayoutPayload, validatePayoutForm } from '../../lib/payments'
import { subscribeToPayouts } from '../../lib/realtime'
import { supabase } from '../../lib/supabaseClient'

const TXN_TYPE_KEYS = {
  Credit: 'wallet.types.credit',
  'Escrow Hold': 'wallet.types.escrowHold',
  'Bank Payout': 'wallet.types.bankPayout',
}

function localizeTransactionDescription(t, td, description) {
  if (!description) return description

  const escrowPayout = description.match(/^Escrow Payout - (.+) Order #(.+)$/)
  if (escrowPayout) {
    return t('wallet.txnDescriptions.escrowPayout', {
      crop: translateCrop(td, escrowPayout[1]),
      id: escrowPayout[2],
    })
  }

  const escrowHold = description.match(/^Escrow Hold - (.+) Order #(.+)$/)
  if (escrowHold) {
    return t('wallet.txnDescriptions.escrowHold', {
      crop: translateCrop(td, escrowHold[1]),
      id: escrowHold[2],
    })
  }

  const withdrawal = description.match(/^Withdrawal to (.+) A\/C ending (\d+)$/)
  if (withdrawal) {
    return t('wallet.txnDescriptions.withdrawal', {
      bank: translateDataValue(td, 'banks', withdrawal[1]),
      last4: withdrawal[2],
    })
  }

  const instantPayout = description.match(/^Instant Payout to (.+) \((\d+)\)$/)
  if (instantPayout) {
    return t('wallet.txnDescriptions.instantPayout', {
      bank: translateDataValue(td, 'banks', instantPayout[1]),
      last4: instantPayout[2],
    })
  }

  return description
}

export default function WalletPayouts() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const { success: showSuccess, error: showError } = useToast()

  const [wallet, setWallet] = useState({ balance: 24500, pending: 7000, totalEarned: 31500 })
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [showBankForm, setShowBankForm] = useState(false)
  const [showPayoutModal, setShowPayoutModal] = useState(false)
  const [payoutAmount, setPayoutAmount] = useState('')
  const [processingPayout, setProcessingPayout] = useState(false)
  const [serverPayouts, setServerPayouts] = useState([])

  const [bankDetails, setBankDetails] = useState({
    account_holder: 'Ramesh Gowda',
    account_number: '918239018247',
    ifsc: 'SBIN0004819',
    bank_name: 'State Bank of India',
    upi_id: 'ramesh.gowda@upi',
  })

  useEffect(() => {
    fetchWallet()
  }, [profile])

  const loadServerPayouts = async () => {
    setServerPayouts(await fetchMyPayouts())
  }

  useEffect(() => { loadServerPayouts() }, [profile?.farmer_id])

  // Scheduled/processed payouts appear live via the realtime helper.
  useEffect(() => subscribeToPayouts(supabase, profile?.farmer_id, () => { loadServerPayouts() }), [profile?.farmer_id])

  const fetchWallet = async () => {
    setLoading(true)
    let activeOrders = []

    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_active_orders') || '[]')
      activeOrders = stored
    } catch (e) {}

    try {
      const savedBank = JSON.parse(localStorage.getItem('agrimart_bank_details'))
      if (savedBank) setBankDetails(savedBank)
    } catch (e) {}

    const lockedEscrow = activeOrders
      .filter((o) => o.status === 'Accepted' || o.status === 'Dispatched')
      .reduce((sum, o) => sum + Number(o.total_cost || 0), 0)
    const completedEarnings = activeOrders
      .filter((o) => o.status === 'Completed')
      .reduce((sum, o) => sum + Number(o.total_cost || 0), 0)

    const currentBalance = 24500 + completedEarnings
    const pendingBalance = 7000 + lockedEscrow
    const totalLifetime = currentBalance + pendingBalance

    let txns = JSON.parse(localStorage.getItem('agrimart_transactions') || '[]')
    if (txns.length === 0) {
      txns = [
        {
          id: 'txn-101',
          created_at: new Date().toISOString(),
          description: 'Escrow Payout - Tomato (Grade A) Order #ord-demo-101',
          amount: 14000,
          type: 'Credit',
          status: 'Released',
        },
        {
          id: 'txn-102',
          created_at: new Date(Date.now() - 86400000).toISOString(),
          description: 'Escrow Hold - Rice (Sona Masoori) Order #ord-demo-102',
          amount: 7000,
          type: 'Escrow Hold',
          status: 'Locked',
        },
        {
          id: 'txn-103',
          created_at: new Date(Date.now() - 172800000).toISOString(),
          description: 'Withdrawal to SBI A/C ending 8247',
          amount: 10500,
          type: 'Bank Payout',
          status: 'Completed',
        },
      ]
      localStorage.setItem('agrimart_transactions', JSON.stringify(txns))
    }

    setWallet({ balance: currentBalance, pending: pendingBalance, totalEarned: totalLifetime })
    setTransactions(txns)
    setLoading(false)
  }

  const saveBankDetails = () => {
    localStorage.setItem('agrimart_bank_details', JSON.stringify(bankDetails))
    showSuccess(t('wallet.bankUpdated'))
    setShowBankForm(false)
  }

  const handleCancelServerPayout = async (payout) => {
    const cancelled = await cancelPayout(payout.id)
    if (cancelled) {
      showSuccess(t('wallet.payoutCancelled'))
      await loadServerPayouts()
    }
  }

  const handleRequestPayout = async () => {
    const amt = Number(payoutAmount)
    if (!amt || amt <= 0) {
      showError(t('wallet.invalidPayout'))
      return
    }
    if (amt > wallet.balance) {
      showError(t('wallet.exceedsBalance', {
        balance: formatLocalizedNumber(wallet.balance, i18n.language),
      }))
      return
    }

    // Real RazorpayX scheduling when the backend + released escrow allow it;
    // any failure falls through to the local demo ledger below.
    const formCheck = validatePayoutForm({
      amount: amt,
      mode: 'bank',
      accountNumber: bankDetails.account_number,
      ifsc: bankDetails.ifsc,
    })
    if (formCheck.valid) {
      const scheduled = await schedulePayout(buildPayoutPayload({
        amount: amt,
        mode: 'bank',
        accountHolder: bankDetails.account_holder,
        accountNumber: bankDetails.account_number,
        ifsc: bankDetails.ifsc,
        bankName: bankDetails.bank_name,
      }))
      if (scheduled?.id) {
        const newTxn = {
          id: scheduled.id,
          created_at: scheduled.created_at || new Date().toISOString(),
          description: t('wallet.scheduledTitle'),
          amount: amt,
          type: 'Bank Payout',
          status: scheduled.status || 'scheduled',
        }
        setTransactions((prev) => [newTxn, ...prev])
        setWallet((prev) => ({ ...prev, balance: prev.balance - amt }))
        setServerPayouts((prev) => [scheduled, ...prev])
        setShowPayoutModal(false)
        setPayoutAmount('')
        showSuccess(t('wallet.scheduledSuccess', {
          amount: formatLocalizedNumber(amt, i18n.language),
          date: scheduled.scheduled_for || '',
        }))
        return
      }
    }

    setProcessingPayout(true)
    setTimeout(() => {
      const newBalance = wallet.balance - amt
      const newTxn = {
        id: `txn_${Date.now()}`,
        created_at: new Date().toISOString(),
        description: `Instant Payout to ${bankDetails.bank_name} (${bankDetails.account_number.slice(-4)})`,
        amount: amt,
        type: 'Bank Payout',
        status: 'Completed',
      }

      const updatedTxns = [newTxn, ...transactions]
      setTransactions(updatedTxns)
      localStorage.setItem('agrimart_transactions', JSON.stringify(updatedTxns))
      setWallet((prev) => ({ ...prev, balance: newBalance }))

      setProcessingPayout(false)
      setShowPayoutModal(false)
      setPayoutAmount('')
      showSuccess(t('wallet.payoutInitiated', {
        amount: formatLocalizedNumber(amt, i18n.language),
        bank: translateDataValue(td, 'banks', bankDetails.bank_name),
      }))
    }, 900)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  const last4 = bankDetails.account_number.slice(-4)

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-loam">{t('wallet.pageTitle')}</h1>
          <p className="text-muted text-sm mt-1">{t('wallet.subtitle')}</p>
        </div>

        <button
          onClick={fetchWallet}
          className="px-4 py-2 bg-surface hover:bg-oat border border-hairline text-loam rounded-xl text-xs font-semibold transition-colors flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" strokeWidth={1.75} /> {t('wallet.refreshBalance')}
        </button>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-canopy text-accent-ink rounded-2xl p-6 shadow-plane-2 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-accent-ink/75 text-xs font-semibold uppercase tracking-wider">{t('wallet.availableForPayout')}</p>
              <h2 className="text-3xl font-bold num-tabular text-accent-ink mt-1">
                ₹{formatLocalizedNumber(wallet.balance, i18n.language)}
              </h2>
            </div>
            <div className="w-10 h-10 bg-accent-ink/15 rounded-xl flex items-center justify-center">
              <IndianRupee className="w-5 h-5 text-accent-ink" strokeWidth={1.75} />
            </div>
          </div>

          <button
            onClick={() => setShowPayoutModal(true)}
            className="w-full py-2.5 bg-surface text-canopy hover:bg-oat font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <Send className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('wallet.requestBankPayout')}
          </button>
        </div>

        <div className="plane-1 p-6 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-muted text-xs font-semibold uppercase tracking-wider">{t('wallet.escrowLocked')}</p>
              <h2 className="text-3xl font-bold num-tabular text-loam mt-1">
                ₹{formatLocalizedNumber(wallet.pending, i18n.language)}
              </h2>
            </div>
            <div className="w-10 h-10 bg-terracotta-tint rounded-xl flex items-center justify-center">
              <Clock className="w-5 h-5 text-terracotta" strokeWidth={1.75} />
            </div>
          </div>
          <p className="text-xs text-muted flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-status-verified shrink-0" strokeWidth={1.75} />
            {t('wallet.releasedOnDelivery')}
          </p>
        </div>

        <div className="plane-1 p-6 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-muted text-xs font-semibold uppercase tracking-wider">{t('wallet.lifetimeEarnings')}</p>
              <h2 className="text-3xl font-bold num-tabular text-loam mt-1">
                ₹{formatLocalizedNumber(wallet.totalEarned, i18n.language)}
              </h2>
            </div>
            <div className="w-10 h-10 bg-canopy-tint rounded-xl flex items-center justify-center">
              <Banknote className="w-5 h-5 text-canopy" strokeWidth={1.75} />
            </div>
          </div>
          <p className="text-xs text-muted font-medium">{t('wallet.apmcSettlement')}</p>
        </div>
      </div>

      {/* Bank Account Banner */}
      <div className="plane-1 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 bg-oat rounded-xl flex items-center justify-center text-loam border border-hairline shrink-0">
            <Building2 className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          </div>
          <div>
            <h4 className="font-semibold text-loam text-sm">{t('wallet.linkedBank')}</h4>
            <p className="text-xs text-muted num-tabular mt-0.5">
              {t('wallet.accountSummary', {
                bank: translateDataValue(td, 'banks', bankDetails.bank_name),
                last4,
                ifsc: bankDetails.ifsc,
              })}
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowBankForm(true)}
          className="px-4 py-2 bg-oat hover:bg-canopy-tint text-loam font-semibold text-xs rounded-xl transition-colors border border-hairline"
        >
          {t('wallet.updateBank')}
        </button>
      </div>

      {/* Transactions Table */}
      <div className="plane-1 overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline">
          <h3 className="font-semibold text-loam text-base">{t('wallet.ledgerTitle')}</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-oat border-b border-hairline text-[11px] font-semibold text-muted uppercase tracking-wider">
                <th className="py-3 px-6">{t('wallet.date')}</th>
                <th className="py-3 px-4">{t('wallet.description')}</th>
                <th className="py-3 px-4">{t('wallet.amount')}</th>
                <th className="py-3 px-4">{t('wallet.type')}</th>
                <th className="py-3 px-6 text-right">{t('wallet.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-xs">
              {transactions.map((txn) => {
                const typeKey = TXN_TYPE_KEYS[txn.type]
                return (
                  <tr key={txn.id} className="hover:bg-oat/40 transition-colors">
                    <td className="py-3.5 px-6 text-muted num-tabular">
                      {formatLocalizedDate(txn.created_at, i18n.language)}
                    </td>
                    <td className="py-3.5 px-4 text-loam font-medium">
                      {localizeTransactionDescription(t, td, txn.description)}
                    </td>
                    <td className="py-3.5 px-4 num-tabular font-bold text-loam">
                      ₹{formatLocalizedNumber(txn.amount, i18n.language)}
                    </td>
                    <td className="py-3.5 px-4 text-muted">
                      {typeKey ? t(typeKey) : txn.type}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <StatusBadge status={txn.status} size="sm" />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backend-scheduled payouts (RazorpayX) */}
      <div className="plane-1 p-6 space-y-3">
        <h3 className="font-semibold text-loam text-base">{t('wallet.scheduledTitle')}</h3>
        {(() => {
          const upcoming = serverPayouts
            .filter((p) => ['scheduled', 'pending'].includes(String(p.status || '').toLowerCase()) && p.scheduled_for && new Date(p.scheduled_for) >= new Date())
            .sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for))[0]
          return upcoming ? (
            <p className="text-sm bg-canopy-tint border border-canopy/20 text-canopy rounded-xl px-4 py-3 num-tabular">
              {t('wallet.nextPayout', {
                amount: formatLocalizedNumber(upcoming.amount, i18n.language),
                date: formatLocalizedDate(upcoming.scheduled_for, i18n.language),
              })}
            </p>
          ) : null
        })()}
        {serverPayouts.length === 0 ? (
          <p className="text-xs text-muted">{t('wallet.noScheduledPayouts')}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {serverPayouts.map((payout) => (
              <li key={payout.id} className="py-3 flex flex-wrap items-center gap-3 justify-between text-sm">
                <div>
                  <p className="font-semibold text-loam num-tabular">₹{formatLocalizedNumber(payout.amount, i18n.language)}</p>
                  <p className="text-xs text-muted num-tabular">
                    {t('wallet.scheduledFor')}: {payout.scheduled_for ? formatLocalizedDate(payout.scheduled_for, i18n.language) : ''}
                    {payout.destination_label ? ` · ${t('wallet.payoutDestination')}: ${payout.destination_label}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={payout.status} size="sm" />
                  {payout.status === 'scheduled' && (
                    <button type="button" onClick={() => handleCancelServerPayout(payout)} className="text-xs font-semibold text-terracotta hover:underline">
                      {t('wallet.cancelPayout')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Bank Form Modal */}
      {showBankForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/50 p-4">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 shadow-plane-2 space-y-4">
            <h3 className="text-lg font-display font-semibold text-loam">{t('wallet.updateBankTitle')}</h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted uppercase mb-1">{t('wallet.accountHolder')}</label>
                <input
                  type="text"
                  value={bankDetails.account_holder}
                  onChange={(e) => setBankDetails({ ...bankDetails, account_holder: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted uppercase mb-1">{t('wallet.accountNumber')}</label>
                <input
                  type="text"
                  value={bankDetails.account_number}
                  onChange={(e) => setBankDetails({ ...bankDetails, account_number: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm num-tabular text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                  maxLength={20}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted uppercase mb-1">{t('wallet.ifscCode')}</label>
                  <input
                    type="text"
                    value={bankDetails.ifsc}
                    onChange={(e) => setBankDetails({ ...bankDetails, ifsc: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm num-tabular text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                    maxLength={11}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted uppercase mb-1">{t('wallet.bankName')}</label>
                  <input
                    type="text"
                    value={bankDetails.bank_name}
                    onChange={(e) => setBankDetails({ ...bankDetails, bank_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button onClick={saveBankDetails} className="btn-canopy flex-1 py-2.5 text-xs">
                {t('wallet.saveDetails')}
              </button>
              <button
                onClick={() => setShowBankForm(false)}
                className="flex-1 py-2.5 bg-oat hover:bg-hairline text-loam font-semibold text-xs rounded-xl"
              >
                {tc('actions.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Instant Payout Modal */}
      {showPayoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/50 p-4">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 shadow-plane-2 space-y-4">
            <h3 className="text-lg font-display font-semibold text-loam">{t('wallet.requestPayoutTitle')}</h3>

            <div className="p-3 bg-canopy-tint border border-canopy/15 rounded-xl text-xs font-semibold text-canopy">
              {t('wallet.availableBalanceLabel')}{' '}
              <span className="num-tabular text-sm font-bold">
                ₹{formatLocalizedNumber(wallet.balance, i18n.language)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted uppercase mb-1">{t('wallet.payoutAmount')}</label>
              <input
                type="number"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder={t('wallet.enterAmount')}
                className="w-full px-4 py-2.5 bg-canvas border border-hairline rounded-xl text-lg num-tabular font-bold text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
              />
            </div>

            <p className="text-xs text-muted">
              {t('wallet.transferTo', { bank: translateDataValue(td, 'banks', bankDetails.bank_name), last4 })}
            </p>

            <div className="flex gap-3 pt-2">
              <button
                onClick={handleRequestPayout}
                disabled={processingPayout}
                className="btn-canopy flex-1 py-2.5 text-xs gap-2"
              >
                {processingPayout ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Send className="w-4 h-4" strokeWidth={1.75} />}
                {t('wallet.confirmPayout')}
              </button>
              <button
                onClick={() => setShowPayoutModal(false)}
                className="flex-1 py-2.5 bg-oat hover:bg-hairline text-loam font-semibold text-xs rounded-xl"
              >
                {tc('actions.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
