// Admin Layout - Clean analytical light-editorial command rail
import { Outlet, Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Menu, X, LogOut, User, BarChart2, Users, Shield,
  AlertTriangle, Search, Sprout, ChevronLeft, ChevronRight,
  LineChart, Bell, LayoutDashboard
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import LanguageSwitcher from './ui/LanguageSwitcher'
import Notifications from './ui/Notifications'
import { PortalBackground, PortalModeSwitcher } from './theme/PortalThemeProvider'
import LoadingScreen from './ui/LoadingScreen'

const navigation = [
  { name: 'dashboard', href: '/admin', icon: LayoutDashboard, labelKey: 'layout.adminDashboard' },
  { name: 'metrics', href: '/admin/metrics', icon: BarChart2, labelKey: 'layout.systemMetrics' },
  { name: 'analytics', href: '/admin/analytics', icon: LineChart, labelKey: 'layout.analyticsOverview' },
  { name: 'verification', href: '/admin/verification', icon: Users, labelKey: 'layout.userVerification' },
  { name: 'escrow', href: '/admin/escrow', icon: Shield, labelKey: 'layout.escrowManager' },
  { name: 'disputes', href: '/admin/disputes', icon: AlertTriangle, labelKey: 'layout.disputeResolution' },
  { name: 'fraud', href: '/admin/fraud', icon: Search, labelKey: 'layout.fraudDetection' },
  { name: 'notifications', href: '/notifications', icon: Bell, labelKey: 'layout.notifications' },
]

export default function AdminLayout() {
  const { t } = useTranslation('common')
  const location = useLocation()
  const navigate = useNavigate()
  const { user, profile, loading: authLoading, isDemo, signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  // Exact-match first so "/admin" (Dashboard) does not also highlight
  // alongside "/admin/metrics" via the prefix rule.
  const currentNav =
    navigation.find((n) => location.pathname === n.href) ||
    navigation.find((n) => n.href !== '/admin' && location.pathname.startsWith(n.href + '/')) ||
    { labelKey: 'layout.adminCommand' }

  const handleSignOut = async () => {
    await signOut()
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
    navigate('/login', { replace: true })
  }

  // Hard guard: the admin chrome (sidebar/header) must never render for
  // signed-out, demo, or non-admin users — those cases show only the
  // loading screen or the standalone login page, never both at once.
  if (authLoading) {
    return <LoadingScreen message={t('loadingScreen.dashboard')} showConnectionStatus={true} />
  }
  if (!user || isDemo || profile?.role !== 'admin') {
    return <Navigate to="/login" replace />
  }

  return (
    <div data-portal="admin" className="min-h-screen bg-canvas text-loam">
      <PortalBackground portal="admin" />
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-oat border-r border-hairline transform transition-all duration-200 ease-tactile lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-20' : 'w-64'}`}
        aria-label={t('layout.adminNavigation')}
      >
        <div className="flex flex-col h-full">
          <div className="h-16 px-4 border-b border-hairline flex items-center justify-between">
            <Link to="/admin" className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 bg-canopy rounded-xl flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5 text-accent-ink" strokeWidth={1.75} />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <span className="font-display text-lg font-semibold text-loam block leading-none">
                    AgriMart
                  </span>
                  <span className="text-[11px] text-muted font-medium">{t('layout.governanceDesk')}</span>
                </div>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-muted hover:text-loam hover:bg-surface/70"
              aria-label={collapsed ? t('layout.expandSidebar') : t('layout.collapseSidebar')}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" strokeWidth={1.75} /> : <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />}
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" role="navigation" aria-label={t('layout.adminMainNavigation')}>
            {navigation.map((item) => {
              const Icon = item.icon
              const label = t(item.labelKey)
              const isActive = item.href === '/admin'
                ? location.pathname === item.href
                : location.pathname === item.href || location.pathname.startsWith(item.href + '/')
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
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span className="truncate">{label}</span>}
                </Link>
              )
            })}
          </nav>

          {!collapsed && (
            <div className="p-4 border-t border-hairline">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-canopy rounded-full flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-loam truncate">{t('layout.administrator')}</p>
                  <p className="text-[11px] text-muted">{t('layout.opsEscrow')}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-30 bg-scrim/45 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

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

              <nav aria-label={t('layout.breadcrumb')} className="flex items-center gap-1.5 text-xs text-muted truncate">
                <Link to="/" className="hover:text-loam font-medium hidden sm:inline">AgriMart</Link>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
                <Link to="/admin" className="hover:text-loam font-medium hidden sm:inline">{t('profile.admin')}</Link>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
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
                  className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-oat"
                  aria-label={t('layout.adminMenu')}
                >
                  <div className="w-8 h-8 bg-canopy rounded-full flex items-center justify-center">
                    <User className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                  </div>
                </button>
                {userMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                    <div className="absolute right-0 mt-2 w-44 bg-surface rounded-xl shadow-plane-2 border border-hairline py-1.5 z-50">
                      <button
                        onClick={handleSignOut}
                        className="w-full text-left px-4 py-2 text-sm text-status-dispute hover:bg-oat flex items-center gap-2"
                      >
                        <LogOut className="w-4 h-4" strokeWidth={1.75} />
                        {t('nav.signOut')}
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
