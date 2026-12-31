import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Phone, PhoneCall, Mic, MicOff, Send, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useListingMessages } from '../../hooks/useListingMessages'
import { supabase } from '../../lib/supabaseClient'
import { messageFor, phoneLink, validId } from '../../lib/contact'
import { LANG_BCP47 } from '../../lib/voiceLanguage'
import { localeForLanguage, translateCrop } from '../../lib/i18nData'

export default function FarmerConnectModal({ listing, thread, role = 'buyer', onClose }) {
  const { user } = useAuth()
  const { t, i18n } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const dialog = useRef(null)
  const end = useRef(null)
  const input = useRef(null)
  const mic = useRef(null)
  const [listening, setListening] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState('')
  const [limit, setLimit] = useState(60)
  const [contact, setContact] = useState()
  const farmer = role === 'farmer'
  const id = listing?.id
  const buyerId = farmer ? thread?.buyer_id : user?.id
  const eligible = validId(id) && validId(user?.id) && validId(buyerId)
  const language = i18n.resolvedLanguage || 'en'

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    if (!eligible) return
    let active = true
    // Only dial a number from the listing's actual farmer profile. Never trust demo/local data.
    async function resolve() {
      try {
        const { data, error } = await supabase.from('produce_listings')
          .select('farmer_id,crop_type,farmers(full_name,marketplace_phone)').eq('id', id).single()
        if (error || !data || (thread && data.farmer_id !== thread.farmer_id)) throw Error()
        if (active) setContact(data)
      } catch {
        if (active) setContact(null)
      }
    }
    resolve()
    return () => { active = false }
  }, [eligible, id, thread])

  const { rows, error, refresh } = useListingMessages(user?.id, role, {
    listing_id: id, buyer_id: buyerId, farmer_id: contact?.farmer_id,
  }, limit)
  const name = farmer ? thread?.buyer_name : contact?.farmers?.full_name
  const phone = !farmer && phoneLink(contact?.farmers?.marketplace_phone)
  const last = rows?.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [last])
  useEffect(() => {
    setListening(false)
    return () => {
      const current = mic.current
      mic.current = null
      current?.abort()
    }
  }, [language])

  function dictate() {
    if (mic.current) return mic.current.stop()
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return setFailure('buyer:connect.speechUnsupportedAlert')
    setFailure('')
    const rec = new Recognition()
    mic.current = rec
    rec.lang = LANG_BCP47[language]
    rec.onresult = event => {
      if (mic.current === rec) setDraft((draft + ' ' + event.results[0][0].transcript).trim().slice(0, 1500))
    }
    rec.onend = () => {
      if (mic.current !== rec) return
      mic.current = null
      setListening(false)
    }
    rec.onerror = () => {
      if (mic.current === rec) setFailure('buyer:assistant.alerts.micStartFailed')
      rec.onend()
    }
    try { rec.start(); setListening(true) } catch { rec.onerror() }
  }

  async function send(event) {
    event.preventDefault()
    const payload = messageFor(id, buyerId, draft)
    if (!payload || !contact || sending || listening) return
    setSending(true)
    setFailure('')
    try {
      const result = await supabase.from('listing_messages').insert(payload)
      if (result.error) throw result.error
      setDraft('')
      refresh()
    } catch {
      setFailure('contact.failed')
    } finally {
      setSending(false)
    }
  }

  return (
    <dialog ref={dialog} onCancel={onClose} aria-label={t('contact.messages')}
      className="m-auto w-[94vw] max-w-xl rounded-2xl bg-surface text-loam p-0 shadow-plane-2 backdrop:bg-scrim/55">
      <div className="flex h-[min(620px,86dvh)] flex-col">
        <header className="flex items-center justify-between gap-3 bg-canopy p-5 text-accent-ink">
          <div className="min-w-0">
            <h2 className="truncate font-semibold text-accent-ink">{name || t(farmer ? 'contact.buyer' : 'contact.farmer')}</h2>
            <p className="text-xs text-accent-ink/80">{translateCrop(td, contact?.crop_type || listing?.crop_type)}</p>
          </div>
          {phone && <a href={phone} className="ml-auto flex gap-2 items-center bg-surface text-canopy text-xs font-semibold rounded-xl p-3"><Phone strokeWidth={1.75} size={16}/>{t('contact.call')}</a>}
          <button onClick={onClose} aria-label={t('actions.close')} className="p-2"><X strokeWidth={1.75} size={20}/></button>
        </header>
        {!eligible || contact === null ? <p className="p-6">{t('contact.unavailable')}</p>
          : !contact ? <p className="p-6">{t('actions.loading')}</p> : <>
            {!farmer && <div className="flex flex-wrap gap-2 items-center justify-between p-3 text-xs bg-oat">
              <span>{phone ? phone.slice(4) : t('contact.noPhone')}</span>
              <button disabled={sending || listening} onClick={() => { setDraft(draft || t('contact.draft')); input.current?.focus() }}
                className="inline-flex gap-2 items-center text-canopy font-semibold"><PhoneCall strokeWidth={1.75} size={15}/>{t('contact.callback')}</button>
            </div>}
            <div role="log" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas p-4">
              {error ? <p>{t('contact.error')} <button className="underline" onClick={refresh}>{t('actions.retry')}</button></p>
                : !rows?.length && <p className="text-center text-sm text-muted p-5">{t(rows ? 'contact.start' : 'actions.loading')}</p>}
              {rows?.length === limit && <button className="text-xs underline" onClick={() => setLimit(limit + 60)}>{t('contact.earlier')}</button>}
              {rows?.map(row => {
                const mine = row.sender_id === user.id
                const callback = farmer && !mine && phoneLink(row.body.match(/(?:\+?\d[\d ()-]{7,}\d)\s*$/)?.[0])
                return <div key={row.id} className={'w-fit max-w-[86%] rounded-2xl p-3 text-sm ' + (mine ? 'ml-auto bg-canopy text-accent-ink' : 'bg-surface border border-hairline')}>
                  <p className="whitespace-pre-wrap break-words">{row.body}</p>
                  {callback && <a className="block underline my-1" href={callback}>{t('contact.callBuyer')}</a>}
                  <time className="block text-[10px] mt-1 opacity-75">{new Date(row.created_at).toLocaleString(localeForLanguage(language), { dateStyle: 'short', timeStyle: 'short' })}</time>
                </div>
              })}
              <div ref={end} />
            </div>
            {failure && <p role="alert" className="p-2 text-sm text-status-dispute">{t(failure)}</p>}
            <form onSubmit={send} className="flex items-center gap-2 p-3 border-t border-hairline">
              <button type="button" disabled={sending} onClick={dictate} aria-pressed={listening} aria-label={t('buyer:connect.speakMessage')} className="p-2">
                {listening ? <MicOff strokeWidth={1.75} size={20}/> : <Mic strokeWidth={1.75} size={20}/>}
              </button>
              <input ref={input} value={draft} maxLength={1500} disabled={sending || listening}
                onChange={event => setDraft(event.target.value)} aria-label={t('contact.compose')}
                placeholder={t(listening ? 'buyer:connect.listeningPlaceholder' : 'contact.compose')}
                className="flex-1 min-w-0 rounded-xl bg-canvas border border-hairline p-3 text-sm"/>
              <button disabled={!draft.trim() || sending || listening || !rows} aria-label={t('actions.send')} className="rounded-xl p-3 text-accent-ink bg-canopy disabled:opacity-40"><Send strokeWidth={1.75} size={18}/></button>
            </form>
          </>}
      </div>
    </dialog>
  )
}
