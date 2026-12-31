// Base Layout Component - Harvest Alabaster & Soft Oat
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Menu, X, LogOut, User, Settings, Sprout } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import LanguageSwitcher from './ui/LanguageSwitcher'
import Notifications from './ui/Notifications'
import { PortalBackground, PortalModeSwitcher, usePortalTheme } from './theme/PortalThemeProvider'

export default function Layout() {
  const { t } = useTranslation('common')
  const { portal } = usePortalTheme()
  const location = useLocation()
  const { user, profile, signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const navigation = [
    { name: t('nav.dashboard'), href: '/farmer/dashboard' },
    { name: t('nav.listings'), href: '/farmer/inventory' },
    { name: t('nav.orders'), href: '/farmer/orders' },
    { name: t('nav.profile'), href: '/farmer/profile' },
  ]

  const handleSignOut = async () => {
    await signOut()
    setUserMenuOpen(false)
  }

  return (
    <div data-portal={portal} className="min-h-screen bg-canvas text-loam">
      <PortalBackground portal={portal} />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-oat border-r border-hairline transform transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label={t('nav.sidebar')}
      >
        <div className="flex flex-col h-full">
          <div className="h-16 px-5 border-b border-hairline flex items-center">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-canopy rounded-xl flex items-center justify-center">
                <Sprout className="w-5 h-5 text-accent-ink" strokeWidth={1.75} />
              </div>
              <span className="font-display text-lg font-semibold text-loam">AgriMart</span>
            </Link>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" role="navigation" aria-label={t('nav.mainNavigation')}>
            {navigation.map((item) => {
              const isActive = location.pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  className={`flex items-center px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-canopy-tint text-canopy border border-canopy/15'
                      : 'text-muted hover:bg-surface/70 hover:text-loam border border-transparent'
                  }`}
                >
                  {item.name}
                </Link>
              )
            })}
          </nav>

          <div className="p-4 border-t border-hairline">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-canopy-tint rounded-full flex items-center justify-center">
                <User className="w-4 h-4 text-canopy" strokeWidth={1.75} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-loam truncate">
                  {profile?.full_name || user?.phone || t('defaults.user')}
                </p>
                <p className="text-xs text-muted capitalize">
                  {profile?.role ? t(`profile.${profile.role}`, { defaultValue: profile.role }) : ''}
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-scrim/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <main className="relative z-10 lg:pl-64 min-h-screen">
        <header className="sticky top-0 z-20 bg-surface border-b border-hairline">
          <div className="h-16 flex items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-xl border border-hairline text-loam"
                aria-label={t('nav.toggleMenu')}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" strokeWidth={1.75} /> : <Menu className="w-5 h-5" strokeWidth={1.75} />}
              </button>
              <h1 className="text-base font-semibold text-loam">
                {navigation.find((n) => location.pathname.startsWith(n.href))?.name || 'AgriMart'}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <PortalModeSwitcher className="hidden md:inline-flex" />
              <LanguageSwitcher />
              <Notifications />
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-oat"
                  aria-label={t('nav.accountMenu')}
                >
                  <div className="w-8 h-8 bg-canopy rounded-full flex items-center justify-center">
                    <User className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                  </div>
                </button>
                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-surface rounded-xl shadow-plane-2 border border-hairline py-1.5 z-50">
                    <Link
                      to={profile?.role === 'farmer' ? '/farmer/profile' : '/buyer/profile'}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-loam hover:bg-oat"
                    >
                      <Settings className="w-4 h-4 text-muted" strokeWidth={1.75} />
                      {t('nav.profile')}
                    </Link>
                    <button
                      onClick={handleSignOut}
                      className="w-full text-left px-4 py-2 text-sm text-status-dispute hover:bg-oat flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" strokeWidth={1.75} />
                      {t('nav.signOut')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
