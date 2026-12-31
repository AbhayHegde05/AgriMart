// Voice agent: speech recognition and local answers stay in the browser.
// Spoken commands are parsed by lib/voiceCommands and EXECUTED in the app
// (navigation, market search, listing creation, cart adds, price lookups,
// language switching); anything else falls through to the chat assistant.
import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { API_BASE } from '../../lib/api'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useAssistantSpeech } from '../../hooks/useAssistantSpeech'
import { LANG_BCP47, preferredVoice } from '../../lib/voiceLanguage'
import { parseVoiceCommand, parseListingDetails, parseEditDetails } from '../../lib/voiceCommands'
import { fetchPriceInsights, refreshPriceInsights, fetchKycStatus } from '../../lib/marketApi'
import { fetchMyListings, createListingItem, updateListingItem, deleteListingItem } from '../../lib/inventoryApi'
import { readOrderCache } from '../../lib/orderData'
import { formatLocalizedNumber, translateCrop, translateDistrict } from '../../lib/i18nData'
import {
  Mic, MicOff, Volume2, VolumeX, Bot,
  Send, X, Loader2
} from 'lucide-react'

export default function AgriAssistant({ userRole = 'farmer' }) {
  const { i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const navigate = useNavigate()
  const { user, profile, loading: authLoading, isDemo } = useAuth()
  const effectiveRole = profile?.role || userRole
  const [languageChoice, setLanguageChoice] = useState('')
  const language = languageChoice || i18n.resolvedLanguage || 'en'
  const t = i18n.getFixedT(language, 'buyer')
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [messages, setMessages] = useState([
    { role: 'model', welcome: true }
  ])
  // Slot-filling for incomplete voice commands ("sell tomato" -> "30kg at 25rs";
  // "edit tomato" -> "price 30"). Shape: { kind: 'create'|'edit', crop, quantityKg, pricePerKg, district }
  const pendingRef = useRef(null)
  // Mutating voice actions wait for a spoken "yes" before executing.
  const pendingActionRef = useRef(null)

  const getMessageText = (msg) => {
    if (msg.welcome) return t(`assistant.welcome.${effectiveRole === 'buyer' ? 'buyer' : 'farmer'}`)
    const raw = msg.textKey ? t(msg.textKey) : msg.text
    // Never leak markdown/JSON formatting into the chat or speech output.
    return String(raw || '').replace(/\*\*/g, '').replace(/`/g, '').replace(/^#+\s*/gm, '')
  }
  const [inputQuery, setInputQuery] = useState('')
  
  const request = useRef(null)
  const chatEndRef = useRef(null)
  const pendingConfirmation = useRef(null)
  const { isListening, isSpeaking, warning, speakText, stopSpeaking, toggleListening,
    available, selectedId, chooseVoice } = useAssistantSpeech({
    language, open: isOpen,
    onText: text => { setTranscript(text); setInputQuery(text) },
    onSubmit: text => handleSendQuery(text),
  })

  useEffect(() => {
    if (isOpen && pendingConfirmation.current?.lang === language) {
      speakText(pendingConfirmation.current.text, language)
      pendingConfirmation.current = null
    }
    setTranscript('')
    setLoading(false)
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [language, isOpen])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Fast Local Intent Engine for precise AgriMart specific queries
  const getAgriMartSmartAnswer = (query) => {
    const q = query.toLowerCase()

    // Tomato price — English, Kannada (ಟೊಮ್ಯಾಟೊ/ಟೊಮೆಟೊ), Hindi (टमाटर), transliteration
    if (q.includes('cheapest tomato') || q.includes('ಅಗ್ಗದ ಟೊಮ್ಯಾಟೊ') || q.includes('सस्ता टमाटर') ||
        ((q.includes('tomato') || q.includes('ಟೊಮ್ಯಾಟೊ') || q.includes('ಟೊಮೆಟೊ') || q.includes('टमाटर') || q.includes('tamatar')) &&
         (q.includes('cheap') || q.includes('price') || q.includes('rate') || q.includes('bele') || q.includes('ಬೆಲೆ') || q.includes('bhav') || q.includes('भाव') || q.includes('दाम')))) {
      return t('assistant.answers.cheapestTomato')
    }
    // Potato price — ಆಲೂಗಡ್ಡೆ / आलू / aloo / aalugadde
    if ((q.includes('potato') || q.includes('ಆಲೂಗಡ್ಡೆ') || q.includes('आलू') || q.includes('aloo') || q.includes('aalugadde')) &&
        (q.includes('cheap') || q.includes('price') || q.includes('100kg') || q.includes('rate') || q.includes('ಬೆಲೆ') || q.includes('भाव'))) {
      return t('assistant.answers.potato')
    }
    // Which farmer sells — English + Kannada + Hindi
    if (q.includes('which farmer') || q.includes('farmer name') || q.includes('who sells') || q.includes('farmer can i get') ||
        q.includes('ಯಾವ ರೈತ') || q.includes('ರೈತರ ಹೆಸರು') || q.includes('ಯಾರು ಮಾರುತ್ತಾರೆ') ||
        q.includes('कौन सा किसान') || q.includes('किसान का नाम') || q.includes('कौन बेचता')) {
      if (q.includes('tomato') || q.includes('ಟೊಮ್ಯಾಟೊ') || q.includes('ಟೊಮೆಟೊ') || q.includes('टमाटर') || q.includes('tamatar')) {
        return t('assistant.answers.farmerTomato')
      } else if (q.includes('onion') || q.includes('ಈರುಳ್ಳಿ') || q.includes('प्याज') || q.includes('eerulli')) {
        return t('assistant.answers.farmerOnion')
      } else if (q.includes('rice') || q.includes('ಅಕ್ಕಿ') || q.includes('ಭತ್ತ') || q.includes('चावल') || q.includes('akki')) {
        return t('assistant.answers.farmerRice')
      }
      return t('assistant.answers.farmerGeneric')
    }
    // Escrow / payment — ಎಸ್ಕ್ರೋ / एस्क्रो
    if (q.includes('escrow') || q.includes('ಎಸ್ಕ್ರೋ') || q.includes('एस्क्रो') ||
        q.includes('payment') || q.includes('ಪಾವತಿ') || q.includes('पावती') ||
        q.includes('payout') || q.includes('ಪೇಔಟ್') || q.includes('भुगतान')) {
      return t('assistant.answers.escrow')
    }
    // KisanVani / voice — ಕಿಸಾನ್ ವಾಣಿ / ಧ್ವನಿ / आवाज़
    if (q.includes('kisan') || q.includes('ಕಿಸಾನ್') || q.includes('किसानवाणी') ||
        q.includes('voice') || q.includes('ಧ್ವನಿ') || q.includes('आवाज') ||
        q.includes('speak') || q.includes('ಮಾತನಾಡಿ') || q.includes('बोलो')) {
      return t('assistant.answers.kisanVani')
    }
    // Pool / group buying — ಗುಂಪು / समूह
    if (q.includes('pool') || q.includes('group') || q.includes('ಪೂಲ್') || q.includes('ಗುಂಪು') ||
        q.includes('पूल') || q.includes('समूह') || q.includes('group buy')) {
      return t('assistant.answers.pool')
    }

    return null
  }

  // Speak + append an agent confirmation, then optionally navigate away.
  const agentRespond = (text, lang = language) => {
    setMessages(prev => [...prev, { role: 'model', text, language: lang }])
    speakText(text, lang)
  }

  // Navigate underneath the open drawer: the agent stays open after every
  // command so the user can see the confirmation and immediately say the
  // next command. It only closes when the user taps the X themselves.
  const goTo = (route) => {
    window.setTimeout(() => navigate(route), 350)
  }

  // Execute a parsed voice command inside the app. Returns true when the
  // command was handled (including spoken clarification requests).
  const executeAgentCommand = async (cmd) => {
    const fmt = (v) => formatLocalizedNumber(v, i18n.language)
    try {
      switch (cmd.type) {
        case 'set_language': {
          setLanguageChoice(cmd.language)
          i18n.changeLanguage(cmd.language)
          const confirm = i18n.getFixedT(cmd.language, 'buyer')('assistant.agent.languageSet')
          if (language === cmd.language) agentRespond(confirm, language)
          else {
            pendingConfirmation.current = { lang: cmd.language, text: confirm }
            setMessages(prev => [...prev, { role: 'model', text: confirm, language: cmd.language }])
          }
          return true
        }
        case 'help': {
          agentRespond(t('assistant.agent.helpText'))
          return true
        }
        case 'forbidden': {
          agentRespond(cmd.area === 'createListing'
            ? t('assistant.agent.farmerOnly')
            : t('assistant.agent.adminOnly'))
          return true
        }
        case 'navigate': {
          const areaLabel = t(`assistant.agent.areas.${cmd.area}`, { defaultValue: cmd.area })
          agentRespond(t('assistant.agent.opening', { area: areaLabel }))
          goTo(cmd.route)
          return true
        }
        case 'search_market': {
          if (effectiveRole === 'farmer') {
            agentRespond(t('assistant.agent.opening', { area: t('assistant.agent.areas.inventory') }))
            goTo('/farmer/inventory')
          } else if (effectiveRole === 'admin') {
            agentRespond(t('assistant.agent.opening', { area: t('assistant.agent.areas.analytics') }))
            goTo('/admin/analytics')
          } else {
            agentRespond(t('assistant.agent.searching', { crop: translateCrop(td, cmd.crop) }))
            goTo(`/buyer/market?q=${encodeURIComponent(cmd.crop)}`)
          }
          return true
        }
        case 'market_price': {
          const raw = await fetchPriceInsights(cmd.crop, cmd.district || undefined)
          const median = Number(raw?.median_price)
          if (Number.isFinite(median)) {
            const priceDistrict = raw.district || cmd.district
            const langBase = i18n.language.split(/[-_]/)[0]
            const districtSuffix = priceDistrict
              ? (langBase === 'hi' ? ` ${translateDistrict(td, priceDistrict)} में`
                : langBase === 'kn' ? ` ${translateDistrict(td, priceDistrict)}ದಲ್ಲಿ`
                : ` in ${translateDistrict(td, priceDistrict)}`)
              : ''
            agentRespond(t('assistant.agent.priceAnswer', {
              crop: translateCrop(td, cmd.crop),
              district: districtSuffix,
              price: fmt(median),
            }))
          } else {
            agentRespond(t('assistant.agent.priceUnavailable', { crop: translateCrop(td, cmd.crop) }))
          }
          return true
        }
        case 'add_to_cart': {
          if (cmd.buyerOnly || effectiveRole !== 'buyer') {
            agentRespond(t('assistant.agent.buyerOnly'))
            return true
          }
          const { data, error } = await supabase
            .from('produce_listings')
            .select('*, farmers(full_name, district, is_verified)')
            .ilike('crop_type', `%${cmd.crop}%`)
            .gt('qty_avail', 0)
            .order('price', { ascending: true })
            .limit(1)
          const listing = !error && data?.[0]
          if (!listing) {
            agentRespond(t('assistant.agent.cartNotFound', { crop: translateCrop(td, cmd.crop) }))
            return true
          }
          const qty = Math.max(1, Math.min(Number(cmd.quantityKg) || 50, Number(listing.qty_avail) || 50))
          const existing = readOrderCache('agrimart_cart_items')
          const filtered = existing.filter(item => String(item.listing_id ?? item.id) !== String(listing.id))
          const cartEntry = {
            id: listing.id,
            farmer_id: listing.farmer_id || listing.farmers?.id || null,
            crop_type: listing.crop_type,
            price: Number(listing.price),
            qty,
            qty_avail: listing.qty_avail,
            ai_grade: listing.ai_grade || 'A',
            district: listing.district || listing.farmers?.district || '',
            farmer_name: listing.farmers?.full_name || '',
            pooling_joined: false,
            buyer_id: user?.id || null,
          }
          localStorage.setItem('agrimart_cart_items', JSON.stringify([cartEntry, ...filtered]))
          agentRespond(t('assistant.agent.addedToCart', {
            qty: fmt(qty), crop: translateCrop(td, listing.crop_type), price: fmt(listing.price),
          }))
          goTo('/buyer/cart')
          return true
        }
        case 'edit_listing':
        case 'delete_listing': {
          if (cmd.farmerOnly || effectiveRole !== 'farmer') {
            agentRespond(t('assistant.agent.farmerOnly'))
            return true
          }
          const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: {} }))
          if (isDemo || !sessionData?.session) {
            agentRespond(t('assistant.agent.opening', { area: t('assistant.agent.areas.inventory') }))
            goTo('/farmer/inventory')
            return true
          }
          const mine = await fetchMyListings()
          const listing = mine.find((row) => row.is_active !== false
            && String(row.crop_type || '').toLowerCase().includes(String(cmd.crop).toLowerCase()))
          if (!listing) {
            agentRespond(t('assistant.agent.listingNotFound', { crop: translateCrop(td, cmd.crop) }))
            return true
          }
          if (cmd.type === 'delete_listing') {
            if (!cmd.confirmed) {
              pendingActionRef.current = { ...cmd, confirmed: true }
              agentRespond(t('assistant.agent.confirmPrompt', {
                summary: t('assistant.agent.confirmSummary.delete', { crop: translateCrop(td, listing.crop_type) }),
              }))
              return true
            }
            await deleteListingItem(listing.id)
            agentRespond(t('assistant.agent.removedListing', { crop: translateCrop(td, listing.crop_type) }))
            goTo('/farmer/inventory')
            return true
          }
          // edit_listing: merge with any slot-filled follow-up values
          const pend = pendingRef.current?.kind === 'edit' ? pendingRef.current : null
          const newPrice = cmd.pricePerKg || pend?.pricePerKg
          const newQty = cmd.quantityKg || pend?.quantityKg
          if (!newPrice && !newQty) {
            pendingRef.current = { kind: 'edit', crop: cmd.crop || pend?.crop }
            const fields = [t('assistant.agent.missing.quantityKg'), t('assistant.agent.missing.pricePerKg')].join(', ')
            agentRespond(t('assistant.agent.missingDetails', { fields }))
            return true
          }
          pendingRef.current = null
          const payload = {}
          if (newPrice) payload.price = Number(newPrice)
          if (newQty) payload.qty_avail = Number(newQty)
          if (!cmd.confirmed) {
            pendingActionRef.current = { ...cmd, quantityKg: newQty, pricePerKg: newPrice, confirmed: true }
            agentRespond(t('assistant.agent.confirmPrompt', {
              summary: t('assistant.agent.confirmSummary.edit', {
                crop: translateCrop(td, listing.crop_type),
                price: fmt(payload.price ?? listing.price),
                qty: fmt(payload.qty_avail ?? listing.qty_avail),
              }),
            }))
            return true
          }
          await updateListingItem(listing.id, payload)
          refreshPriceInsights(listing.crop_type, profile?.district || 'Bangalore Urban')
          agentRespond(t('assistant.agent.editedListing', {
            crop: translateCrop(td, listing.crop_type),
            price: fmt(payload.price ?? listing.price),
            qty: fmt(payload.qty_avail ?? listing.qty_avail),
          }))
          goTo('/farmer/inventory')
          return true
        }
        case 'create_listing': {
          if (cmd.farmerOnly || effectiveRole !== 'farmer') {
            agentRespond(t('assistant.agent.farmerOnly'))
            return true
          }
          const pend = pendingRef.current?.kind === 'create' ? pendingRef.current : null
          const merged = {
            crop: cmd.crop || pend?.crop,
            quantityKg: cmd.quantityKg || pend?.quantityKg,
            pricePerKg: cmd.pricePerKg || pend?.pricePerKg,
            district: cmd.district || pend?.district,
          }
          const missing = [
            ...(!merged.crop ? ['crop'] : []),
            ...(!merged.quantityKg ? ['quantityKg'] : []),
            ...(!merged.pricePerKg ? ['pricePerKg'] : []),
          ]
          if (missing.length > 0) {
            // Store what we have so the next utterance only needs to supply what's missing
            pendingRef.current = { kind: 'create', ...merged }
            const fields = missing.map(f => t(`assistant.agent.missing.${f}`)).join(', ')
            agentRespond(t('assistant.agent.missingDetails', { fields }))
            return true
          }
          // All three fields present — clear pending and proceed
          pendingRef.current = null
          const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: {} }))
          if (isDemo || !sessionData?.session) {
            // Demo accounts have no backend session — open the form instead of inserting.
            agentRespond(t('assistant.agent.opening', { area: t('assistant.agent.areas.createListing') }))
            goTo('/farmer/create-listing')
            return true
          }
          if (!cmd.confirmed) {
            pendingActionRef.current = {
              type: 'create_listing', crop: merged.crop,
              quantityKg: merged.quantityKg, pricePerKg: merged.pricePerKg,
              district: merged.district, confirmed: true,
            }
            agentRespond(t('assistant.agent.confirmPrompt', {
              summary: t('assistant.agent.confirmSummary.create', {
                crop: translateCrop(td, merged.crop),
                qty: fmt(merged.quantityKg),
                price: fmt(merged.pricePerKg),
              }),
            }))
            return true
          }
          const payload = {
            crop_type: merged.crop,
            qty_avail: Number(merged.quantityKg),
            price: Number(merged.pricePerKg),
            district: merged.district || profile?.district || undefined,
            pooling_enabled: false,
            pooling_threshold: null,
            ai_grade: null,
          }
          await createListingItem(payload)
          refreshPriceInsights(payload.crop_type, payload.district)
          agentRespond(t('assistant.agent.listingCreated', {
            qty: fmt(payload.qty_avail), crop: translateCrop(td, payload.crop_type), price: fmt(payload.price),
          }))
          goTo('/farmer/inventory')
          return true
        }
        case 'read_summary': {
          if (cmd.topic === 'inventory') {
            if (effectiveRole !== 'farmer') {
              const count = readOrderCache('agrimart_cart_items').length
              agentRespond(t('assistant.agent.read.cartCount', { count: fmt(count) }))
              return true
            }
            const { data, error } = await supabase
              .from('produce_listings')
              .select('qty_avail')
              .eq('farmer_id', user.id)
              .eq('is_active', true)
            if (error) throw error
            const rows = data || []
            agentRespond(t('assistant.agent.read.inventory', {
              count: fmt(rows.length),
              qty: fmt(rows.reduce((s, r) => s + Number(r.qty_avail || 0), 0)),
              low: fmt(rows.filter((r) => Number(r.qty_avail) <= 10).length),
            }))
            return true
          }
          if (cmd.topic === 'orders') {
            const column = effectiveRole === 'buyer' ? 'buyer_id' : 'farmer_id'
            const { data, error } = await supabase
              .from('orders').select('status').eq(column, user.id)
            if (error) throw error
            const rows = data || []
            agentRespond(t('assistant.agent.read.orders', {
              total: fmt(rows.length),
              dispatched: fmt(rows.filter((r) => ['Accepted', 'Dispatched'].includes(r.status)).length),
              completed: fmt(rows.filter((r) => r.status === 'Completed').length),
            }))
            return true
          }
          if (cmd.topic === 'wallet') {
            if (effectiveRole !== 'farmer') {
              agentRespond(t('assistant.agent.buyerOnly'))
              return true
            }
            const { data, error } = await supabase
              .from('orders')
              .select('status, total_amt, total_cost')
              .eq('farmer_id', user.id)
            if (error) throw error
            const rows = data || []
            const amt = (r) => Number(r.total_amt ?? r.total_cost ?? 0)
            agentRespond(t('assistant.agent.read.wallet', {
              earned: fmt(rows.filter((r) => r.status === 'Completed').reduce((s, r) => s + amt(r), 0)),
              locked: fmt(rows.filter((r) => ['Accepted', 'Dispatched'].includes(r.status)).reduce((s, r) => s + amt(r), 0)),
            }))
            return true
          }
          if (cmd.topic === 'kyc') {
            const raw = await fetchKycStatus().catch(() => null)
            const status = String(raw?.status ?? raw?.kyc_status ?? '').toLowerCase()
            if (!status) {
              agentRespond(t('assistant.agent.read.kycNone'))
              return true
            }
            const localized = i18n.getFixedT(language, 'farmer')(`profile.kyc.status.${status}`, { defaultValue: status })
            agentRespond(t('assistant.agent.read.kyc', { status: localized }))
            return true
          }
          return false
        }
        default:
          return false
      }
    } catch (err) {
      console.warn('Voice agent action failed:', err?.message)
      agentRespond(t('assistant.agent.actionFailed'))
      return true
    }
  }

  const handleSendQuery = async (queryText, displayText) => {
    const query = queryText || inputQuery
    if (!query.trim() || loading || request.current || isListening) return
    const shownQuery = displayText || query

    const userMsg = { role: 'user', text: shownQuery }
    setMessages(prev => [...prev, userMsg])
    setInputQuery('')
    setTranscript('')
    setLoading(true)

    // Voice agent execution: complete a pending listing slot-fill, or run
    // the parsed command (navigate / search / create / cart / price / lang).
    try {
      const parsed = parseVoiceCommand(query, { role: effectiveRole })
      // Spoken confirmation for a pending mutating action.
      if (pendingActionRef.current) {
        const lower = query.toLowerCase()
        const yesWords = ['yes', 'yeah', 'yep', 'yup', 'confirm', 'ok', 'okay', 'go ahead', 'do it', 'sure', 'correct', 'right', 'हाँ', 'हां', 'कर दो', 'ठीक है', 'हाँ जी', 'ಹೌದು', 'ಖಚಿತಪಡಿಸಿ', 'ಸರಿ', 'haudu', 'sari', 'haan', 'theek hai', 'kar do', 'bilkul']
        const noWords = ['no', 'nope', 'cancel', 'stop', 'never mind', 'नहीं', 'रद्द', 'ಇಲ್ಲ', 'ಬೇಡ', 'bedaa', 'beda', 'nahi', 'kansel']
        const tokens = new Set(lower.split(/[^a-z\u0900-\u097F\u0C80-\u0CFF]+/).filter(Boolean))
        const matchesWord = (words) => words.some((w) => (w.includes(' ') || /[^\x00-\x7F]/.test(w) ? lower.includes(w) : tokens.has(w)))
        if (matchesWord(yesWords)) {
          const stored = pendingActionRef.current
          pendingActionRef.current = null
          await executeAgentCommand(stored)
          setLoading(false)
          return
        }
        if (matchesWord(noWords)) {
          pendingActionRef.current = null
          agentRespond(t('assistant.agent.cancelled'))
          setLoading(false)
          return
        }
        pendingActionRef.current = null // a new command supersedes the pending confirmation
      }
      const pending = pendingRef.current
      const pendingType = pending?.kind === 'create' ? 'create_listing'
        : pending?.kind === 'edit' ? 'edit_listing' : null
      if (pending && (!parsed || parsed.type === pendingType)) {
        const details = pending.kind === 'edit' ? parseEditDetails(query) : parseListingDetails(query)
        // Merge: new values override stored ones, but stored values fill gaps — never wipe known fields with null
        const handled = await executeAgentCommand({
          type: pendingType,
          crop: details.crop || pending.crop,
          quantityKg: details.quantityKg || pending.quantityKg,
          pricePerKg: details.pricePerKg || pending.pricePerKg,
          district: details.district || pending.district,
        })
        if (handled) { setLoading(false); return }
      }
      if (parsed && parsed.type !== pendingType) pendingRef.current = null
      if (parsed && await executeAgentCommand(parsed)) { setLoading(false); return }
    } catch {
      // Fall through to the chat assistant below.
    }

    // Check fast local AgriMart Intent Engine first
    const smartLocalAnswer = getAgriMartSmartAnswer(query)

    if (smartLocalAnswer) {
      setMessages(prev => [...prev, { role: 'model', text: smartLocalAnswer, language }])
      speakText(smartLocalAnswer)
      setLoading(false)
      return
    }

    // FastAPI owns the provider request. Demo sessions keep the local fallback.
    const controller = new AbortController()
    request.current = controller
    const timeoutId = setTimeout(() => controller.abort(), 8000)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      let aiResponseText = ''
      if (session?.access_token) {
        const response = await fetch(`${API_BASE}/chatbot/assistant`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`
          },
          body: JSON.stringify({ query, language }),
          signal: controller.signal
        })
        if (response.ok) {
          const data = await response.json()
          aiResponseText = data.answer || ''
        }
      }

      if (request.current !== controller) return
      if (!aiResponseText) {
        aiResponseText = t('assistant.fallbacks.general', { query: shownQuery })
      }

      aiResponseText = aiResponseText.replace(/\*\*/g, '').replace(/`/g, '').replace(/^#+\s*/gm, '').trim()
      const modelMsg = { role: 'model', text: aiResponseText, language }
      setMessages(prev => [...prev, modelMsg])
      speakText(aiResponseText)
    } catch (err) {
      if (request.current !== controller) return
      console.warn('Assistant unavailable, using fallback:', err.message)
      const fallbackText = t('assistant.fallbacks.offline', { query: shownQuery })
      setMessages(prev => [...prev, { role: 'model', text: fallbackText, language }])
      speakText(fallbackText)
    } finally {
      clearTimeout(timeoutId)
      if (request.current === controller) {
        request.current = null
        setLoading(false)
      }
    }
  }

  // The agent only exists for signed-in users with a resolved role.
  if (authLoading || !user || !profile?.role) return null

  return (
    <>
      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-40 px-4 py-3 bg-canopy hover:bg-canopy-hover text-accent-ink rounded-full shadow-plane-2 transition-all duration-200 ease-tactile flex items-center gap-2 border border-canopy"
      >
        <Bot className="w-5 h-5" strokeWidth={1.75} />
        <span className="hidden sm:inline font-semibold text-xs tracking-wide">{t('assistant.title')}</span>
      </button>

      {/* Main AI Assistant Drawer */}
      {isOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] bg-surface text-loam shadow-plane-2 border-l border-hairline flex flex-col justify-between overflow-y-auto">
          {/* Top Header */}
          <div className="p-4 bg-oat border-b border-hairline flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-canopy-tint rounded-xl flex items-center justify-center border border-canopy/15">
                <Bot className="w-5 h-5 text-canopy" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-loam">{t('assistant.title')}</h3>
                <p className="text-[11px] text-muted">{t('assistant.subtitle')}</p>
              </div>
            </div>

            <button onClick={() => setIsOpen(false)} aria-label={t('common:actions.close')} className="p-2 text-muted hover:text-loam rounded-xl hover:bg-surface">
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="px-4 pt-3 pb-2 bg-canvas space-y-2">
            <div className="grid grid-cols-[2fr_3fr] gap-2 text-xs font-medium">
              <label className="min-w-0">{t('common:contact.language')}
                <select value={language} onChange={e => setLanguageChoice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface p-2">
                  <option value="en">English</option>
                  <option value="hi">हिन्दी</option>
                  <option value="kn">ಕನ್ನಡ</option>
                </select>
              </label>
              <label className="min-w-0">{t('common:contact.accent')}
                <select value={selectedId} disabled={isListening} onChange={e => chooseVoice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hairline bg-surface p-2">
                  <option value="">{t('common:contact.auto')} · {preferredVoice(available, language)?.lang || LANG_BCP47[language]}</option>
                  {available.map(item => <option key={item.voiceURI} value={item.voiceURI}>{item.lang} · {item.name}</option>)}
                </select>
              </label>
            </div>
            <button disabled={isListening || loading} onClick={() => speakText(t('common:contact.example'))}
              className="inline-flex items-center gap-1.5 text-xs text-canopy font-semibold disabled:opacity-50">
              <Volume2 size={15} />{t('common:contact.preview')}
            </button>
            {warning && <p role="status" className="text-xs text-status-dispute">{t(warning)}</p>}
          </div>
          {/* Voice Mic Controls */}
          <div className="pb-3 bg-canvas border-b border-hairline text-center space-y-2">
            <div className="relative inline-block">
              <button
                disabled={loading}
                aria-label={t(isListening ? 'farmer:kisanVani.stopRecording' : 'assistant.tapToSpeak')}
                onClick={toggleListening}
                className={`relative w-16 h-16 rounded-full flex items-center justify-center shadow-plane-1 transition-all duration-200 ${
                  isListening
                    ? 'bg-status-dispute text-accent-ink'
                    : 'bg-canopy hover:bg-canopy-hover text-accent-ink'
                }`}
              >
                {isListening ? <MicOff className="w-7 h-7" strokeWidth={1.75} /> : <Mic className="w-7 h-7" strokeWidth={1.75} />}
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold text-canopy">
                {isListening ? t('assistant.listening') : t('assistant.tapToSpeak')}
              </p>
              {transcript && (
                <p className="text-xs text-muted italic max-w-xs mx-auto">"{transcript}"</p>
              )}
            </div>

            {isSpeaking && (
              <button
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-terracotta-tint text-terracotta rounded-full text-xs font-semibold border border-terracotta/25"
              >
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('assistant.stopAudio')}
              </button>
            )}
          </div>

          {/* Quick Preset Questions Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto p-2.5 bg-oat/60 border-b border-hairline">
            <button
              onClick={() => handleSendQuery('where can I get the cheapest tomato price', t('assistant.quickPrompts.cheapestTomato'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.cheapestTomato')}
            </button>
            <button
              onClick={() => handleSendQuery('from which farmer can I get tomatoes', t('assistant.quickPrompts.farmerDetails'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.farmerDetails')}
            </button>
            <button
              onClick={() => handleSendQuery('how does escrow payment work', t('assistant.quickPrompts.escrowPayouts'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.escrowPayouts')}
            </button>
            {effectiveRole === 'farmer' && (
              <button
                onClick={() => handleSendQuery('list 30kg of tomato, 25rs per kg', t('assistant.agent.chipFarmer'))}
                className="px-3 py-1 bg-canopy text-accent-ink hover:bg-canopy-hover rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('assistant.agent.chipFarmer')}
              </button>
            )}
            {effectiveRole === 'buyer' && (
              <button
                onClick={() => handleSendQuery('add 10kg onion to cart', t('assistant.agent.chipBuyer'))}
                className="px-3 py-1 bg-canopy text-accent-ink hover:bg-canopy-hover rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('assistant.agent.chipBuyer')}
              </button>
            )}
            {effectiveRole === 'admin' && (
              <button
                onClick={() => handleSendQuery('open verification', t('assistant.agent.chipAdmin'))}
                className="px-3 py-1 bg-canopy text-accent-ink hover:bg-canopy-hover rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('assistant.agent.chipAdmin')}
              </button>
            )}
          </div>

          {/* Chat Messages */}
          <div className="flex-1 min-h-24 overflow-y-auto p-4 space-y-3 bg-canvas">
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-canopy text-accent-ink rounded-br-none'
                      : 'bg-surface border border-hairline text-loam rounded-bl-none shadow-plane-1'
                  }`}
                >
                  <p>{getMessageText(msg)}</p>
                  {msg.role === 'model' && (
                    <button
                      onClick={() => speakText(getMessageText(msg), msg.language)}
                      className="inline-flex items-center gap-1 text-[11px] text-canopy hover:underline font-semibold pt-0.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('assistant.readAloud')}
                    </button>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-canopy text-xs font-semibold p-2">
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                <span>{t('assistant.checking')}</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Text Input Footer */}
          <div className="p-3 bg-surface border-t border-hairline flex items-center gap-2">
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendQuery()}
              placeholder={t('assistant.placeholder')}
              className="flex-1 px-3.5 py-2.5 bg-canvas border border-hairline rounded-xl text-xs text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            />
            <button
              disabled={isListening || loading}
              aria-label={t('common:actions.send')}
              onClick={() => handleSendQuery()}
              className="p-2.5 bg-canopy hover:bg-canopy-hover text-accent-ink rounded-xl transition-colors"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
