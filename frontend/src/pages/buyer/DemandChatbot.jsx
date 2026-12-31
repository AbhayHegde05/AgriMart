// Buyer Portal — Demand Forecast & AgriMarket Intelligence Assistant
import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../lib/api'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import {
  translateCrop,
  translateDistrict,
  formatLocalizedNumber,
  formatLocalizedDate,
} from '../../lib/i18nData'

// Backend/LLM answers must never leak markdown or raw JSON into the chat.
const cleanText = (value) => String(value || '')
  .replace(/\*\*/g, '')
  .replace(/`/g, '')
  .replace(/^#+\s*/gm, '')
import {
  Send, TrendingUp, BarChart3, ArrowUpRight, Loader2, MessageSquare
} from 'lucide-react'

const SAMPLE_QUERY_KEYS = ['priceAdvantage', 'tomatoForecast', 'gradeAOnions', 'groupSavings']

function DemandChatbot() {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const { user, profile } = useAuth()
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      answerKey: 'chatbot.welcome',
      suggestions: SAMPLE_QUERY_KEYS.slice(0, 2)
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
          answer: payload.answer || t('chatbot.fallbackAnswer'),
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
          answer: t('chatbot.fallback.answer'),
          data: {
            crop: t('chatbot.fallback.crop'),
            recommended_action: t('chatbot.fallback.recommendedAction'),
            estimated_savings: t('chatbot.fallback.estimatedSavings')
          },
          suggestions: SAMPLE_QUERY_KEYS.slice(2)
        }
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('chatbot.eyebrow')}</p>
        <h1 className="font-display text-3xl font-semibold text-loam mt-1">
          {t('chatbot.title')}
        </h1>
        <p className="text-sm text-muted mt-1">
          {t('chatbot.subtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Suggested Prompts */}
        <div className="lg:col-span-4 plane-1 p-5 space-y-4">
          <div className="flex items-center gap-2 text-canopy">
            <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-loam">{t('chatbot.promptsTitle')}</h2>
          </div>
          <div className="space-y-2">
            {SAMPLE_QUERY_KEYS.map((promptKey) => {
              const prompt = t(`chatbot.sampleQueries.${promptKey}`)
              return (
              <button
                key={promptKey}
                type="button"
                onClick={() => sendQuery(prompt)}
                className="w-full text-left p-3 rounded-lg border border-hairline bg-canvas hover:bg-oat text-xs text-loam transition-colors flex items-start justify-between gap-2"
              >
                <span>{prompt}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-canopy shrink-0 mt-0.5" strokeWidth={1.75} />
              </button>
              )
            })}
          </div>
        </div>

        {/* Right: Conversation Panel */}
        <div className="lg:col-span-8 plane-1 flex flex-col h-[580px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline bg-oat flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-canopy" strokeWidth={1.75} />
              <span className="text-sm font-semibold text-loam">{t('chatbot.feedTitle')}</span>
            </div>
            <span className="text-[11px] font-medium text-status-verified">{t('chatbot.liveContext')}</span>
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
                      ? 'bg-canopy text-accent-ink rounded-br-sm'
                      : 'bg-surface border border-hairline text-loam rounded-bl-sm shadow-plane-1'
                  }`}
                >
                  <p className="leading-relaxed whitespace-pre-line">{msg.role === 'user' ? msg.text : msg.answerKey ? t(msg.answerKey) : cleanText(msg.answer)}</p>

                  {msg.data && typeof msg.data === 'object' && (
                    <div className="p-3 rounded-lg bg-oat border border-hairline grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {Object.entries(msg.data)
                        .filter(([, v]) => v === null || typeof v !== 'object')
                        .map(([k, v]) => (
                        <div key={k}>
                          <span className="text-muted capitalize">{t(`chatbot.dataLabels.${k}`, { defaultValue: k.replace(/_/g, ' ') })}: </span>
                          <span className="font-mono font-semibold text-loam num-tabular">
                            {k === 'crop'
                              ? String(translateCrop(td, String(v)))
                              : k === 'district'
                                ? String(translateDistrict(td, String(v)))
                                : typeof v === 'number'
                                  ? formatLocalizedNumber(v, i18n.language)
                                  : String(v)}
                          </span>
                        </div>
                      ))}
                      {Array.isArray(msg.data.rates) && msg.data.rates.length > 0 && (
                        <div className="sm:col-span-2 space-y-1.5 pt-1 border-t border-hairline">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                            {t('chatbot.dataLabels.rates')}
                          </p>
                          {msg.data.rates.map((rate, idx) => (
                            <div key={`${rate.market_name}-${idx}`} className="flex items-center justify-between gap-3">
                              <span className="font-medium text-loam">{rate.market_name}</span>
                              <span className="font-mono font-semibold text-canopy num-tabular">
                                ₹{formatLocalizedNumber(rate.modal_price, i18n.language)}/kg
                                <span className="text-muted font-normal">
                                  {' '}({formatLocalizedNumber(rate.min_price, i18n.language)}–{formatLocalizedNumber(rate.max_price, i18n.language)})
                                </span>
                                {rate.date ? <span className="text-muted font-normal"> · {formatLocalizedDate(rate.date, i18n.language)}</span> : null}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {msg.data.forecast && typeof msg.data.forecast === 'object' && (
                        <div className="sm:col-span-2 space-y-1 pt-1 border-t border-hairline">
                          {msg.data.forecast.trend && (
                            <p><span className="text-muted">{t('chatbot.dataLabels.trend')}: </span><span className="text-loam">{cleanText(msg.data.forecast.trend)}</span></p>
                          )}
                          {msg.data.forecast.best_time && (
                            <p><span className="text-muted">{t('chatbot.dataLabels.best_time')}: </span><span className="text-loam">{cleanText(msg.data.forecast.best_time)}</span></p>
                          )}
                          {msg.data.forecast.tip && (
                            <p><span className="text-muted">{t('chatbot.dataLabels.tip')}: </span><span className="text-loam">{cleanText(msg.data.forecast.tip)}</span></p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {Array.isArray(msg.suggestions) && msg.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.suggestions.map((sug) => {
                        const suggestionLabel = t(`chatbot.sampleQueries.${sug}`, { defaultValue: sug })
                        return (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => sendQuery(suggestionLabel)}
                            className="text-[11px] px-2.5 py-1 rounded-md bg-canopy-tint text-canopy hover:bg-canopy hover:text-accent-ink transition-colors"
                          >
                            {suggestionLabel}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-2xl bg-surface border border-hairline text-xs text-muted inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-canopy" strokeWidth={1.75} />
                  <span>{t('chatbot.analyzing')}</span>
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
              placeholder={t('chatbot.placeholder')}
              className="flex-1 bg-canvas border border-hairline rounded-lg px-3.5 py-2 text-sm text-loam placeholder:text-muted focus:outline-none focus:border-canopy"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="btn-canopy px-4 py-2 text-sm inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} />
              <span>{t('chatbot.ask')}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export default DemandChatbot
