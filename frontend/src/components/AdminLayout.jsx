// Admin Layout - Clean analytical light-editorial command rail
import { Outlet, Link, useLocation } from 'react-router-dom'
import {
  Menu, X, LogOut, User, BarChart2, Users, Shield,
  AlertTriangle, Building2, Search, Sprout, ChevronLeft, ChevronRight
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import LanguageSwitcher from './ui/LanguageSwitcher'

const navigation = [
  { name: 'metrics', href: '/admin/metrics', icon: BarChart2, label: 'System Metrics' },
  { name: 'verification', href: '/admin/verification', icon: Users, label: 'User Verification' },
  { name: 'escrow', href: '/admin/escrow', icon: Shield, label: 'Escrow Manager' },
  { name: 'disputes', href: '/admin/disputes', icon: AlertTriangle, label: 'Dispute Resolution' },
  { name: 'kiosks', href: '/admin/kiosks', icon: Building2, label: 'Kiosk Registration' },
  { name: 'fraud', href: '/admin/fraud', icon: Search, label: 'Fraud Detection' },
]

export default function AdminLayout() {
  const location = useLocation()
  const { signOut } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const currentNav =
    navigation.find((n) => location.pathname === n.href || location.pathname.startsWith(n.href + '/')) ||
    { label: 'Admin Command' }

  const handleSignOut = async () => {
    await signOut()
    setUserMenuOpen(false)
  }

  return (
    <div className="min-h-screen bg-canvas text-loam">
      <aside
        className={`fixed inset-y-0 left-0 z-40 bg-oat border-r border-hairline transform transition-all duration-200 ease-tactile lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-20' : 'w-64'}`}
        aria-label="Admin navigation"
      >
        <div className="flex flex-col h-full">
          <div className="h-16 px-4 border-b border-hairline flex items-center justify-between">
            <Link to="/admin/metrics" className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 bg-canopy rounded-xl flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5 text-white" strokeWidth={1.75} />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <span className="font-display text-lg font-semibold text-loam block leading-none">
                    AgriMart
                  </span>
                  <span className="text-[11px] text-muted font-medium">Governance Desk</span>
                </div>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-muted hover:text-loam hover:bg-surface/70"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" strokeWidth={1.75} /> : <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />}
            </button>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {navigation.map((item) => {
              const Icon = item.icon
              const isActive = location.pathname === item.href || location.pathname.startsWith(item.href + '/')
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                    isActive
                      ? 'bg-canopy-tint text-canopy border border-canopy/15'
                      : 'text-muted hover:bg-surface/70 hover:text-loam border border-transparent'
                  } ${collapsed ? 'justify-center' : ''}`}
                >
                  <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              )
            })}
          </nav>

          {!collapsed && (
            <div className="p-4 border-t border-hairline">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-canopy rounded-full flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-white" strokeWidth={1.75} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-loam truncate">Administrator</p>
                  <p className="text-[11px] text-muted">Operations &amp; Escrow</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-30 bg-loam/35 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      <main className={`min-h-screen transition-all duration-200 ease-tactile ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="sticky top-0 z-20 bg-surface border-b border-hairline">
          <div className="h-16 flex items-center justify-between px-4 sm:px-6 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-xl border border-hairline text-loam hover:bg-oat"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" strokeWidth={1.75} /> : <Menu className="w-5 h-5" strokeWidth={1.75} />}
              </button>

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted truncate">
                <Link to="/" className="hover:text-loam font-medium hidden sm:inline">AgriMart</Link>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
                <Link to="/admin/metrics" className="hover:text-loam font-medium hidden sm:inline">Admin</Link>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline text-muted/60" strokeWidth={1.75} />
                <span className="font-semibold text-loam truncate">{currentNav.label}</span>
              </nav>
            </div>

            <div className="flex items-center gap-3">
              <LanguageSwitcher />
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-oat"
                  aria-label="Admin menu"
                >
                  <div className="w-8 h-8 bg-canopy rounded-full flex items-center justify-center">
                    <User className="w-4 h-4 text-white" strokeWidth={1.75} />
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
                        Sign Out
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
