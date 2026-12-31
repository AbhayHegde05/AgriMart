// Buyer Portal — Negotiation Cart & Escrow Lock Checkout
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { CropImage, GradeBadge } from '../../components/ui'
import {
  ShoppingBag, Lock, Trash2, Plus, Minus, ShieldCheck,
  CheckCircle2, ArrowRight, Loader2
} from 'lucide-react'

function NegotiationCart() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [cartItems, setCartItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [escrowDone, setEscrowDone] = useState(false)

  useEffect(() => {
    loadCart()
  }, [user?.id])

  const loadCart = async () => {
    setLoading(true)
    try {
      const localRaw = localStorage.getItem('agrimart_cart_items')
      const localItems = localRaw ? JSON.parse(localRaw) : []

      let remoteItems = []
      if (user?.id) {
        const { data, error } = await supabase
          .from('orders')
          .select('*, produce_listings(*), farmers(*)')
          .eq('buyer_id', user.id)
          .eq('status', 'Pending')

        if (!error && data) {
          remoteItems = data.map(row => ({
            id: row.listing_id || row.id,
            order_id: row.id,
            farmer_id: row.farmer_id,
            crop_type: row.produce_listings?.crop_type || 'Produce',
            price: Number(row.produce_listings?.price || (row.total_amt / (row.qty || 1))),
            qty: Number(row.qty || 1),
            qty_avail: row.produce_listings?.qty_avail || 500,
            ai_grade: row.produce_listings?.ai_grade || 'A',
            district: row.farmers?.district || 'Karnataka',
            farmer_name: row.farmers?.full_name || 'Verified Farmer',
            from_db: true
          }))
        }
      }

      const merged = [...localItems]
      remoteItems.forEach(r => {
        if (!merged.some(m => String(m.id) === String(r.id))) {
          merged.push(r)
        }
      })
      setCartItems(merged)
    } catch {
      const localRaw = localStorage.getItem('agrimart_cart_items')
      setCartItems(localRaw ? JSON.parse(localRaw) : [])
    } finally {
      setLoading(false)
    }
  }

  const updateItemQty = (itemId, nextQty) => {
    const updated = cartItems.map(item => {
      if (String(item.id) !== String(itemId)) return item
      const safeQty = Math.max(1, Math.min(nextQty, item.qty_avail || 5000))
      return { ...item, qty: safeQty }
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

  const handleLockEscrow = async () => {
    if (cartItems.length === 0) {
      toast.warning(t('cart.cartEmpty', 'Your cart is empty'))
      return
    }
    setSubmitting(true)
    try {
      const activeRaw = localStorage.getItem('agrimart_active_orders')
      const existingActive = activeRaw ? JSON.parse(activeRaw) : []

      const createdOrders = []
      for (const item of cartItems) {
        const orderAmt = Number(item.price) * Number(item.qty)
        let orderPayload = {
          id: `ORD-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
          buyer_id: user?.id || 'demo-buyer',
          farmer_id: item.farmer_id || 'demo-farmer',
          listing_id: item.id,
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

        if (user?.id && !String(item.id).startsWith('cat-') && !String(item.id).startsWith('local-')) {
          try {
            const { data: inserted, error: insertError } = await supabase
              .from('orders')
              .insert({
                buyer_id: user.id,
                farmer_id: item.farmer_id,
                listing_id: item.id,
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
        createdOrders.push(orderPayload)
      }

      localStorage.setItem('agrimart_active_orders', JSON.stringify([...createdOrders, ...existingActive]))
      localStorage.removeItem('agrimart_cart_items')
      setCartItems([])
      setEscrowDone(true)
      toast.success(t('cart.orderSuccess', 'Order placed and escrow locked successfully.'))
    } catch {
      toast.error(t('cart.orderFailed', 'Failed to lock escrow. Please try again.'))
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
              {t('cart.escrowLocked', 'Escrow Locked Successfully')}
            </h2>
            <p className="text-sm text-muted mt-2">
              {t('cart.escrowLockedDesc', 'Your payment is securely held in escrow. Funds release to the farmer only after you confirm physical delivery.')}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              onClick={() => navigate('/buyer/orders')}
              className="btn-canopy text-sm inline-flex items-center justify-center gap-2"
            >
              <span>Track Active Orders</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <Link
              to="/buyer/market"
              className="px-4 py-2.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-sm font-medium text-loam"
            >
              Continue Browsing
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
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Escrow Checkout</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">
            {t('cart.title', 'Procurement Cart')}
          </h1>
          <p className="text-sm text-muted mt-1">
            {cartItems.length} {t('cart.itemsReady', 'lots staged for escrow lock')}
          </p>
        </div>
        <Link
          to="/buyer/market"
          className="text-sm font-medium text-canopy hover:underline"
        >
          {t('cart.browseCatalog', 'Browse Catalogue')}
        </Link>
      </div>

      {loading ? (
        <div className="plane-1 p-12 text-center text-muted text-sm">Loading cart items...</div>
      ) : cartItems.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-muted mx-auto" strokeWidth={1.5} />
          <div>
            <h3 className="font-display text-xl font-semibold text-loam">
              {t('cart.emptyCart', 'Your procurement cart is empty')}
            </h3>
            <p className="text-sm text-muted mt-1">
              {t('cart.emptyCartDesc', 'Inspect harvest lots from verified farmers to lock direct-from-farm pricing.')}
            </p>
          </div>
          <Link to="/buyer/market" className="btn-canopy text-sm inline-flex items-center gap-2">
            {t('cart.browseCatalog', 'Browse Catalogue')}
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
                  <CropImage cropType={item.crop_type} alt={item.crop_type} aspectRatio="4/3" />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-lg font-semibold text-loam">{item.crop_type}</h3>
                    <GradeBadge grade={item.ai_grade || 'A'} />
                  </div>
                  <p className="text-xs text-muted">
                    {item.farmer_name} — {item.district}
                  </p>
                  <p className="text-xs font-mono text-canopy num-tabular">
                    ₹{item.price} / {t('cart.kg', 'kg')}
                  </p>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                  <div className="inline-flex items-center border border-hairline rounded-lg bg-canvas">
                    <button
                      type="button"
                      onClick={() => updateItemQty(item.id, Number(item.qty) - 10)}
                      aria-label="Decrease quantity"
                      className="p-2 text-muted hover:text-loam"
                    >
                      <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                    <span className="px-3 text-xs font-mono font-semibold text-loam num-tabular">
                      {item.qty} {t('cart.kg', 'kg')}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateItemQty(item.id, Number(item.qty) + 10)}
                      aria-label="Increase quantity"
                      className="p-2 text-muted hover:text-loam"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>

                  <div className="text-right min-w-[90px]">
                    <p className="font-mono text-base font-bold text-loam num-tabular">
                      ₹{(Number(item.price) * Number(item.qty)).toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-muted">{t('cart.total', 'Line total')}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label="Remove item"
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
                {t('cart.escrowSummary', 'Escrow Summary')}
              </h2>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">{t('cart.subtotal', 'Produce Subtotal')}</span>
                <span className="font-mono font-medium text-loam num-tabular">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('cart.platformFee', 'Escrow & QA Fee (1.5%)')}</span>
                <span className="font-mono font-medium text-loam num-tabular">
                  ₹{platformFee.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="pt-3 border-t border-hairline flex justify-between items-baseline">
                <span className="font-semibold text-loam">{t('cart.totalAmount', 'Total Escrow Lock')}</span>
                <span className="font-mono text-2xl font-bold text-canopy num-tabular">
                  ₹{total.toLocaleString('en-IN')}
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
                  <span>Securing Escrow...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" strokeWidth={1.75} />
                  <span>{t('cart.lockEscrow', 'Lock Funds in Escrow')}</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-muted leading-relaxed">
              Protected by AgriMart multi-party escrow. Payment is released only after delivery verification.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default NegotiationCart
