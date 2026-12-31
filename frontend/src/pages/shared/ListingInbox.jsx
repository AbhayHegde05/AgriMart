import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquare, ChevronRight } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useListingMessages } from '../../hooks/useListingMessages'
import { translateCrop, localeForLanguage } from '../../lib/i18nData'
import FarmerConnectModal from '../../components/farmer/FarmerConnectModal'

export default function ListingInbox({ role }) {
  const { user } = useAuth()
  const { t, i18n } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const [thread, setThread] = useState(null)
  const [limit, setLimit] = useState(50)
  const { rows, error, refresh } = useListingMessages(user?.id, role, null, limit)
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <h1 className="flex items-center gap-3 text-2xl font-semibold"><MessageSquare />{t('contact.messages')}</h1>
      <div className="rounded-2xl border border-hairline bg-surface divide-y divide-hairline overflow-hidden">
        {error ? <p className="p-6">{t('contact.error')} <button className="underline" onClick={refresh}>{t('actions.retry')}</button></p>
          : !rows?.length && <p className="p-6 text-muted">{t(rows ? 'contact.empty' : 'actions.loading')}</p>}
        {rows?.map(row => (
          <button key={row.id} onClick={() => setThread(row)} className="flex items-center gap-3 w-full text-left p-5 hover:bg-oat">
            <span className="flex-1 min-w-0">
              <strong>{role === 'farmer' ? row.buyer_name : row.farmer_name}</strong>
              <span className="ml-2 text-xs text-canopy">{translateCrop(td, row.crop)}</span>
              <span className="block truncate mt-1 text-sm text-muted">{row.body}</span>
            </span>
            <time className="text-xs text-muted">{new Date(row.created_at).toLocaleDateString(localeForLanguage(i18n.language))}</time>
            <ChevronRight size={18} />
          </button>
        ))}
        {rows?.length === limit && <button className="w-full p-3" onClick={() => setLimit(limit + 50)}>{t('contact.earlier')}</button>}
      </div>
      {thread && <FarmerConnectModal listing={{ id: thread.listing_id }} thread={thread} role={role}
        onClose={() => { setThread(null); refresh() }} />}
    </section>
  )
}
