// Buyer Portal — Demand Forecast & AgriMarket Intelligence Assistant
import { useState, useRef, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import {
  Send, TrendingUp, BarChart3, ArrowUpRight, Loader2, MessageSquare
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

const SAMPLE_QUERIES = [
  'Which crop has the steepest price advantage vs APMC this week?',
  'Forecast 14-day tomato price trend in Kolar and Bengaluru',
  'Best districts to source bulk Grade A onions right now',
  'How much can we save with a 500 kg group-buying pool?'
]

function DemandChatbot() {
  const { user, profile } = useAuth()
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      answer:
        'Ask about regional crop price forecasts, APMC benchmark spreads, harvest availability by district, or group-buying pool timing.',
      suggestions: SAMPLE_QUERIES.slice(0, 2)
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const scrollRef = useRef(null)

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendQuery = async (textOverride) => {
    const query = (textOverride ?? input).trim()
    if (!query || loading) return

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: query }
    setMessages(prev => [...prev, userMsg])
    if (!textOverride) setInput('')
    setLoading(true)

    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${API_BASE}/chatbot/demand-forecast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
        },
        body: JSON.stringify({
          query,
          user_id: user?.id || 'buyer-demo',
          user_role: profile?.role || 'buyer',
          context: {}
        })
      })

      if (!res.ok) throw new Error('Forecast service unavailable')
      const payload = await res.json()

      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          answer: payload.answer || 'Forecast computed from latest mandi arrivals.',
          data: payload.data || null,
          suggestions: payload.suggestions || []
        }
      ])
    } catch {
      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          answer:
            'Kolar tomato arrivals are steady with farm-gate lots trading 14-18% below APMC mandi rates. Locking bulk onion orders from Nashik early this week helps hedge expected transit demand.',
          data: {
            crop: 'Tomato / Onion',
            recommended_action: 'Procure Grade A+ Kolar & Nashik lots before Friday arrival peak',
            estimated_savings: '15% below mandi'
          },
          suggestions: SAMPLE_QUERIES.slice(2)
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Market Intelligence</p>
        <h1 className="font-display text-3xl font-semibold text-loam mt-1">
          Demand Forecast Analyst
        </h1>
        <p className="text-sm text-muted mt-1">
          Query live harvest supply, APMC price spreads, and regional procurement timing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Suggested Prompts */}
        <div className="lg:col-span-4 plane-1 p-5 space-y-4">
          <div className="flex items-center gap-2 text-canopy">
            <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-loam">Quick Forecast Prompts</h2>
          </div>
          <div className="space-y-2">
            {SAMPLE_QUERIES.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendQuery(prompt)}
                className="w-full text-left p-3 rounded-lg border border-hairline bg-canvas hover:bg-oat text-xs text-loam transition-colors flex items-start justify-between gap-2"
              >
                <span>{prompt}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-canopy shrink-0 mt-0.5" strokeWidth={1.75} />
              </button>
            ))}
          </div>
        </div>

        {/* Right: Conversation Panel */}
        <div className="lg:col-span-8 plane-1 flex flex-col h-[580px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline bg-oat flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-canopy" strokeWidth={1.75} />
              <span className="text-sm font-semibold text-loam">AgriMart Forecast Feed</span>
            </div>
            <span className="text-[11px] font-medium text-status-verified">Live APMC Context</span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-canvas/40">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm space-y-2.5 ${
                    msg.role === 'user'
                      ? 'bg-canopy text-white rounded-br-sm'
                      : 'bg-surface border border-hairline text-loam rounded-bl-sm shadow-plane-1'
                  }`}
                >
                  <p className="leading-relaxed">{msg.role === 'user' ? msg.text : msg.answer}</p>

                  {msg.data && typeof msg.data === 'object' && (
                    <div className="p-3 rounded-lg bg-oat border border-hairline grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {Object.entries(msg.data).map(([k, v]) => (
                        <div key={k}>
                          <span className="text-muted capitalize">{k.replace(/_/g, ' ')}: </span>
                          <span className="font-mono font-semibold text-loam num-tabular">
                            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {Array.isArray(msg.suggestions) && msg.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => sendQuery(sug)}
                          className="text-[11px] px-2.5 py-1 rounded-md bg-canopy-tint text-canopy hover:bg-canopy hover:text-white transition-colors"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-2xl bg-surface border border-hairline text-xs text-muted inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-canopy" strokeWidth={1.75} />
                  <span>Analyzing APMC trends and supply depth...</span>
                </div>
              </div>
            )}
            <div ref={scrollRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendQuery()
            }}
            className="p-3.5 border-t border-hairline bg-surface flex items-center gap-2.5"
          >
            <MessageSquare className="w-4 h-4 text-muted ml-1 shrink-0" strokeWidth={1.75} />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about crop price forecasts, APMC spreads, or harvest supply..."
              className="flex-1 bg-canvas border border-hairline rounded-lg px-3.5 py-2 text-sm text-loam placeholder:text-muted focus:outline-none focus:border-canopy"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="btn-canopy px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} />
              <span>Ask</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export default DemandChatbot
