// Farmer Layout - Editorial Earth & Canopy Green, collapsible left rail, breadcrumbs & language switcher
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  MessageSquare, Menu, X, LogOut, User, Home, Mic, Package, Truck, CreditCard,
  Settings, Stethoscope, Sprout, ChevronLeft, ChevronRight, ChevronRight as BreadcrumbSep,
  CheckCircle2, Clock, CalendarClock, Users, Bell
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { formatLocalizedNumber } from '../lib/i18nData'
import Notifications from './ui/Notifications'
import LanguageSwitcher from './ui/LanguageSwitcher'
import { PortalBackground, PortalModeSwitcher } from './theme/PortalThemeProvider'

const navigation = [
  { name: 'dashboard', href: '/farmer/dashboard', icon: Home, labelKey: 'nav.dashboard' },
  { name: 'kisanVani', href: '/farmer/kisan-vani', icon: Mic, labelKey: 'layout.kisanVani' },
  { name: 'inventory', href: '/farmer/inventory', icon: Package, labelKey: 'layout.inventory' },
  { name: 'messages', href: '/farmer/messages', icon: MessageSquare, labelKey: 'contact.messages' },
  { name: 'orders', href: '/farmer/orders', icon: Package, labelKey: 'nav.orders' },
  { name: 'dispatch', href: '/farmer/dispatch', icon: Truck, labelKey: 'layout.dispatch' },
  { name: 'wallet', href: '/farmer/wallet', icon: CreditCard, labelKey: 'layout.wallet' },
  { name: 'cropDoctor', href: '/farmer/crop-doctor', icon: Stethoscope, labelKey: 'layout.cropDoctor' },
  { name: 'bookings', href: '/farmer/bookings', icon: CalendarClock, labelKey: 'layout.incomingBookings' },
  { name: 'pools', href: '/farmer/pools', icon: Users, labelKey: 'layout.groupPools' },
  { name: 'trackDelivery', href: '/farmer/track-delivery', icon: Truck, labelKey: 'layout.trackDelivery' },
  { name: 'notifications', href: '/notifications', icon: Bell, labelKey: 'layout.notifications' },
  { name: 'profile', href: '/farmer/profile', icon: User, labelKey: 'nav.profile' },
]

export default function FarmerLayout() {
  const { t, i18n } = useTranslation('common')
  const location = useLocation()
  const { profile, signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const currentNav =
    navigation.find((n) => location.pathname === n.href || location.pathname.startsWith(n.href + '/')) ||
    { labelKey: 'layout.farmerPortal' }

  const handleSignOut = async () => {
    await signOut()
    setUserMenuOpen(false)
  }

  return (
    <div data-portal="farmer" className="min-h-screen bg-canvas text-loam">
      <PortalBackground portal="farmer" />
      {/* Sidebar Rail */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-oat border-r border-hairline transform transition-all duration-200 ease-tactile lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-20' : 'w-64'}`}
        aria-label={t('layout.farmerNavigation')}
      >
        <div className="flex flex-col h-full">
          {/* Brand */}
          <div className="h-16 px-4 border-b border-hairline flex items-center justify-between">
            <Link to="/farmer/dashboard" className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 bg-canopy rounded-xl flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5 text-accent-ink" strokeWidth={1.75} />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <span className="font-display text-lg font-semibold text-loam block leading-none">
                    AgriMart
                  </span>
                  <span className="text-[11px] text-muted font-medium">{t('layout.farmerPortal')}</span>
                </div>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-muted hover:text-loam hover:bg-surface/70 transition-colors"
              aria-label={collapsed ? t('layout.expandSidebar') : t('layout.collapseSidebar')}
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" role="navigation" aria-label={t('layout.farmerMainNavigation')}>
            {navigation.map((item) => {
              const Icon = item.icon
              const label = t(item.labelKey)
              const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + '/')
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  title={collapsed ? label : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                    isActive
                      ? 'bg-canopy-tint text-canopy border border-canopy/15'
                      : 'text-muted hover:bg-surface/70 hover:text-loam border border-transparent'
                  } ${collapsed ? 'justify-center' : ''}`}
                >
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {!collapsed && <span className="truncate">{label}</span>}
                </Link>
              )
            })}
          </nav>

          {/* Farmer Status Footer */}
          {!collapsed && (
            <div className="p-3 border-t border-hairline space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface p-2.5 rounded-xl border border-hairline">
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">{t('layout.trust')}</p>
                  <p className="text-base font-bold text-canopy num-tabular mt-0.5">
                    {formatLocalizedNumber(profile?.trust_score || 96, i18n.language)}%
                  </p>
                </div>
                <div className="bg-surface p-2.5 rounded-xl border border-hairline">
                  <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">{t('layout.status')}</p>
                  <p className="text-xs font-semibold text-loam flex items-center gap-1 mt-1">
                    {profile?.is_verified ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-status-verified shrink-0" strokeWidth={1.75} />
                        <span>{t('layout.verified')}</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5 text-terracotta shrink-0" strokeWidth={1.75} />
                        <span>{t('layout.pending')}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 px-2 py-1.5">
                <div className="w-8 h-8 bg-canopy rounded-full flex items-center justify-center shrink-0">
                  <User className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-loam truncate">{profile?.full_name || t('layout.farmerPartner')}</p>
                  <p className="text-[11px] text-muted truncate">{profile?.district || t('defaults.district')}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-scrim/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content */}
      <main className={`relative z-10 min-h-screen transition-all duration-200 ease-tactile ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-20 bg-surface border-b border-hairline">
          <div className="h-16 flex items-center justify-between px-4 sm:px-6 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-xl border border-hairline text-loam hover:bg-oat"
                aria-label={t('nav.toggleMenu')}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" strokeWidth={1.75} /> : <Menu className="w-5 h-5" strokeWidth={1.75} />}
              </button>

              {/* Breadcrumbs */}
              <nav aria-label={t('layout.breadcrumb')} className="flex items-center gap-1.5 text-xs text-muted truncate">
                <Link to="/" className="hover:text-loam font-medium hidden sm:inline">AgriMart</Link>
                <BreadcrumbSep className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
                <Link to="/farmer/dashboard" className="hover:text-loam font-medium hidden sm:inline">{t('profile.farmer')}</Link>
                <BreadcrumbSep className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
                <span className="font-semibold text-loam truncate">{t(currentNav.labelKey)}</span>
              </nav>
            </div>

            <div className="flex items-center gap-3">
              <PortalModeSwitcher className="hidden md:inline-flex" />
              <LanguageSwitcher />
              <Notifications />
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-oat transition-colors"
                  aria-label={t('nav.accountMenu')}
                >
                  <div className="w-8 h-8 bg-canopy rounded-full flex items-center justify-center">
                    <User className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                  </div>
                </button>
                {userMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-48 bg-surface rounded-xl shadow-plane-2 border border-hairline py-1.5 z-50">
                      <Link
                        to="/farmer/profile"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-loam hover:bg-oat"
                      >
                        <Settings className="w-4 h-4 text-muted" strokeWidth={1.75} />
                        {t('layout.profileSettings')}
                      </Link>
                      <button
                        onClick={handleSignOut}
                        className="w-full text-left px-4 py-2 text-sm text-status-dispute hover:bg-oat flex items-center gap-2"
                      >
                        <LogOut className="w-4 h-4" strokeWidth={1.75} />
                        {t('nav.logout')}
                      </button>
                    </div>
                  </>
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
