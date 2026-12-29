// WalletPayouts - Editorial Escrow Ledger & Instant Bank Transfers
import { useState, useEffect } from 'react'
import { useAuth } from '../../hooks/useAuth'
import {
  Loader2, IndianRupee, Clock, Banknote, ShieldCheck,
  Building2, RefreshCw, Send
} from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui/Badge'

export default function WalletPayouts() {
  const { profile } = useAuth()
  const { success: showSuccess, error: showError } = useToast()

  const [wallet, setWallet] = useState({ balance: 24500, pending: 7000, totalEarned: 31500 })
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [showBankForm, setShowBankForm] = useState(false)
  const [showPayoutModal, setShowPayoutModal] = useState(false)
  const [payoutAmount, setPayoutAmount] = useState('')
  const [processingPayout, setProcessingPayout] = useState(false)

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
    showSuccess('Bank and UPI payment details updated')
    setShowBankForm(false)
  }

  const handleRequestPayout = () => {
    const amt = Number(payoutAmount)
    if (!amt || amt <= 0) {
      showError('Please enter a valid payout amount')
      return
    }
    if (amt > wallet.balance) {
      showError(`Payout amount exceeds available balance (Max: ₹${wallet.balance})`)
      return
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
      showSuccess(`Payout of ₹${amt.toLocaleString('en-IN')} initiated to ${bankDetails.bank_name}`)
    }, 900)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-loam">Escrow Wallet &amp; Payouts</h1>
          <p className="text-muted text-sm mt-1">Track locked buyer escrow funds and withdraw directly to your bank.</p>
        </div>

        <button
          onClick={fetchWallet}
          className="px-4 py-2 bg-surface hover:bg-oat border border-hairline text-loam rounded-xl text-xs font-semibold transition-colors flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" strokeWidth={1.75} /> Refresh Balance
        </button>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-canopy text-white rounded-2xl p-6 shadow-plane-2 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-white/75 text-xs font-semibold uppercase tracking-wider">Available for Payout</p>
              <h2 className="text-3xl font-bold num-tabular text-white mt-1">
                ₹{wallet.balance.toLocaleString('en-IN')}
              </h2>
            </div>
            <div className="w-10 h-10 bg-white/15 rounded-xl flex items-center justify-center">
              <IndianRupee className="w-5 h-5 text-white" strokeWidth={1.75} />
            </div>
          </div>

          <button
            onClick={() => setShowPayoutModal(true)}
            className="w-full py-2.5 bg-surface text-canopy hover:bg-oat font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <Send className="w-3.5 h-3.5" strokeWidth={1.75} /> Request Bank Payout
          </button>
        </div>

        <div className="plane-1 p-6 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-muted text-xs font-semibold uppercase tracking-wider">Escrow Locked</p>
              <h2 className="text-3xl font-bold num-tabular text-loam mt-1">
                ₹{wallet.pending.toLocaleString('en-IN')}
              </h2>
            </div>
            <div className="w-10 h-10 bg-terracotta-tint rounded-xl flex items-center justify-center">
              <Clock className="w-5 h-5 text-terracotta" strokeWidth={1.75} />
            </div>
          </div>
          <p className="text-xs text-muted flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-status-verified shrink-0" strokeWidth={1.75} />
            Released upon buyer delivery confirmation
          </p>
        </div>

        <div className="plane-1 p-6 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-muted text-xs font-semibold uppercase tracking-wider">Lifetime Harvest Earnings</p>
              <h2 className="text-3xl font-bold num-tabular text-loam mt-1">
                ₹{wallet.totalEarned.toLocaleString('en-IN')}
              </h2>
            </div>
            <div className="w-10 h-10 bg-canopy-tint rounded-xl flex items-center justify-center">
              <Banknote className="w-5 h-5 text-canopy" strokeWidth={1.75} />
            </div>
          </div>
          <p className="text-xs text-muted font-medium">Direct APMC benchmark settlement</p>
        </div>
      </div>

      {/* Bank Account Banner */}
      <div className="plane-1 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 bg-oat rounded-xl flex items-center justify-center text-loam border border-hairline shrink-0">
            <Building2 className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          </div>
          <div>
            <h4 className="font-semibold text-loam text-sm">Linked Bank &amp; UPI Account</h4>
            <p className="text-xs text-muted num-tabular mt-0.5">
              {bankDetails.bank_name} (A/C ****{bankDetails.account_number.slice(-4)}, IFSC {bankDetails.ifsc})
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowBankForm(true)}
          className="px-4 py-2 bg-oat hover:bg-canopy-tint text-loam font-semibold text-xs rounded-xl transition-colors border border-hairline"
        >
          Update Bank Details
        </button>
      </div>

      {/* Transactions Table */}
      <div className="plane-1 overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline">
          <h3 className="font-semibold text-loam text-base">Escrow &amp; Payout Ledger</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-oat border-b border-hairline text-[11px] font-semibold text-muted uppercase tracking-wider">
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-xs">
              {transactions.map((txn) => (
                <tr key={txn.id} className="hover:bg-oat/40 transition-colors">
                  <td className="py-3.5 px-6 text-muted num-tabular">
                    {new Date(txn.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-3.5 px-4 text-loam font-medium">{txn.description}</td>
                  <td className="py-3.5 px-4 num-tabular font-bold text-loam">
                    ₹{Number(txn.amount).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-muted">{txn.type}</td>
                  <td className="py-3.5 px-6 text-right">
                    <StatusBadge status={txn.status} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bank Form Modal */}
      {showBankForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-loam/45 p-4">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 shadow-plane-2 space-y-4">
            <h3 className="text-lg font-display font-semibold text-loam">Update Bank &amp; UPI Account</h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted uppercase mb-1">Account Holder Name</label>
                <input
                  type="text"
                  value={bankDetails.account_holder}
                  onChange={(e) => setBankDetails({ ...bankDetails, account_holder: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted uppercase mb-1">Account Number</label>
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
                  <label className="block text-xs font-semibold text-muted uppercase mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={bankDetails.ifsc}
                    onChange={(e) => setBankDetails({ ...bankDetails, ifsc: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-sm num-tabular text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                    maxLength={11}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted uppercase mb-1">Bank Name</label>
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
                Save Details
              </button>
              <button
                onClick={() => setShowBankForm(false)}
                className="flex-1 py-2.5 bg-oat hover:bg-hairline text-loam font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Instant Payout Modal */}
      {showPayoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-loam/45 p-4">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 shadow-plane-2 space-y-4">
            <h3 className="text-lg font-display font-semibold text-loam">Request Bank Payout</h3>

            <div className="p-3 bg-canopy-tint border border-canopy/15 rounded-xl text-xs font-semibold text-canopy">
              Available Balance: <span className="num-tabular text-sm font-bold">₹{wallet.balance.toLocaleString('en-IN')}</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted uppercase mb-1">Payout Amount (₹)</label>
              <input
                type="number"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder="Enter amount"
                className="w-full px-4 py-2.5 bg-canvas border border-hairline rounded-xl text-lg num-tabular font-bold text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
              />
            </div>

            <p className="text-xs text-muted">
              Funds transfer to {bankDetails.bank_name} A/C ****{bankDetails.account_number.slice(-4)} via NEFT/UPI.
            </p>

            <div className="flex gap-3 pt-2">
              <button
                onClick={handleRequestPayout}
                disabled={processingPayout}
                className="btn-canopy flex-1 py-2.5 text-xs gap-2"
              >
                {processingPayout ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Send className="w-4 h-4" strokeWidth={1.75} />}
                Confirm Payout
              </button>
              <button
                onClick={() => setShowPayoutModal(false)}
                className="flex-1 py-2.5 bg-oat hover:bg-hairline text-loam font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
