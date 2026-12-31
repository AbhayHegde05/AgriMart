// Buyer Portal — Produce Listing Detail & Order Commitment
import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { CropImage, GradeBadge } from '../../components/ui'
import { getAPMCBenchmark } from '../../lib/cropImages'
import FarmerConnectModal from '../../components/farmer/FarmerConnectModal'
import {
  ArrowLeft, MapPin, ShieldCheck, Users, TrendingDown,
  ShoppingCart, MessageSquare, CheckCircle2, Truck, Lock
} from 'lucide-react'

const DEFAULT_ITEMS = {
  'cat-1': {
    id: 'cat-1',
    crop_type: 'Tomato',
    price: 24,
    qty_avail: 450,
    ai_grade: 'A+',
    pooling_enabled: true,
    min_b2b_qty: 100,
    district: 'Kolar',
    description: 'Freshly harvested Kolar Roma tomatoes, sorted and packed in ventilated 25 kg crates ready for same-day cold-chain dispatch.',
    farmers: { full_name: 'Ramesh Gowda', district: 'Kolar', is_verified: true, trust_score: 96 }
  },
  'cat-2': {
    id: 'cat-2',
    crop_type: 'Onion',
    price: 28,
    qty_avail: 1200,
    ai_grade: 'A',
    pooling_enabled: true,
    min_b2b_qty: 200,
    district: 'Nashik',
    description: 'Cured Nashik red onions with low moisture retention, ideal for wholesale storage and inter-state mandi distribution.',
    farmers: { full_name: 'Suresh Patil', district: 'Nashik', is_verified: true, trust_score: 94 }
  },
  'cat-3': {
    id: 'cat-3',
    crop_type: 'Wheat',
    price: 27,
    qty_avail: 2500,
    ai_grade: 'A',
    pooling_enabled: false,
    min_b2b_qty: 250,
    district: 'Ludhiana',
    description: 'Clean sharbati wheat grain screened for uniform kernel size and moisture below 11.5%.',
    farmers: { full_name: 'Harpreet Singh', district: 'Ludhiana', is_verified: true, trust_score: 95 }
  },
  'cat-4': {
    id: 'cat-4',
    crop_type: 'Potato',
    price: 21,
    qty_avail: 850,
    ai_grade: 'A',
    pooling_enabled: true,
    min_b2b_qty: 150,
    district: 'Agra',
    description: 'Soil-brushed table potatoes graded for uniform sizing and bruise-free transport.',
    farmers: { full_name: 'Mahesh Verma', district: 'Agra', is_verified: true, trust_score: 92 }
  },
  'cat-5': {
    id: 'cat-5',
    crop_type: 'Rice',
    price: 44,
    qty_avail: 1800,
    ai_grade: 'A+',
    pooling_enabled: false,
    min_b2b_qty: 200,
    district: 'Mandya',
    description: 'Aged Sona Masoori rice milled cleanly with minimal broken grain percentage.',
    farmers: { full_name: 'Kiran Kumar', district: 'Mandya', is_verified: true, trust_score: 97 }
  },
  'cat-6': {
    id: 'cat-6',
    crop_type: 'Mango',
    price: 88,
    qty_avail: 320,
    ai_grade: 'A+',
    pooling_enabled: true,
    min_b2b_qty: 50,
    district: 'Ratnagiri',
    description: 'Naturally ripened Alphonso mangoes harvested at peak Brix sweetness and packed in cushioned trays.',
    farmers: { full_name: 'Prakash Desai', district: 'Ratnagiri', is_verified: true, trust_score: 98 }
  }
}

function ListingDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()

  const [listing, setListing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [qty, setQty] = useState(50)
  const [joinPool, setJoinPool] = useState(false)
  const [showConnect, setShowConnect] = useState(false)

  useEffect(() => {
    loadListing()
  }, [id])

  const loadListing = async () => {
    setLoading(true)
    try {
      try {
        const { data, error } = await supabase
          .from('produce_listings')
          .select('*, farmers(*)')
          .eq('id', id)
          .single()

        if (!error && data) {
          setListing(data)
          setQty(Math.min(50, data.qty_avail || 50))
          return
        }
      } catch {
        // Fall back to cached/default listing data below
      }

      try {
        const localRaw = localStorage.getItem('agrimart_custom_listings')
        const localListings = localRaw ? JSON.parse(localRaw) : []
        const localMatch = localListings.find(item => String(item.id) === String(id))

        if (localMatch) {
          setListing(localMatch)
          setQty(Math.min(50, localMatch.qty_avail || 50))
          return
        }
      } catch {
        // Ignore malformed cache and use defaults
      }

      const fallback = DEFAULT_ITEMS[id] || DEFAULT_ITEMS['cat-1']
      setListing(fallback)
      setQty(Math.min(50, fallback.qty_avail || 50))
    } finally {
      setLoading(false)
    }
  }

  const handleAddToCart = () => {
    if (!listing) return
    const safeQty = Math.max(1, Math.min(Number(qty) || 1, listing.qty_avail || 1000))
    const existingRaw = localStorage.getItem('agrimart_cart_items')
    const existing = existingRaw ? JSON.parse(existingRaw) : []

    const filtered = existing.filter(item => String(item.id) !== String(listing.id))
    const cartEntry = {
      id: listing.id,
      farmer_id: listing.farmer_id || listing.farmers?.id || null,
      crop_type: listing.crop_type,
      price: Number(listing.price),
      qty: safeQty,
      qty_avail: listing.qty_avail,
      ai_grade: listing.ai_grade || 'A',
      district: listing.district || listing.farmers?.district || 'Karnataka',
      farmer_name: listing.farmers?.full_name || 'Verified Farmer',
      pooling_joined: joinPool,
      buyer_id: user?.id || null
    }

    localStorage.setItem('agrimart_cart_items', JSON.stringify([cartEntry, ...filtered]))
    toast.success(`Added ${safeQty} kg of ${listing.crop_type} to procurement cart.`)
    navigate('/buyer/cart')
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-6 w-32 bg-oat rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 aspect-[4/3] bg-oat rounded-xl animate-pulse" />
          <div className="lg:col-span-5 h-96 bg-oat rounded-xl animate-pulse" />
        </div>
      </div>
    )
  }

  if (!listing) {
    return (
      <div className="plane-1 p-12 text-center">
        <p className="text-loam font-medium">Harvest lot not found.</p>
        <Link to="/buyer/market" className="btn-canopy mt-4 inline-block text-sm">Back to Catalogue</Link>
      </div>
    )
  }

  const apmc = getAPMCBenchmark(listing.crop_type, listing.price)
  const district = listing.district || listing.farmers?.district || 'Karnataka'
  const farmerName = listing.farmers?.full_name || 'Verified Farmer'
  const totalEstimate = Math.round((Number(qty) || 0) * Number(listing.price || 0))
  const qtyPresets = [25, 50, 100, 250].filter(v => v <= (listing.qty_avail || 500))

  return (
    <div className="space-y-6 pb-16">
      <Link
        to="/buyer/market"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-canopy transition-colors"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
        Back to Marketplace Catalogue
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Editorial Photo & Provenance */}
        <div className="lg:col-span-7 space-y-6">
          <div className="plane-1 overflow-hidden">
            <CropImage
              cropType={listing.crop_type}
              alt={listing.crop_type}
              aspectRatio="4/3"
              className="rounded-none"
            />
          </div>

          <div className="plane-1 p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-loam">Harvest Quality & Provenance</h2>
            <p className="text-sm text-muted leading-relaxed">
              {listing.description || 'Fresh farm-gate harvest inspected through AgriMart quality checks and dispatched directly from the producing district.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-hairline">
              <div className="p-3.5 rounded-lg bg-oat">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Origin District</p>
                <p className="text-sm font-semibold text-loam mt-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                  {district}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-oat">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Farmer Trust</p>
                <p className="text-sm font-semibold text-loam mt-1 flex items-center gap-1.5 num-tabular">
                  <ShieldCheck className="w-4 h-4 text-status-verified" strokeWidth={1.75} />
                  {listing.farmers?.trust_score || 95}/100 Verified
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-oat">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Fulfillment</p>
                <p className="text-sm font-semibold text-loam mt-1 flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-terracotta" strokeWidth={1.75} />
                  Escrow Protected
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Pricing & Order Commitment */}
        <div className="lg:col-span-5 space-y-5">
          <div className="plane-1 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Direct Farm Lot</p>
                <h1 className="font-display text-3xl font-semibold text-loam mt-1">{listing.crop_type}</h1>
                <p className="text-xs text-muted mt-1">Supplied by {farmerName}</p>
              </div>
              <GradeBadge grade={listing.ai_grade || 'A'} />
            </div>

            <div className="p-4 rounded-xl bg-oat border border-hairline flex items-baseline justify-between">
              <div>
                <span className="font-mono text-3xl font-bold text-loam num-tabular">₹{listing.price}</span>
                <span className="text-sm text-muted ml-1">/ kg</span>
              </div>
              <div className="text-right">
                <span className="text-xs font-mono font-semibold text-loam num-tabular">{listing.qty_avail} kg</span>
                <p className="text-[11px] text-muted">Available</p>
              </div>
            </div>

            {/* APMC Benchmark Card */}
            <div className="p-4 rounded-xl bg-canopy-tint border border-canopy/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <TrendingDown className="w-5 h-5 text-canopy shrink-0" strokeWidth={1.75} />
                <div>
                  <p className="text-xs font-semibold text-canopy">{apmc.badgeText}</p>
                  <p className="text-[11px] text-muted num-tabular">
                    Regional APMC benchmark: ₹{apmc.benchmark}/kg
                  </p>
                </div>
              </div>
              <span className="font-mono text-sm font-bold text-canopy num-tabular">
                {apmc.diffPercent}%
              </span>
            </div>

            {/* Quantity Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Order Quantity (kg)
                </label>
                <span className="text-xs text-muted num-tabular">Max {listing.qty_avail} kg</span>
              </div>

              <input
                type="number"
                min={1}
                max={listing.qty_avail}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(Number(e.target.value) || 1, listing.qty_avail)))}
                className="w-full px-4 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-base font-semibold text-loam num-tabular focus:outline-none focus:ring-2 focus:ring-canopy/20 focus:border-canopy"
              />

              {qtyPresets.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {qtyPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQty(preset)}
                      className={`px-3 py-1 rounded-md text-xs font-mono font-medium num-tabular border transition-colors ${
                        Number(qty) === preset
                          ? 'bg-canopy text-white border-canopy'
                          : 'bg-surface border-hairline text-loam hover:bg-oat'
                      }`}
                    >
                      {preset} kg
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Group Buying Pool Option */}
            {listing.pooling_enabled && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-hairline bg-canvas cursor-pointer hover:bg-oat/60 transition-colors">
                <input
                  type="checkbox"
                  checked={joinPool}
                  onChange={(e) => setJoinPool(e.target.checked)}
                  className="mt-0.5 rounded border-hairline text-canopy focus:ring-canopy"
                />
                <div className="text-xs">
                  <p className="font-semibold text-loam flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} />
                    Join Regional Group-Buying Pool
                  </p>
                  <p className="text-muted mt-0.5">
                    Combine logistics with nearby buyers to reduce freight cost per kg.
                  </p>
                </div>
              </label>
            )}

            {/* Total & Actions */}
            <div className="pt-3 border-t border-hairline space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">Estimated Lot Subtotal</span>
                <span className="font-mono text-xl font-bold text-loam num-tabular">
                  ₹{totalEstimate.toLocaleString('en-IN')}
                </span>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className="w-full btn-canopy py-3 text-sm inline-flex items-center justify-center gap-2"
              >
                <ShoppingCart className="w-4 h-4" strokeWidth={1.75} />
                Add to Procurement Cart
              </button>

              <button
                type="button"
                onClick={() => setShowConnect(true)}
                className="w-full py-2.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-sm font-medium text-loam inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                Connect with {farmerName}
              </button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-muted pt-1">
                <Lock className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                <span>Funds held safely in AgriMart Escrow until physical delivery check</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-status-verified" strokeWidth={1.75} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {showConnect && (
        <FarmerConnectModal
          listing={listing}
          onClose={() => setShowConnect(false)}
        />
      )}
    </div>
  )
}

export default ListingDetail
