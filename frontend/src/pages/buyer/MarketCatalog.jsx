// Buyer Portal — Market Catalogue (Editorial Agricultural Commerce Grid)
import { useState, useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { CropImage, GradeBadge } from '../../components/ui'
import { getAPMCBenchmark } from '../../lib/cropImages'
import {
  translateCrop,
  translateDistrict,
  formatLocalizedNumber,
  localeForLanguage,
  toDataKey,
} from '../../lib/i18nData'
import FarmerConnectModal from '../../components/farmer/FarmerConnectModal'
import PriceInsightsPanel from '../../components/market/PriceInsightsPanel'
import PriceAlerts from '../../components/market/PriceAlerts'
import {
  readSavedSearches, saveSearch, removeSavedSearch, applySavedSearch, savedSearchLabel,
} from '../../lib/savedSearches'
import {
  Search, Mic, MicOff, SlidersHorizontal, MapPin, ShieldCheck,
  Users, Building2, ShoppingBag, MessageSquare, ArrowUpRight, X, TrendingDown,
  Bookmark, BookmarkCheck
} from 'lucide-react'

// Normalizes Devanagari and Kannada digit glyphs to ASCII digits so spoken
// price ceilings from any locale parse into the numeric filter.
function toLatinDigits(text) {
  const map = {
    '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9,
    '೦': 0, '೧': 1, '೨': 2, '೩': 3, '೪': 4, '೫': 5, '೬': 6, '೭': 7, '೮': 8, '೯': 9,
  }
  return String(text).replace(/[०-९೦-೯]/g, (d) => String(map[d]))
}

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
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const { user } = useAuth()
  const toast = useToast()

  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchParams] = useSearchParams()
  const queryParam = searchParams.get('q') || ''
  const [activeTab, setActiveTab] = useState('all')
  const [search, setSearch] = useState(queryParam)

  // Voice agent navigates here with ?q=<crop> — keep the box in sync.
  useEffect(() => {
    if (queryParam) setSearch(queryParam)
  }, [queryParam])
  const [showFilters, setShowFilters] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [connectListing, setConnectListing] = useState(null)
  const [savedSearchList, setSavedSearchList] = useState(() => readSavedSearches())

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

    // Match the spoken crop name in any supported language against the
    // catalog's stored crop types, using each locale's data bundle instead
    // of a fixed English word list.
    const locales = ['en', 'hi', 'kn']
    const cropKeys = [...new Set(listings.map((item) => item.crop_type).filter(Boolean))]
    const spokenCrop = cropKeys.find((cropType) => {
      const key = toDataKey(cropType)
      return locales.some((lang) => {
        const bundle = i18n.getResourceBundle(lang, 'data')
        const localized = bundle?.crops?.[key]
        return localized && clean.includes(String(localized).toLowerCase())
      }) || clean.includes(cropType.toLowerCase())
    })
    if (spokenCrop) {
      setFilters(prev => ({ ...prev, crop: spokenCrop }))
    }

    // Accept price ceilings spoken in English, Hindi, or Kannada, with
    // Latin, Devanagari, and Kannada digits.
    const digits = '0-9०-९೦-೯'
    const priceMatch = clean.match(new RegExp(
      `(?:under|below|less than|कम से|से कम|के नीचे|कडಿಮೆ|ಕಿಂತ)\\s*([${digits}]+)`
    ))
    if (priceMatch) {
      const cap = toLatinDigits(priceMatch[1])
      setFilters(prev => ({ ...prev, maxPrice: cap }))
    }

    if (/(pool|group|समूह|गुट|ಗುಂಪು)/.test(clean)) {
      setActiveTab('pooling')
    }
  }

  const toggleVoiceSearch = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.warning(t('market.voiceUnsupported'))
      return
    }
    if (isListening) {
      setIsListening(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = localeForLanguage(i18n.language)
    recognition.interimResults = false
    setIsListening(true)

    recognition.onresult = (event) => {
      const spoken = event.results[0][0].transcript
      processSpokenVoiceQuery(spoken)
      toast.success(t('market.voiceFiltered', { query: spoken }))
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

  const handleSaveCurrentSearch = () => {
    setSavedSearchList(saveSearch(null, {
      crop: filters.crop,
      district: filters.district,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
    }))
  }

  const handleApplySavedSearch = (entry) => {
    setFilters(prev => ({ ...prev, ...applySavedSearch(entry) }))
  }

  const handleRemoveSavedSearch = (signature) => {
    setSavedSearchList(removeSavedSearch(null, signature))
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
    { id: 'all', label: t('market.tabs.all'), icon: ShoppingBag },
    { id: 'pooling', label: t('market.tabs.pooling'), icon: Users },
    { id: 'b2b', label: t('market.tabs.b2b'), icon: Building2 },
    { id: 'b2c', label: t('market.tabs.b2c'), icon: ShieldCheck }
  ]

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('market.eyebrow')}</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-loam tracking-tight mt-1">
            {t('market.title')}
          </h1>
          <p className="text-sm text-muted mt-1">
            {t('market.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3.5 py-2 rounded-lg bg-oat border border-hairline text-xs text-loam font-medium num-tabular">
            {t('market.activeLots', { count: filteredListings.length })}
          </div>
          <Link to="/buyer/cart" className="btn-canopy text-sm inline-flex items-center gap-2">
            <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
            {t('market.procurementCart')}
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
              placeholder={t('market.searchPlaceholder')}
              className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-canopy/20 focus:border-canopy"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                aria-label={t('market.clearSearch')}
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
                  <span>{t('market.listening')}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                  <span>{t('market.voiceFilter')}</span>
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
              <span>{t('market.filters')}</span>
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
                    ? 'bg-canopy text-accent-ink'
                    : 'bg-oat text-muted hover:text-loam'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Saved Searches */}
        <div className="pt-3 border-t border-hairline space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <Bookmark className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {t('savedSearches.title')}
            </span>
            <button
              type="button"
              onClick={handleSaveCurrentSearch}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hairline bg-oat text-xs font-medium text-loam hover:bg-surface transition-colors"
            >
              <BookmarkCheck className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {t('savedSearches.save')}
            </button>
          </div>
          {savedSearchList.length === 0 ? (
            <p className="text-xs text-muted">{t('savedSearches.empty')}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {savedSearchList.map((entry) => (
                <div
                  key={entry.signature}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-hairline text-xs text-loam"
                >
                  <button
                    type="button"
                    onClick={() => handleApplySavedSearch(entry)}
                    className="font-medium hover:text-canopy"
                  >
                    {savedSearchLabel(entry)}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSavedSearch(entry.signature)}
                    aria-label={t('savedSearches.remove')}
                    className="text-muted hover:text-status-dispute"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Collapsible Filter Bar */}
        {showFilters && (
          <div className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{t('market.district')}</label>
              <input
                type="text"
                value={filters.district}
                onChange={(e) => setFilters({ ...filters, district: e.target.value })}
                placeholder={t('market.districtPlaceholder')}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{t('market.aiGrade')}</label>
              <select
                value={filters.grade}
                onChange={(e) => setFilters({ ...filters, grade: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              >
                <option value="">{t('market.allGrades')}</option>
                <option value="A+">{t('market.gradePlus')}</option>
                <option value="A">{t('market.gradeA')}</option>
                <option value="B">{t('market.gradeB')}</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{t('savedSearches.minPrice')}</label>
                <input
                  type="number"
                  value={filters.minPrice}
                  onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })}
                  placeholder={t('savedSearches.minPricePlaceholder')}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam num-tabular focus:outline-none focus:border-canopy"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{t('market.maxPrice', { unit: t('common:units.kg') })}</label>
                <input
                  type="number"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                  placeholder={t('market.maxPricePlaceholder')}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam num-tabular focus:outline-none focus:border-canopy"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">{t('market.sortBy')}</label>
              <select
                value={filters.sortBy}
                onChange={(e) => setFilters({ ...filters, sortBy: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
              >
                <option value="recommended">{t('market.sortRecommended')}</option>
                <option value="price-asc">{t('market.sortPriceAsc')}</option>
                <option value="price-desc">{t('market.sortPriceDesc')}</option>
                <option value="qty-desc">{t('market.sortQtyDesc')}</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={clearFilters}
                className="w-full px-3 py-2 rounded-lg border border-hairline bg-oat text-xs font-medium text-loam hover:bg-hairline/50 transition-colors"
              >
                {t('market.resetFilters')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Price Discovery Panel */}
      {(filters.crop || filters.district) && (
        <PriceInsightsPanel cropType={filters.crop} district={filters.district} />
      )}
      <PriceAlerts cropType={filters.crop} district={filters.district} />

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
          <h3 className="font-display text-xl font-semibold text-loam">{t('market.emptyTitle')}</h3>
          <p className="text-sm text-muted mt-1 mb-5">
            {t('market.emptyDesc')}
          </p>
          <button onClick={clearFilters} className="btn-canopy text-sm">
            {t('market.viewFullCatalogue')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredListings.map((item) => {
            const apmc = getAPMCBenchmark(item.crop_type, item.price)
            const rawDistrict = item.district || item.farmers?.district || t('common:defaults.karnataka')
            const district = translateDistrict(td, rawDistrict)
            const cropName = translateCrop(td, item.crop_type)
            const farmerName = item.farmers?.full_name || t('common:defaults.verifiedFarmer')
            const isVerified = item.farmers?.is_verified ?? true

            return (
              <div key={item.id} className="plane-interactive overflow-hidden flex flex-col">
                <CropImage
                  cropType={item.crop_type}
                  alt={cropName}
                  aspectRatio="4/3"
                  className="rounded-none border-b border-hairline"
                />

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-xl font-semibold text-loam leading-snug">
                          {cropName}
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
                        {apmc.isLower
                          ? t('market.apmcBelow', { percent: apmc.diffPercent })
                          : t('market.apmcAbove', { percent: apmc.diffPercent })}
                      </span>
                      {item.pooling_enabled && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-oat border border-hairline text-loam text-xs font-medium">
                          <Users className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} />
                          {t('market.poolEligible')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Price & Availability Row */}
                  <div className="pt-3 border-t border-hairline space-y-3">
                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="font-mono text-2xl font-bold text-loam num-tabular">
                          ₹{formatLocalizedNumber(item.price, i18n.language)}
                        </span>
                        <span className="text-xs text-muted ml-1">/ {t('common:units.kg')}</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-mono font-semibold text-loam num-tabular">
                          {formatLocalizedNumber(item.qty_avail, i18n.language)} {t('common:units.kg')}
                        </p>
                        <p className="text-[11px] text-muted">{t('market.availableStock')}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/buyer/listing/${item.id}`}
                        className="flex-1 btn-canopy text-xs py-2.5 inline-flex items-center justify-center gap-1.5"
                      >
                        <span>{t('market.inspectOrder')}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConnectListing(item)}
                        aria-label={t('market.messageFarmer', { name: farmerName })}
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

    </div>
  )
}

export default MarketCatalog
