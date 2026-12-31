// Compact editorial language switcher (EN / हिं / ಕಂ) without flag emojis
import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'
import { cn } from '../../lib/utils'

const LANG_OPTIONS = [
  { code: 'en', label: 'EN', nameKey: 'language.english' },
  { code: 'hi', label: 'हिं', nameKey: 'language.hindi' },
  { code: 'kn', label: 'ಕಂ', nameKey: 'language.kannada', nativeName: 'ಕನ್ನಡ' },
]

export function LanguageSwitcher({ className = '', showIcon = false }) {
  const { t, i18n } = useTranslation('common')
  const active = (i18n.resolvedLanguage || i18n.language || 'en').split(/[-_]/)[0]
  const currentCode = ['en', 'hi', 'kn'].includes(active) ? active : 'en'

  const changeLanguage = (code) => {
    if (code !== currentCode) {
      void i18n.changeLanguage(code)
    }
  }

  return (
    <div
      className={cn(
        'inline-flex items-center bg-oat border border-hairline rounded-xl p-0.5',
        className
      )}
      role="group"
      aria-label={t('language.selector')}
    >
      {showIcon && (
        <Globe className="w-3.5 h-3.5 text-muted ml-2 mr-1 shrink-0" strokeWidth={1.75} />
      )}
      {LANG_OPTIONS.map((lang) => {
        const isCurrent = currentCode === lang.code
        const name = t(lang.nameKey)
        return (
          <button
            key={lang.code}
            type="button"
            title={lang.nativeName ? `${name} (${lang.nativeName})` : name}
            aria-label={name}
            aria-pressed={isCurrent}
            onClick={() => changeLanguage(lang.code)}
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
