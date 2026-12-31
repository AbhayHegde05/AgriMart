// i18n Configuration
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { localizeDigitsPostProcessor } from '../lib/i18nData'

import enFarmer from './locales/en/farmer.json'
import hiFarmer from './locales/hi/farmer.json'
import knFarmer from './locales/kn/farmer.json'
import enCommon from './locales/en/common.json'
import hiCommon from './locales/hi/common.json'
import knCommon from './locales/kn/common.json'
import enLanding from './locales/en/landing.json'
import hiLanding from './locales/hi/landing.json'
import knLanding from './locales/kn/landing.json'
import enBuyer from './locales/en/buyer.json'
import hiBuyer from './locales/hi/buyer.json'
import knBuyer from './locales/kn/buyer.json'
import enAdmin from './locales/en/admin.json'
import hiAdmin from './locales/hi/admin.json'
import knAdmin from './locales/kn/admin.json'
import enData from './locales/en/data.json'
import hiData from './locales/hi/data.json'
import knData from './locales/kn/data.json'

export const SUPPORTED_LANGUAGES = ['en', 'hi', 'kn']
export const DEFAULT_LANGUAGE = 'en'
export const LANGUAGE_STORAGE_KEY = 'agrimart_language'

export function normalizeLanguage(value) {
  if (typeof value !== 'string') return null
  const code = value.trim().toLowerCase().split(/[-_]/)[0]
  return SUPPORTED_LANGUAGES.includes(code) ? code : null
}

export function getStoredLanguage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_LANGUAGE
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)) || DEFAULT_LANGUAGE
  } catch {
    return DEFAULT_LANGUAGE
  }
}

function storeLanguage(language) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Storage may be unavailable (private mode, blocked cookies); language still works in memory.
  }
}

export function applyDocumentLanguage(language) {
  if (typeof document === 'undefined') return
  const code = normalizeLanguage(language) || DEFAULT_LANGUAGE
  document.documentElement.lang = code
}

const resources = {
  en: {
    farmer: enFarmer,
    buyer: enBuyer,
    admin: enAdmin,
    common: enCommon,
    landing: enLanding,
    data: enData,
  },
  hi: {
    farmer: hiFarmer,
    buyer: hiBuyer,
    admin: hiAdmin,
    common: hiCommon,
    landing: hiLanding,
    data: hiData,
  },
  kn: {
    farmer: knFarmer,
    buyer: knBuyer,
    admin: knAdmin,
    common: knCommon,
    landing: knLanding,
    data: knData,
  },
}

const initialLanguage = getStoredLanguage()

i18n.on('languageChanged', (language) => {
  const code = normalizeLanguage(language) || DEFAULT_LANGUAGE
  storeLanguage(code)
  applyDocumentLanguage(code)
})

i18n
  .use(initReactI18next)
  .use({
    type: 'postProcessor',
    name: 'nativeDigits',
    process: localizeDigitsPostProcessor,
  })
  .init({
    resources,
    lng: initialLanguage,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    load: 'languageOnly',
    defaultNS: 'common',
    fallbackNS: 'common',
    ns: ['common', 'farmer', 'buyer', 'admin', 'landing', 'data'],
    postProcess: ['nativeDigits'],
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  })

applyDocumentLanguage(initialLanguage)

// Keep multiple open tabs in sync when the language is changed elsewhere.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== LANGUAGE_STORAGE_KEY) return
    const next = normalizeLanguage(event.newValue)
    if (next && next !== normalizeLanguage(i18n.language)) {
      i18n.changeLanguage(next)
    }
  })
}

export default i18n
