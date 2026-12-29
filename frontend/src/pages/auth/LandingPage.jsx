// Editorial Landing Page - Earth, Harvest & Trust Design System
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import {
  Mic, ShieldCheck, TrendingUp, Sprout, Truck, CheckCircle2,
  ArrowRight, Lock, Leaf, Tractor, Building2, ChevronDown,
  IndianRupee, Scale, Stethoscope, Users
} from 'lucide-react'
import {
  HERO_FARMLAND_IMG,
  FARMER_PORTRAIT_IMG,
  MANDI_LOGISTICS_IMG,
  getCropImage,
} from '../../lib/cropImages'
import LanguageSwitcher from '../../components/ui/LanguageSwitcher'
import CropImage from '../../components/ui/CropImage'

const MANDI_RATES = [
  { crop: 'Tomato', district: 'Kolar', direct: 28, apmc: 34, unit: 'kg' },
  { crop: 'Onion', district: 'Hubli', direct: 31, apmc: 38, unit: 'kg' },
  { crop: 'Rice', district: 'Mandya', direct: 44, apmc: 52, unit: 'kg' },
  { crop: 'Potato', district: 'Hassan', direct: 22, apmc: 28, unit: 'kg' },
  { crop: 'Chilli', district: 'Byadgi', direct: 84, apmc: 98, unit: 'kg' },
]

const VOICE_SAMPLES = [
  {
    lang: 'English',
    spoken: '"List 30 kg of tomato, 25 rs per kg in Bangalore"',
    crop: 'Tomato',
    qty: '30 kg',
    price: '₹25/kg',
    district: 'Bangalore Urban',
  },
  {
    lang: 'Hindi',
    spoken: '"5 quintal pyaaz, 30 rs/kg in Mysore"',
    crop: 'Onion',
    qty: '500 kg',
    price: '₹30/kg',
    district: 'Mysore',
  },
  {
    lang: 'Kannada',
    spoken: '"200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ"',
    crop: 'Tomato',
    qty: '200 kg',
    price: '₹28/kg',
    district: 'Bangalore Urban',
  },
]

const ESCROW_STEPS = [
  {
    step: '01',
    title: 'Buyer Locks Escrow',
    desc: 'Funds are held in regulated Razorpay escrow before dispatch begins.',
    icon: Lock,
  },
  {
    step: '02',
    title: 'Farm-Gate Dispatch',
    desc: 'Farmer packs graded harvest with live vehicle & transit status.',
    icon: Truck,
  },
  {
    step: '03',
    title: 'Delivery Verified',
    desc: 'Buyer inspects weight and AI quality grade at arrival.',
    icon: CheckCircle2,
  },
  {
    step: '04',
    title: 'Instant Farmer Payout',
    desc: '100% of verified order value settles directly to the farmer bank.',
    icon: ShieldCheck,
  },
]

const FAQS = [
  {
    q: 'How does KisanVani voice listing work in regional languages?',
    a: 'Farmers tap the microphone and speak naturally in Kannada, Hindi, or English. The voice pipeline transcribes speech live, converts quintals or tons to kilograms, scores anomalies, and publishes directly to the marketplace.',
  },
  {
    q: 'How are payments protected under AgriMart Escrow?',
    a: 'Buyer payments are locked in escrow when an order is placed and released to the farmer only after delivery and quality confirmation.',
  },
  {
    q: 'How do APMC benchmark comparisons help farmers and buyers?',
    a: 'Every listing displays its percentage difference against the district APMC modal price so farmers capture fair value and B2B buyers save on middleman markups.',
  },
  {
    q: 'Can small retailers and restaurants combine orders?',
    a: 'Yes. Group-buying pools allow multiple buyers to aggregate demand on eligible listings to unlock wholesale farm-gate pricing.',
  },
]

export default function LandingPage() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()

  const [sampleIdx, setSampleIdx] = useState(0)
  const [calcQty, setCalcQty] = useState(500)
  const [calcDirectPrice, setCalcDirectPrice] = useState(28)
  const [openFaq, setOpenFaq] = useState(0)

  const mandiBenchmark = Math.round(calcDirectPrice * 1.24)
  const buyerSavings = Math.max(0, (mandiBenchmark - calcDirectPrice) * calcQty)
  const activeSample = VOICE_SAMPLES[sampleIdx]

  const getDashboardRoute = () => {
    if (profile?.role === 'farmer') return '/farmer/dashboard'
    if (profile?.role === 'admin') return '/admin/metrics'
    return '/buyer/market'
  }

  return (
    <div className="min-h-screen bg-canvas text-loam">
      {/* Sticky Editorial Header */}
      <header className="sticky top-0 z-30 bg-surface/95 border-b border-hairline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-canopy rounded-xl flex items-center justify-center">
              <Sprout className="w-5 h-5 text-white" strokeWidth={1.75} />
            </div>
            <div>
              <span className="font-display text-xl font-semibold text-loam leading-none block">
                AgriMart
              </span>
              <span className="text-[11px] text-muted font-medium hidden sm:block">
                Direct Farm Commerce
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted">
            <a href="#marketplace" className="hover:text-loam transition-colors">Marketplace</a>
            <a href="#kisanvani" className="hover:text-loam transition-colors">KisanVani Voice</a>
            <a href="#escrow" className="hover:text-loam transition-colors">Escrow Trust</a>
            <a href="#calculator" className="hover:text-loam transition-colors">Savings</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <LanguageSwitcher />
            {user ? (
              <button
                onClick={() => navigate(getDashboardRoute())}
                className="btn-canopy text-sm py-2 px-4 gap-1.5"
              >
                Dashboard <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 text-sm font-semibold text-loam hover:bg-oat rounded-xl transition-colors"
                >
                  Sign In
                </Link>
                <Link to="/register" className="btn-canopy text-sm py-2 px-4">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 animate-reveal">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-canopy-tint text-canopy rounded-full text-xs font-semibold border border-canopy/15">
              <Leaf className="w-3.5 h-3.5" strokeWidth={1.75} />
              Karnataka Farm-to-Business Exchange
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-display font-semibold text-loam leading-[1.08] tracking-[-0.02em]">
              Direct harvest trade, anchored to live APMC benchmarks.
            </h1>

            <p className="text-base sm:text-lg text-muted leading-relaxed max-w-xl">
              Farmers list fresh produce in seconds using KisanVani voice in Kannada, Hindi, or English. B2B buyers procure graded lots with escrow protection and zero mandi middlemen.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/register?role=farmer" className="btn-canopy px-6 py-3 text-sm gap-2">
                <Mic className="w-4 h-4" strokeWidth={1.75} />
                Sell via KisanVani
              </Link>
              <Link
                to="/register?role=buyer"
                className="inline-flex items-center gap-2 px-6 py-3 bg-surface border border-hairline hover:bg-oat text-loam font-semibold text-sm rounded-xl transition-colors"
              >
                <Building2 className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                Browse Buyer Catalog
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-hairline">
              <div>
                <p className="text-2xl font-bold text-loam num-tabular">30</p>
                <p className="text-xs text-muted mt-0.5">APMC Districts Indexed</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-canopy num-tabular">0%</p>
                <p className="text-xs text-muted mt-0.5">Mandi Commission</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-terracotta num-tabular">100%</p>
                <p className="text-xs text-muted mt-0.5">Escrow-Backed Orders</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="plane-1 plane-interactive p-3 bg-surface">
              <div className="relative overflow-hidden rounded-xl aspect-[4/3] bg-oat">
                <img
                  src={HERO_FARMLAND_IMG}
                  alt="Golden hour agricultural harvest farmland in India"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="grid grid-cols-3 gap-3 pt-3 px-1 pb-1">
                <div className="p-3 bg-oat/70 rounded-xl border border-hairline">
                  <p className="text-[11px] font-medium text-muted">Tomato (Kolar)</p>
                  <p className="text-base font-bold text-canopy num-tabular mt-0.5">₹28.00/kg</p>
                </div>
                <div className="p-3 bg-oat/70 rounded-xl border border-hairline">
                  <p className="text-[11px] font-medium text-muted">Onion (Hubli)</p>
                  <p className="text-base font-bold text-canopy num-tabular mt-0.5">₹31.00/kg</p>
                </div>
                <div className="p-3 bg-oat/70 rounded-xl border border-hairline">
                  <p className="text-[11px] font-medium text-muted">Sona Masoori</p>
                  <p className="text-base font-bold text-canopy num-tabular mt-0.5">₹44.00/kg</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live APMC Benchmark Strip */}
      <section className="bg-oat border-y border-hairline py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-loam">
            <TrendingUp className="w-4 h-4 text-canopy" strokeWidth={1.75} />
            <span>Live Farm-Gate vs APMC Benchmark</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {MANDI_RATES.map((item) => (
              <div
                key={item.crop}
                className="flex items-center gap-2 px-3 py-1.5 bg-surface border border-hairline rounded-xl text-xs"
              >
                <span className="font-semibold text-loam">{item.crop}</span>
                <span className="text-muted">({item.district})</span>
                <span className="font-bold text-canopy num-tabular">₹{item.direct}/{item.unit}</span>
                <span className="text-muted line-through num-tabular">₹{item.apmc}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Role Entry Cards */}
      <section id="marketplace" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta mb-2">
            Two Portals, One Ledger
          </p>
          <h2 className="text-3xl sm:text-4xl font-display font-semibold text-loam">
            Built for producers in the field and procurement teams in the city.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="plane-1 plane-interactive p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="aspect-[16/9] rounded-xl overflow-hidden bg-oat border border-hairline">
                <img
                  src={FARMER_PORTRAIT_IMG}
                  alt="Indian farmer inspecting fresh produce"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-canopy">
                <Tractor className="w-4 h-4" strokeWidth={1.75} />
                <span>Farmer Portal</span>
              </div>
              <h3 className="text-2xl font-display font-semibold text-loam">
                Speak to list crops and track direct payouts.
              </h3>
              <p className="text-sm text-muted leading-relaxed">
                Create listings by voice with KisanVani, diagnose leaf health via Crop Doctor, manage dispatch stages, and receive guaranteed escrow releases.
              </p>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-hairline">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 text-sm font-semibold text-canopy hover:text-canopy-hover"
              >
                Open Farmer Portal <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
              <span className="text-xs text-muted">Kannada, Hindi, English</span>
            </div>
          </div>

          <div className="plane-1 plane-interactive p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="aspect-[16/9] rounded-xl overflow-hidden bg-oat border border-hairline">
                <img
                  src={MANDI_LOGISTICS_IMG}
                  alt="Fresh produce crates at agricultural mandi"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-terracotta">
                <Building2 className="w-4 h-4" strokeWidth={1.75} />
                <span>Buyer Commerce Portal</span>
              </div>
              <h3 className="text-2xl font-display font-semibold text-loam">
                Procure verified lots below mandi modal rates.
              </h3>
              <p className="text-sm text-muted leading-relaxed">
                Filter graded harvests across Karnataka districts, join group-buying pools for wholesale volume, forecast arrival trends, and connect directly with growers.
              </p>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-hairline">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 text-sm font-semibold text-canopy hover:text-canopy-hover"
              >
                Open Buyer Marketplace <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
              <span className="text-xs text-muted">Escrow Protected</span>
            </div>
          </div>
        </div>

        {/* Crop Sample Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 mt-8">
          {['Tomato', 'Onion', 'Rice', 'Mango'].map((crop) => (
            <div key={crop} className="plane-1 plane-interactive p-3">
              <CropImage cropType={crop} />
              <div className="pt-3 px-1 flex items-center justify-between">
                <span className="font-semibold text-sm text-loam">{crop}</span>
                <span className="text-xs text-canopy font-semibold">Grade A</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* KisanVani Interactive Showcase */}
      <section id="kisanvani" className="bg-oat border-y border-hairline py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-surface border border-hairline rounded-full text-xs font-semibold text-canopy">
              <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
              KisanVani Streaming Voice Pipeline
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-semibold text-loam">
              From spoken words to a verified marketplace listing.
            </h2>
            <p className="text-sm sm:text-base text-muted leading-relaxed">
              Farmers speak naturally without typing forms. Unit conversions like quintals and tons normalize automatically to kilograms, pass fraud guardrails, and confirm back in the farmer’s language.
            </p>
            <div className="flex flex-wrap gap-2">
              {VOICE_SAMPLES.map((s, idx) => (
                <button
                  key={s.lang}
                  onClick={() => setSampleIdx(idx)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    sampleIdx === idx
                      ? 'bg-canopy text-white border-canopy'
                      : 'bg-surface text-loam border-hairline hover:bg-canvas'
                  }`}
                >
                  {s.lang} Sample
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="plane-1 p-6 space-y-5">
              <div className="p-4 bg-oat/70 border border-hairline rounded-xl">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">
                  Spoken Input ({activeSample.lang})
                </p>
                <p className="text-base font-medium text-loam">{activeSample.spoken}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Crop</p>
                  <p className="text-base font-bold text-loam mt-0.5">{activeSample.crop}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Normalized Qty</p>
                  <p className="text-base font-bold text-loam num-tabular mt-0.5">{activeSample.qty}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Farm Price</p>
                  <p className="text-base font-bold text-canopy num-tabular mt-0.5">{activeSample.price}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">District</p>
                  <p className="text-base font-bold text-loam mt-0.5">{activeSample.district}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-hairline text-xs">
                <span className="inline-flex items-center gap-1.5 text-status-verified font-semibold">
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                  Fraud Guardrail Passed · RLS Enforced
                </span>
                <Link to="/register?role=farmer" className="font-semibold text-canopy hover:underline">
                  Try KisanVani Live
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Escrow Architecture */}
      <section id="escrow" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta mb-2">
            Settlement Architecture
          </p>
          <h2 className="text-3xl sm:text-4xl font-display font-semibold text-loam">
            Every rupee held transparently until harvest reaches your dock.
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {ESCROW_STEPS.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.step} className="plane-1 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted num-tabular">{item.step}</span>
                  <div className="w-9 h-9 bg-canopy-tint text-canopy rounded-xl flex items-center justify-center">
                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                </div>
                <h3 className="text-lg font-semibold text-loam">{item.title}</h3>
                <p className="text-sm text-muted leading-relaxed">{item.desc}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* B2B ROI Calculator */}
      <section id="calculator" className="bg-oat border-y border-hairline py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="plane-1 p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-canopy">
                <Scale className="w-4 h-4" strokeWidth={1.75} />
                Procurement Margin Estimator
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-semibold text-loam">
                Calculate direct-from-farm savings over mandi procurement.
              </h2>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs font-semibold text-loam mb-1.5">
                    <span>Order Quantity</span>
                    <span className="num-tabular">{calcQty} kg</span>
                  </div>
                  <input
                    type="range"
                    min="100"
                    max="5000"
                    step="100"
                    value={calcQty}
                    onChange={(e) => setCalcQty(Number(e.target.value))}
                    className="w-full accent-canopy"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold text-loam mb-1.5">
                    <span>Direct Farm Rate</span>
                    <span className="num-tabular">₹{calcDirectPrice}/kg (Mandi ~₹{mandiBenchmark}/kg)</span>
                  </div>
                  <input
                    type="range"
                    min="15"
                    max="100"
                    step="1"
                    value={calcDirectPrice}
                    onChange={(e) => setCalcDirectPrice(Number(e.target.value))}
                    className="w-full accent-canopy"
                  />
                </div>
              </div>
            </div>

            <div className="md:col-span-5 bg-canopy text-white rounded-2xl p-6 space-y-4">
              <p className="text-xs uppercase tracking-wider text-white/75 font-semibold">
                Estimated Order Savings
              </p>
              <p className="text-4xl font-bold num-tabular">
                ₹{buyerSavings.toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-white/80 leading-relaxed">
                Saved per {calcQty} kg lot compared to average Karnataka APMC wholesale benchmark pricing.
              </p>
              <Link
                to="/register?role=buyer"
                className="inline-flex items-center justify-center w-full py-2.5 bg-surface text-canopy font-semibold text-sm rounded-xl hover:bg-oat transition-colors"
              >
                Start Direct Procurement
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities & FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-display font-semibold text-loam">Frequently Asked Questions</h2>
          <p className="text-sm text-muted">Key details on voice listing, quality grading, and escrow settlement.</p>
        </div>

        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx
            return (
              <div key={idx} className="plane-1 overflow-hidden">
                <button
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm text-loam hover:bg-oat/40 transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-muted shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-4 text-sm text-muted leading-relaxed border-t border-hairline pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-oat border-t border-hairline py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-canopy rounded-lg flex items-center justify-center">
              <Sprout className="w-4 h-4 text-white" strokeWidth={1.75} />
            </div>
            <span className="font-display font-semibold text-sm text-loam">AgriMart</span>
            <span>Direct Agricultural Commerce Platform</span>
          </div>
          <div className="flex items-center gap-5 font-medium">
            <Link to="/login" className="hover:text-loam">Sign In</Link>
            <Link to="/register" className="hover:text-loam">Create Account</Link>
            <span className="inline-flex items-center gap-1.5 text-status-verified font-semibold">
              <Stethoscope className="w-3.5 h-3.5" strokeWidth={1.75} />
              Crop Doctor &amp; KisanVani Ready
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
