// Compact editorial language switcher (EN / हिं / ಕಂ) without flag emojis
import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'
import { cn } from '../../lib/utils'

const LANG_OPTIONS = [
  { code: 'en', label: 'EN', title: 'English' },
  { code: 'hi', label: 'हिं', title: 'Hindi' },
  { code: 'kn', label: 'ಕಂ', title: 'Kannada' },
]

export function LanguageSwitcher({ className = '', showIcon = false }) {
  const { i18n } = useTranslation()
  const active = (i18n.language || 'en').slice(0, 2)

  return (
    <div
      className={cn(
        'inline-flex items-center bg-oat border border-hairline rounded-xl p-0.5',
        className
      )}
      role="group"
      aria-label="Language selection"
    >
      {showIcon && (
        <Globe className="w-3.5 h-3.5 text-muted ml-2 mr-1 shrink-0" strokeWidth={1.75} />
      )}
      {LANG_OPTIONS.map((lang) => {
        const isCurrent = active === lang.code
        return (
          <button
            key={lang.code}
            type="button"
            title={lang.title}
            aria-pressed={isCurrent}
            onClick={() => i18n.changeLanguage(lang.code)}
            className={cn(
              'px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-150',
              isCurrent
                ? 'bg-surface text-canopy shadow-plane-1 border border-hairline'
                : 'text-muted hover:text-loam border border-transparent'
            )}
          >
            {lang.label}
          </button>
        )
      })}
    </div>
  )
}

export default LanguageSwitcher
