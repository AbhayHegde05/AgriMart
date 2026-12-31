// Buyer Portal — Negotiation Cart & Escrow Lock Checkout
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { normalizeOrder, readOrderCache } from '../../lib/orderData'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { CropImage, GradeBadge } from '../../components/ui'
import { fetchNegotiationSuggestion } from '../../lib/marketApi'
import { negotiationDisplay } from '../../lib/negotiation'
import {
  translateCrop,
  translateDistrict,
  formatLocalizedNumber,
} from '../../lib/i18nData'
import {
  ShoppingBag, Lock, Trash2, Plus, Minus, ShieldCheck,
  CheckCircle2, ArrowRight, Loader2, Sparkles
} from 'lucide-react'

function NegotiationCart() {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [cartItems, setCartItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [escrowDone, setEscrowDone] = useState(false)
  const [negotiations, setNegotiations] = useState({})

  useEffect(() => {
    loadCart()
  }, [user?.id])

  const loadCart = async () => {
    setLoading(true)
    const localItems = readOrderCache('agrimart_cart_items')
    try {
      let remoteItems = []
      if (user?.id) {
        const { data, error } = await supabase
          .from('orders')
          .select('*, produce_listings(*), farmers(*)')
          .eq('buyer_id', user.id)
          .eq('status', 'Pending')
          .abortSignal(AbortSignal.timeout(5000))

        if (!error && data) {
          remoteItems = data.map(normalizeOrder).map(row => ({
            id: row.listing_id || row.id,
            order_id: row.id,
            farmer_id: row.farmer_id,
            crop_type: row.produce_listings?.crop_type || t('common:defaults.produce'),
            price: row.price,
            qty: Number(row.qty || 1),
            qty_avail: row.produce_listings?.qty_avail || 500,
            ai_grade: row.produce_listings?.ai_grade || 'A',
            district: row.farmers?.district || t('common:defaults.karnataka'),
            farmer_name: row.farmers?.full_name || t('common:defaults.verifiedFarmer'),
            from_db: true
          }))
        }
      }

      const merged = [...localItems]
      remoteItems.forEach(r => {
        if (!merged.some(m => String(m.listing_id ?? m.id) === String(r.id))) {
          merged.push(r)
        }
      })
      setCartItems(merged)
    } catch {
      setCartItems(localItems)
    } finally {
      setLoading(false)
    }
  }

  const updateItemQty = (itemId, nextQty) => {
    const updated = cartItems.map(item => {
      if (String(item.id) !== String(itemId)) return item
      const safeQty = Math.max(1, Math.min(nextQty, item.qty_avail || 5000))
      const total = safeQty * item.price
      return { ...item, qty: safeQty, quantity: safeQty, total_amt: total, total_cost: total }
    })
    setCartItems(updated)
    localStorage.setItem('agrimart_cart_items', JSON.stringify(updated.filter(i => !i.from_db)))
  }

  const removeItem = (itemId) => {
    const updated = cartItems.filter(item => String(item.id) !== String(itemId))
    setCartItems(updated)
    localStorage.setItem('agrimart_cart_items', JSON.stringify(updated.filter(i => !i.from_db)))
  }

  const subtotal = cartItems.reduce((sum, item) => sum + (Number(item.price) * Number(item.qty)), 0)
  const platformFee = Math.round(subtotal * 0.015)
  const total = subtotal + platformFee

  const ensureNegotiationState = (item) => {
    const key = String(item.id)
    if (!negotiations[key]) {
      return {
        offer: String(Math.max(1, Math.round(Number(item.price) * 0.9))),
        loading: false,
        display: null,
        failed: false,
      }
    }
    return negotiations[key]
  }

  const setNegotiationState = (item, patch) => {
    const key = String(item.id)
    setNegotiations(prev => ({
      ...prev,
      [key]: { ...ensureNegotiationState(item), ...patch }
    }))
  }

  const handleSuggestCounter = async (item) => {
    const current = ensureNegotiationState(item)
    setNegotiationState(item, { loading: true, failed: false, display: null })
    try {
      const raw = await fetchNegotiationSuggestion({
        listing_id: item.listing_id ?? item.id,
        asking_price: Number(item.price),
        buyer_offer: Number(current.offer),
        district: item.district,
        crop_type: item.crop_type,
      })
      const display = negotiationDisplay(raw, Number(item.price), Number(current.offer))
      if (!display) throw new Error('degraded')
      setNegotiationState(item, { loading: false, display })
    } catch {
      setNegotiationState(item, { loading: false, failed: true })
    }
  }

  const handleLockEscrow = async () => {
    if (cartItems.length === 0) {
      toast.warning(t('common:cart.cartEmpty'))
      return
    }
    setSubmitting(true)
    try {
      const activeRaw = localStorage.getItem('agrimart_active_orders')
      const existingActive = activeRaw ? JSON.parse(activeRaw) : []

      const createdOrders = []
      for (const item of cartItems) {
        const listingId = item.listing_id ?? item.id
        const orderAmt = Number(item.price) * Number(item.qty)
        let orderPayload = {
          id: `ORD-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
          buyer_id: user?.id || 'demo-buyer',
          farmer_id: item.farmer_id || 'demo-farmer',
          listing_id: listingId,
          crop_type: item.crop_type,
          qty: Number(item.qty),
          price_per_kg: Number(item.price),
          total_amt: orderAmt,
          status: 'Pending',
          escrow_status: 'Locked',
          district: item.district,
          farmer_name: item.farmer_name,
          created_at: new Date().toISOString()
        }

        if (user?.id && !String(listingId).startsWith('cat-') && !String(listingId).startsWith('local-')) {
          try {
            const { data: inserted, error: insertError } = await supabase
              .from('orders')
              .insert({
                buyer_id: user.id,
                farmer_id: item.farmer_id,
                listing_id: listingId,
                qty: Number(item.qty),
                total_amt: orderAmt,
                status: 'Pending'
              })
              .select()
              .single()

            if (!insertError && inserted?.id) {
              orderPayload = {
                ...orderPayload,
                id: inserted.id,
                status: inserted.status || 'Pending',
                created_at: inserted.created_at || orderPayload.created_at
              }
            }
          } catch {
            // Keep localStorage order continuity
          }
        }
        createdOrders.push(normalizeOrder(orderPayload))
      }

      localStorage.setItem('agrimart_active_orders', JSON.stringify([...createdOrders, ...existingActive]))
      localStorage.removeItem('agrimart_cart_items')
      setCartItems([])
      setEscrowDone(true)
      toast.success(t('common:cart.orderSuccess'))
    } catch {
      toast.error(t('common:cart.orderFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  if (escrowDone) {
    return (
      <div className="max-w-xl mx-auto py-12">
        <div className="plane-1 p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-canopy-tint border border-canopy/20 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7 text-status-verified" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-loam">
              {t('common:cart.escrowLocked')}
            </h2>
            <p className="text-sm text-muted mt-2">
              {t('common:cart.escrowLockedDesc')}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              onClick={() => navigate('/buyer/orders')}
              className="btn-canopy text-sm inline-flex items-center justify-center gap-2"
            >
              <span>{t('common:cart.trackOrders')}</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <Link
              to="/buyer/market"
              className="px-4 py-2.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-sm font-medium text-loam"
            >
              {t('common:cart.continueBrowsing')}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('common:cart.escrowCheckout')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">
            {t('common:cart.title')}
          </h1>
          <p className="text-sm text-muted mt-1">
            {formatLocalizedNumber(cartItems.length, i18n.language)} {t('common:cart.itemsReady')}
          </p>
        </div>
        <Link
          to="/buyer/market"
          className="text-sm font-medium text-canopy hover:underline"
        >
          {t('common:cart.browseCatalog')}
        </Link>
      </div>

      {loading ? (
        <div className="plane-1 p-12 text-center text-muted text-sm">{t('common:cart.loadingCart')}</div>
      ) : cartItems.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-muted mx-auto" strokeWidth={1.5} />
          <div>
            <h3 className="font-display text-xl font-semibold text-loam">
              {t('common:cart.emptyCart')}
            </h3>
            <p className="text-sm text-muted mt-1">
              {t('common:cart.emptyCartDesc')}
            </p>
          </div>
          <Link to="/buyer/market" className="btn-canopy text-sm inline-flex items-center gap-2">
            {t('common:cart.browseCatalog')}
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Cart Lines */}
          <div className="lg:col-span-8 space-y-4">
            {cartItems.map((item) => (
              <div key={item.id} className="plane-1 p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                <div className="w-full sm:w-28 shrink-0">
                  <CropImage cropType={item.crop_type} alt={translateCrop(td, item.crop_type)} aspectRatio="4/3" />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-lg font-semibold text-loam">{translateCrop(td, item.crop_type)}</h3>
                    <GradeBadge grade={item.ai_grade || 'A'} />
                  </div>
                  <p className="text-xs text-muted">
                    {item.farmer_name} — {translateDistrict(td, item.district)}
                  </p>
                  <p className="text-xs font-mono text-canopy num-tabular">
                    ₹{formatLocalizedNumber(item.price, i18n.language)} / {t('common:cart.kg')}
                  </p>

                  {(() => {
                    const state = ensureNegotiationState(item)
                    return (
                      <div className="pt-2 space-y-2 border-t border-hairline">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                            {t('negotiation.offerLabel')}
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="0.5"
                            value={state.offer}
                            onChange={(e) => setNegotiationState(item, { offer: e.target.value, display: null, failed: false })}
                            className="w-24 px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline text-xs text-loam num-tabular focus:outline-none focus:border-canopy"
                          />
                          <button
                            type="button"
                            onClick={() => handleSuggestCounter(item)}
                            disabled={state.loading}
                            className="px-3 py-1.5 rounded-lg border border-canopy/25 bg-canopy-tint text-canopy text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {state.loading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                            )}
                            {t('negotiation.suggest')}
                          </button>
                        </div>
                        {state.display && (
                          <div className="p-3 rounded-xl bg-oat border border-hairline space-y-1">
                            <p className="text-xs font-semibold text-canopy num-tabular">
                              {t('negotiation.suggested', { price: state.display.counter_label })}
                            </p>
                            {state.display.median_label && (
                              <p className="text-[11px] text-muted num-tabular">
                                {t('negotiation.marketMedian', { price: state.display.median_label })}
                              </p>
                            )}
                            {state.display.rationale && (
                              <p className="text-xs text-loam">{state.display.rationale}</p>
                            )}
                          </div>
                        )}
                        {state.failed && (
                          <p className="text-[11px] text-muted">{t('negotiation.failed')}</p>
                        )}
                      </div>
                    )
                  })()}
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                  <div className="inline-flex items-center border border-hairline rounded-lg bg-canvas">
                    <button
                      type="button"
                      onClick={() => updateItemQty(item.id, Number(item.qty) - 10)}
                      aria-label={t('common:cart.decreaseQty')}
                      className="p-2 text-muted hover:text-loam"
                    >
                      <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                    <span className="px-3 text-xs font-mono font-semibold text-loam num-tabular">
                      {formatLocalizedNumber(item.qty, i18n.language)} {t('common:cart.kg')}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateItemQty(item.id, Number(item.qty) + 10)}
                      aria-label={t('common:cart.increaseQty')}
                      className="p-2 text-muted hover:text-loam"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>

                  <div className="text-right min-w-[90px]">
                    <p className="font-mono text-base font-bold text-loam num-tabular">
                      ₹{formatLocalizedNumber(Number(item.price) * Number(item.qty), i18n.language)}
                    </p>
                    <p className="text-[11px] text-muted">{t('common:cart.total')}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={t('common:cart.removeItem')}
                    className="p-2 rounded-lg text-muted hover:text-status-dispute hover:bg-status-dispute/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Right: Escrow Summary */}
          <div className="lg:col-span-4 plane-1 p-6 space-y-5">
            <div className="flex items-center gap-2.5 border-b border-hairline pb-3">
              <ShieldCheck className="w-5 h-5 text-canopy" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-semibold text-loam">
                {t('common:cart.escrowSummary')}
              </h2>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">{t('common:cart.subtotal')}</span>
                <span className="font-mono font-medium text-loam num-tabular">
                  ₹{formatLocalizedNumber(subtotal, i18n.language)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('common:cart.platformFee')}</span>
                <span className="font-mono font-medium text-loam num-tabular">
                  ₹{formatLocalizedNumber(platformFee, i18n.language)}
                </span>
              </div>
              <div className="pt-3 border-t border-hairline flex justify-between items-baseline">
                <span className="font-semibold text-loam">{t('common:cart.totalAmount')}</span>
                <span className="font-mono text-2xl font-bold text-canopy num-tabular">
                  ₹{formatLocalizedNumber(total, i18n.language)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLockEscrow}
              disabled={submitting}
              className="w-full btn-canopy py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  <span>{t('common:cart.securingEscrow')}</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" strokeWidth={1.75} />
                  <span>{t('common:cart.lockEscrow')}</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-muted leading-relaxed">
              {t('common:cart.escrowNote')}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default NegotiationCart
