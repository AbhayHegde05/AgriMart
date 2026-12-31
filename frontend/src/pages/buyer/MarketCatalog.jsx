// Buyer Portal — Market Catalogue (Editorial Agricultural Commerce Grid)
import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { CropImage, GradeBadge } from '../../components/ui'
import { getAPMCBenchmark } from '../../lib/cropImages'
import FarmerConnectModal from '../../components/farmer/FarmerConnectModal'
import AgriGeminiVoiceAssistant from '../../components/ai/AgriGeminiVoiceAssistant'
import {
  Search, Mic, MicOff, SlidersHorizontal, MapPin, ShieldCheck,
  Users, Building2, ShoppingBag, MessageSquare, ArrowUpRight, X, TrendingDown
} from 'lucide-react'

const DEFAULT_CATALOG = [
  {
    id: 'cat-1',
    crop_type: 'Tomato',
    price: 24,
    qty_avail: 450,
    qty_reserved: 80,
    ai_grade: 'A+',
    pooling_enabled: true,
    min_b2b_qty: 100,
    district: 'Kolar',
    harvest_date: 'Today, 06:00 AM',
    farmers: { full_name: 'Ramesh Gowda', district: 'Kolar', is_verified: true }
  },
  {
    id: 'cat-2',
    crop_type: 'Onion',
    price: 28,
    qty_avail: 1200,
    qty_reserved: 300,
    ai_grade: 'A',
    pooling_enabled: true,
    min_b2b_qty: 200,
    district: 'Nashik',
    harvest_date: 'Yesterday',
    farmers: { full_name: 'Suresh Patil', district: 'Nashik', is_verified: true }
  },
  {
    id: 'cat-3',
    crop_type: 'Wheat',
    price: 27,
    qty_avail: 2500,
    qty_reserved: 500,
    ai_grade: 'A',
    pooling_enabled: false,
    min_b2b_qty: 250,
    district: 'Ludhiana',
    harvest_date: '2 days ago',
    farmers: { full_name: 'Harpreet Singh', district: 'Ludhiana', is_verified: true }
  },
  {
    id: 'cat-4',
    crop_type: 'Potato',
    price: 21,
    qty_avail: 850,
    qty_reserved: 120,
    ai_grade: 'A',
    pooling_enabled: true,
    min_b2b_qty: 150,
    district: 'Agra',
    harvest_date: 'Today, 05:30 AM',
    farmers: { full_name: 'Mahesh Verma', district: 'Agra', is_verified: true }
  },
  {
    id: 'cat-5',
    crop_type: 'Rice',
    price: 44,
    qty_avail: 1800,
    qty_reserved: 400,
    ai_grade: 'A+',
    pooling_enabled: false,
    min_b2b_qty: 200,
    district: 'Mandya',
    harvest_date: 'Yesterday',
    farmers: { full_name: 'Kiran Kumar', district: 'Mandya', is_verified: true }
  },
  {
    id: 'cat-6',
    crop_type: 'Mango',
    price: 88,
    qty_avail: 320,
    qty_reserved: 45,
    ai_grade: 'A+',
    pooling_enabled: true,
    min_b2b_qty: 50,
    district: 'Ratnagiri',
    harvest_date: 'Today, 07:15 AM',
    farmers: { full_name: 'Prakash Desai', district: 'Ratnagiri', is_verified: true }
  }
]

function MarketCatalog() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()

  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('all')
  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [connectListing, setConnectListing] = useState(null)

  const [filters, setFilters] = useState({
    crop: '',
    district: '',
    minPrice: '',
    maxPrice: '',
    grade: '',
    pooling: false,
    sortBy: 'recommended'
  })

  useEffect(() => {
    fetchCatalog()
  }, [])

  const fetchCatalog = async () => {
    setLoading(true)
    try {
      const localRaw = localStorage.getItem('agrimart_custom_listings')
      const localListings = localRaw ? JSON.parse(localRaw) : []

      const { data, error } = await supabase
        .from('produce_listings')
        .select('*, farmers(full_name, district, is_verified)')
        .gt('qty_avail', 0)
        .order('created_at', { ascending: false })

      if (!error && data && data.length > 0) {
        const remoteIds = new Set(data.map((item) => item.id))
        setListings([...localListings.filter((item) => !remoteIds.has(item.id)), ...data])
      } else {
        const localIds = new Set(localListings.map((item) => item.id))
        setListings([...localListings, ...DEFAULT_CATALOG.filter((item) => !localIds.has(item.id))])
      }
    } catch {
      const localRaw = localStorage.getItem('agrimart_custom_listings')
      const localListings = localRaw ? JSON.parse(localRaw) : []
      const localIds = new Set(localListings.map((item) => item.id))
      setListings([...localListings, ...DEFAULT_CATALOG.filter((item) => !localIds.has(item.id))])
    } finally {
      setLoading(false)
    }
  }

  const processSpokenVoiceQuery = (transcript) => {
    const clean = transcript.toLowerCase()
    setSearch(transcript)

    const knownCrops = ['tomato', 'onion', 'wheat', 'potato', 'rice', 'mango', 'chilli']
    const matchedCrop = knownCrops.find(c => clean.includes(c))
    if (matchedCrop) {
      setFilters(prev => ({ ...prev, crop: matchedCrop }))
    }

    const priceMatch = clean.match(/under\s+(\d+)|below\s+(\d+)|less than\s+(\d+)/)
    if (priceMatch) {
      const cap = priceMatch[1] || priceMatch[2] || priceMatch[3]
      setFilters(prev => ({ ...prev, maxPrice: cap }))
    }

    if (clean.includes('pool') || clean.includes('group')) {
      setActiveTab('pooling')
    }
  }

  const toggleVoiceSearch = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.warning('Voice search requires a Chromium-based browser.')
      return
    }
    if (isListening) {
      setIsListening(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = 'en-IN'
    recognition.interimResults = false
    setIsListening(true)

    recognition.onresult = (event) => {
      const spoken = event.results[0][0].transcript
      processSpokenVoiceQuery(spoken)
      toast.success(`Filtered for "${spoken}"`)
    }
    recognition.onerror = () => {
      setIsListening(false)
    }
    recognition.onend = () => {
      setIsListening(false)
    }
    recognition.start()
  }

  const clearFilters = () => {
    setSearch('')
    setActiveTab('all')
    setFilters({
      crop: '',
      district: '',
      minPrice: '',
      maxPrice: '',
      grade: '',
      pooling: false,
      sortBy: 'recommended'
    })
  }

  const filteredListings = useMemo(() => {
    let result = [...listings]

    if (activeTab === 'pooling') {
      result = result.filter(i => i.pooling_enabled)
    } else if (activeTab === 'b2b') {
      result = result.filter(i => (i.qty_avail || 0) >= 200)
    } else if (activeTab === 'b2c') {
      result = result.filter(i => (i.qty_avail || 0) < 500 || !i.min_b2b_qty || i.min_b2b_qty <= 100)
    }

    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(i =>
        (i.crop_type || '').toLowerCase().includes(q) ||
        (i.district || i.farmers?.district || '').toLowerCase().includes(q) ||
        (i.farmers?.full_name || '').toLowerCase().includes(q)
      )
    }

    if (filters.crop) {
      result = result.filter(i => (i.crop_type || '').toLowerCase().includes(filters.crop.toLowerCase()))
    }
    if (filters.district) {
      result = result.filter(i =>
        (i.district || i.farmers?.district || '').toLowerCase().includes(filters.district.toLowerCase())
      )
    }
    if (filters.grade) {
      result = result.filter(i => (i.ai_grade || 'A') === filters.grade)
    }
    if (filters.minPrice) {
      result = result.filter(i => Number(i.price) >= Number(filters.minPrice))
    }
    if (filters.maxPrice) {
      result = result.filter(i => Number(i.price) <= Number(filters.maxPrice))
    }
    if (filters.pooling) {
      result = result.filter(i => i.pooling_enabled)
    }

    if (filters.sortBy === 'price-asc') {
      result.sort((a, b) => Number(a.price) - Number(b.price))
    } else if (filters.sortBy === 'price-desc') {
      result.sort((a, b) => Number(b.price) - Number(a.price))
    } else if (filters.sortBy === 'qty-desc') {
      result.sort((a, b) => Number(b.qty_avail) - Number(a.qty_avail))
    }

    return result
  }, [listings, activeTab, search, filters])

  const tabs = [
    { id: 'all', label: t('market.allProduce', 'All Harvest Lots'), icon: ShoppingBag },
    { id: 'pooling', label: t('market.groupBuying', 'Group-Buying Pools'), icon: Users },
    { id: 'b2b', label: 'Wholesale B2B', icon: Building2 },
    { id: 'b2c', label: 'Direct Retail', icon: ShieldCheck }
  ]

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Direct Farm Procurement</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-loam tracking-tight mt-1">
            {t('market.title', 'Verified Mandi Catalogue')}
          </h1>
          <p className="text-sm text-muted mt-1">
            {t('market.subtitle', 'Compare farm-gate harvest lots directly against daily APMC mandi benchmarks.')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3.5 py-2 rounded-lg bg-oat border border-hairline text-xs text-loam font-medium num-tabular">
            {filteredListings.length} active lots
          </div>
          <Link to="/buyer/cart" className="btn-canopy text-sm inline-flex items-center gap-2">
            <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
            Procurement Cart
          </Link>
        </div>
      </div>

      {/* Search + Voice + Filter Controls */}
      <div className="plane-1 p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('market.searchPlaceholder', 'Search crop, district, or farmer name...')}
              className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-canopy/20 focus:border-canopy"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-loam"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceSearch}
              className={`px-3.5 py-2.5 rounded-lg border text-sm font-medium inline-flex items-center gap-2 transition-colors ${
                isListening
                  ? 'bg-terracotta/10 border-terracotta text-terracotta'
                  : 'bg-surface border-hairline text-loam hover:bg-oat'
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="w-4 h-4" strokeWidth={1.75} />
                  <span>Listening...</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                  <span>Voice Filter</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`px-3.5 py-2.5 rounded-lg border text-sm font-medium inline-flex items-center gap-2 transition-colors ${
                showFilters
                  ? 'bg-canopy-tint border-canopy/30 text-canopy'
                  : 'bg-surface border-hairline text-loam hover:bg-oat'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-canopy text-white'
                    : 'bg-oat text-muted hover:text-loam'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Collapsible Filter Bar */}
        {showFilters && (
          <div className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">District</label>
              <input
                type="text"
                value={filters.district}
                onChange={(e) => setFilters({ ...filters, district: e.target.value })}
                placeholder="e.g. Kolar, Nashik"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">AI Grade</label>
              <select
                value={filters.grade}
                onChange={(e) => setFilters({ ...filters, grade: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              >
                <option value="">All Grades</option>
                <option value="A+">Grade A+</option>
                <option value="A">Grade A</option>
                <option value="B">Grade B</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">Max Price (₹/kg)</label>
              <input
                type="number"
                value={filters.maxPrice}
                onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                placeholder="e.g. 40"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam num-tabular focus:outline-none focus:border-canopy"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">Sort By</label>
              <select
                value={filters.sortBy}
                onChange={(e) => setFilters({ ...filters, sortBy: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              >
                <option value="recommended">Recommended</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="qty-desc">Highest Quantity</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={clearFilters}
                className="w-full px-3 py-2 rounded-lg border border-hairline bg-oat text-xs font-medium text-loam hover:bg-hairline/50 transition-colors"
              >
                Reset All Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Catalogue Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="plane-1 overflow-hidden">
              <div className="aspect-[4/3] bg-oat animate-pulse" />
              <div className="p-5 space-y-3">
                <div className="h-5 w-1/2 bg-oat rounded animate-pulse" />
                <div className="h-4 w-3/4 bg-oat rounded animate-pulse" />
                <div className="h-9 w-full bg-oat rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="plane-1 p-12 text-center">
          <ShoppingBag className="w-10 h-10 text-muted mx-auto mb-3" strokeWidth={1.5} />
          <h3 className="font-display text-xl font-semibold text-loam">No matching harvest lots found</h3>
          <p className="text-sm text-muted mt-1 mb-5">
            Try clearing active price or district filters to view all verified farm listings.
          </p>
          <button onClick={clearFilters} className="btn-canopy text-sm">
            View Full Catalogue
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredListings.map((item) => {
            const apmc = getAPMCBenchmark(item.crop_type, item.price)
            const district = item.district || item.farmers?.district || 'Karnataka'
            const farmerName = item.farmers?.full_name || 'Verified Farmer'
            const isVerified = item.farmers?.is_verified ?? true

            return (
              <div key={item.id} className="plane-interactive overflow-hidden flex flex-col">
                <CropImage
                  cropType={item.crop_type}
                  alt={item.crop_type}
                  aspectRatio="4/3"
                  className="rounded-none border-b border-hairline"
                />

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-xl font-semibold text-loam leading-snug">
                          {item.crop_type}
                        </h3>
                        <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-canopy shrink-0" strokeWidth={1.75} />
                          <span>{district}</span>
                          <span className="text-hairline px-1">/</span>
                          <span>{farmerName}</span>
                          {isVerified && (
                            <ShieldCheck className="w-3.5 h-3.5 text-status-verified shrink-0 ml-0.5" strokeWidth={1.75} />
                          )}
                        </p>
                      </div>
                      <GradeBadge grade={item.ai_grade || 'A'} />
                    </div>

                    {/* APMC Comparison & Pooling Badges */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-canopy-tint text-canopy text-xs font-medium num-tabular">
                        <TrendingDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                        {apmc.badgeText}
                      </span>
                      {item.pooling_enabled && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-oat border border-hairline text-loam text-xs font-medium">
                          <Users className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} />
                          Pool Eligible
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Price & Availability Row */}
                  <div className="pt-3 border-t border-hairline space-y-3">
                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="font-mono text-2xl font-bold text-loam num-tabular">
                          ₹{item.price}
                        </span>
                        <span className="text-xs text-muted ml-1">/ kg</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-mono font-semibold text-loam num-tabular">
                          {item.qty_avail} kg
                        </p>
                        <p className="text-[11px] text-muted">Available stock</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/buyer/listing/${item.id}`}
                        className="flex-1 btn-canopy text-xs py-2.5 inline-flex items-center justify-center gap-1.5"
                      >
                        <span>Inspect & Order</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConnectListing(item)}
                        aria-label={`Message ${farmerName}`}
                        className="p-2.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-loam transition-colors"
                      >
                        <MessageSquare className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {connectListing && (
        <FarmerConnectModal
          listing={connectListing}
          onClose={() => setConnectListing(null)}
        />
      )}

      <AgriGeminiVoiceAssistant
        user={user}
        userRole="buyer"
        onVoiceFilter={(query) => processSpokenVoiceQuery(query)}
      />
    </div>
  )
}

export default MarketCatalog
