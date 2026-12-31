// Portal Theme System — route/role-aware global theming for every portal page.
//
// The provider derives the active mode from the route first
// (/buyer/* -> buyer, /farmer/* -> farmer, /admin/* -> admin), falls back to
// the signed-in profile role for shared routes (e.g. /notifications), and
// finally to the buyer (white) theme for public/auth screens. It stamps
// data-portal on <html> so portalled content (modals, toasts, drawers) and
// <body> inherit the same CSS custom properties as the in-layout pages.
//
// Auth screens (Register, RoleSelect, Login demo buttons) may set a preview
// portal via setPreviewPortal so selecting a mode visibly transforms the
// whole viewport before navigation resolves the real route.
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Building2, ShieldCheck, Tractor } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { dashboardFor } from '../../lib/authProfile'
import { cn } from '../../lib/utils'

export const PORTALS = ['buyer', 'farmer', 'admin']

// Real-world photographs shown at low visibility behind every portal page.
export const PORTAL_BACKGROUNDS = {
  buyer:
    'https://images.unsplash.com/photo-1488459716781-31db52582fe9?auto=format&fit=crop&w=1600&q=80',
  farmer:
    'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?auto=format&fit=crop&w=1600&q=80',
  admin:
    'https://images.unsplash.com/photo-1560493676-04071c5f467b?auto=format&fit=crop&w=1600&q=80',
}

export function portalForPath(pathname = '') {
  if (pathname === '/buyer' || pathname.startsWith('/buyer/')) return 'buyer'
  if (pathname === '/farmer' || pathname.startsWith('/farmer/')) return 'farmer'
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin'
  return null
}

const PortalThemeContext = createContext({
  portal: 'buyer',
  routePortal: null,
  previewPortal: null,
  setPreviewPortal: () => {},
})

export function usePortalTheme() {
  return useContext(PortalThemeContext)
}

export function PortalThemeProvider({ children }) {
  const { pathname } = useLocation()
  const { profile } = useAuth()
  const [previewPortal, setPreviewPortal] = useState(null)

  const routePortal = portalForPath(pathname)
  const rolePortal = PORTALS.includes(profile?.role) ? profile.role : null
  const portal = previewPortal || routePortal || rolePortal || 'buyer'

  // A preview is transient: clear it as soon as navigation resolves a route.
  useEffect(() => {
    setPreviewPortal(null)
  }, [pathname])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.portal = portal
    root.style.colorScheme = portal === 'admin' ? 'dark' : 'light'
  }, [portal])

  const value = useMemo(
    () => ({ portal, routePortal, previewPortal, setPreviewPortal }),
    [portal, routePortal, previewPortal],
  )

  return (
    <PortalThemeContext.Provider value={value}>
      <div data-portal={portal} className="portal-theme-root min-h-screen bg-canvas text-loam">
        {children}
      </div>
    </PortalThemeContext.Provider>
  )
}

// Fixed, full-bleed, low-visibility photographic backdrop for a portal.
// Rendered once inside each portal layout; content sits in `relative z-10`.
export function PortalBackground({ portal }) {
  const active = PORTALS.includes(portal) ? portal : 'buyer'
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <img
        key={active}
        src={PORTAL_BACKGROUNDS[active]}
        alt=""
        loading="lazy"
        decoding="async"
        className="portal-bg-photo h-full w-full object-cover"
      />
      <div className="portal-bg-tint absolute inset-0" />
    </div>
  )
}

const MODE_OPTIONS = [
  { id: 'buyer', icon: Building2, label: 'Buyer', href: '/buyer/market', labelKey: 'profile.buyer' },
  { id: 'farmer', icon: Tractor, label: 'Farmer', href: '/farmer/dashboard', labelKey: 'profile.farmer' },
  { id: 'admin', icon: ShieldCheck, label: 'Admin', href: '/admin', labelKey: 'profile.admin' },
]

// Segmented Buyer / Farmer / Admin mode switch for portal headers.
// Selecting a mode routes to that portal's home. Demo previews (farmer /
// buyer) switch the demo account first so the whole viewport — canvas,
// cards, typography and navigation — transforms with the mode. Real
// accounts are single-role: other modes resolve through ProtectedRoute
// back to the account's own dashboard (admin stays real-session only).
export function PortalModeSwitcher({ className = '' }) {
  const { t } = useTranslation('common')
  const { portal } = usePortalTheme()
  const { profile, isDemo, signInDemo } = useAuth()
  const navigate = useNavigate()

  const selectMode = (mode) => {
    if (mode.id === portal && mode.id === profile?.role) {
      navigate(mode.href)
      return
    }
    if (isDemo && mode.id !== 'admin') {
      signInDemo(mode.id)
      navigate(dashboardFor(mode.id), { replace: true })
      return
    }
    navigate(mode.href)
  }

  return (
    <div
      className={cn('inline-flex items-center bg-oat border border-hairline rounded-xl p-0.5', className)}
      role="group"
      aria-label={t('layout.portalMode', { defaultValue: 'Portal mode' })}
    >
      {MODE_OPTIONS.map((mode) => {
        const Icon = mode.icon
        const isActive = portal === mode.id
        return (
          <button
            key={mode.id}
            type="button"
            aria-pressed={isActive}
            aria-label={t(mode.labelKey, { defaultValue: mode.label })}
            onClick={() => selectMode(mode)}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors duration-150',
              isActive
                ? 'bg-surface text-canopy shadow-plane-1 border border-hairline'
                : 'text-muted hover:text-loam border border-transparent',
            )}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden xl:inline">{t(mode.labelKey, { defaultValue: mode.label })}</span>
          </button>
        )
      })}
    </div>
  )
}
