// Main App with Routing
import { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { setSentryUser } from './lib/sentry'
import { useTranslation } from 'react-i18next'
import { useAuth } from './hooks/useAuth'
import { dashboardFor } from './lib/authProfile'
import { CALLBACK_PATH } from './lib/googleAuth'
import ListingInbox from './pages/shared/ListingInbox'
import FarmerLayout from './components/FarmerLayout'
import BuyerLayout from './components/BuyerLayout'
import AdminLayout from './components/AdminLayout'
import LoadingScreen from './components/ui/LoadingScreen'
import AgriAssistant from './components/ai/AgriAssistant'

// Landing + Auth
import LandingPage from './pages/auth/LandingPage'
import Login from './pages/auth/Login'
import Register from './pages/auth/Register'
import RoleSelect from './pages/auth/RoleSelect'
import Verify from './pages/auth/Verify'

// Farmer Pages
import FarmerDashboard from './pages/farmer/FarmerDashboard'
import KisanVaniVoiceAction from './pages/farmer/KisanVaniVoiceAction'
import InventoryManager from './pages/farmer/InventoryManager'
import CreateListing from './pages/farmer/CreateListing'
import OrderHub from './pages/farmer/OrderHub'
import DispatchManager from './pages/farmer/DispatchManager'
import WalletPayouts from './pages/farmer/WalletPayouts'
import FarmerProfile from './pages/farmer/FarmerProfile'
import CropDoctor from './pages/farmer/CropDoctor'
import IncomingBookings from './pages/farmer/IncomingBookings'
import PooledListings from './pages/farmer/PooledListings'

// Buyer Pages
import MarketCatalog from './pages/buyer/MarketCatalog'
import ListingDetail from './pages/buyer/ListingDetail'
import NegotiationCart from './pages/buyer/NegotiationCart'
import ActiveOrders from './pages/buyer/ActiveOrders'
import OrderTracking from './pages/buyer/OrderTracking'
import BusinessProfile from './pages/buyer/BusinessProfile'
import DemandChatbot from './pages/buyer/DemandChatbot'
import ForwardBookings from './pages/buyer/ForwardBookings'

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard'
import SystemMetrics from './pages/admin/SystemMetrics'
import UserVerification from './pages/admin/UserVerification'
import EscrowManager from './pages/admin/EscrowManager'
import DisputeResolution from './pages/admin/DisputeResolution'
import KioskRegistration from './pages/admin/KioskRegistration'
import FraudDetection from './pages/admin/FraudDetection'
import AnalyticsOverview from './pages/admin/AnalyticsOverview'

// Shared authenticated pages
import NotificationsPage from './pages/shared/NotificationsPage'
import TransportMarketplace from './pages/shared/TransportMarketplace'

function ProtectedRoute({ children, allowedRoles }) {
  const { t } = useTranslation('common')
  const { user, profile, loading, isDemo } = useAuth()

  if (loading) {
    return <LoadingScreen message={t('loadingScreen.dashboard')} showConnectionStatus={true} />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  // Admin routes require a real Supabase session with the admin role.
  // Demo previews (localStorage only) can never enter the admin portal,
  // and the backend re-verifies the role server-side on every admin API call.
  if (allowedRoles.includes('admin') && isDemo) {
    return <Navigate to="/login" replace />
  }

  if (!profile?.role || !allowedRoles.includes(profile.role)) {
    return <Navigate to={dashboardFor(profile?.role)} replace />
  }
  return children
}

function RootRedirect() {
  const { t } = useTranslation('common')
  const { user, profile, loading } = useAuth()
  if (loading) return <LoadingScreen message={t('loadingScreen.initializing')} showConnectionStatus />
  return user ? <Navigate to={dashboardFor(profile?.role)} replace /> : <LandingPage />
}

// The shared notifications page keeps each portal's layout chrome by picking
// the layout that matches the signed-in profile's role.
function NotificationsRoute() {
  const { profile } = useAuth()
  const Layout =
    profile?.role === 'farmer' ? FarmerLayout :
    profile?.role === 'buyer' ? BuyerLayout :
    AdminLayout
  return <Layout />
}

function GoogleCallback() {
  const { t } = useTranslation('common')
  const { user, callbackError, loading } = useAuth()
  if (loading) return <LoadingScreen message={t('loadingScreen.google')} />
  if (callbackError || !user) {
    return <Navigate to="/login" state={{ error: callbackError || t('errors.googleRestart') }} replace />
  }
  return <Navigate to="/" replace />
}

function App() {
  const { t } = useTranslation('common')
  const { user, profile, profileError, retryProfile, signOut } = useAuth()

  // Correlate crashes with the signed-in account id only (no PII).
  useEffect(() => { setSentryUser(user?.id) }, [user?.id])

  if (profileError) {
    return (
      <main className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div className="plane-1 max-w-sm space-y-5 p-7 text-center">
          <h1 className="text-xl font-display text-loam">{t('errors.accountUnavailable')}</h1>
          <p role="alert" className="text-muted text-sm">{profileError}</p>
          <button onClick={retryProfile} className="btn-canopy w-full py-3">{t('errors.tryAgain')}</button>
          <button onClick={signOut} className="text-sm text-canopy font-semibold">{t('errors.signOut')}</button>
        </div>
      </main>
    )
  }

  return (
    <>
    <Routes>
      {/* Root: Landing or Dashboard */}
      <Route path="/" element={<RootRedirect />} />

      {/* Public Auth Routes */}
      <Route path={CALLBACK_PATH} element={<GoogleCallback />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/verify" element={<Verify />} />
      <Route path="/role-select" element={<RoleSelect />} />
      
      {/* Farmer Routes */}
      <Route element={
        <ProtectedRoute allowedRoles={['farmer']}>
          <FarmerLayout />
        </ProtectedRoute>
      }>
        <Route path="/farmer/dashboard" element={<FarmerDashboard />} />
        <Route path="/farmer/kisan-vani" element={<KisanVaniVoiceAction />} />
        <Route path="/farmer/voice-action" element={<KisanVaniVoiceAction />} />
        <Route path="/farmer/inventory" element={<InventoryManager />} />
        <Route path="/farmer/create-listing" element={<CreateListing />} />
        <Route path="/farmer/messages" element={<ListingInbox role="farmer" />} />
        <Route path="/farmer/orders" element={<OrderHub />} />
        <Route path="/farmer/dispatch" element={<DispatchManager />} />
        <Route path="/farmer/wallet" element={<WalletPayouts />} />
        <Route path="/farmer/profile" element={<FarmerProfile />} />
        <Route path="/farmer/crop-doctor" element={<CropDoctor />} />
        <Route path="/farmer/bookings" element={<IncomingBookings />} />
        <Route path="/farmer/pools" element={<PooledListings />} />
        <Route path="/farmer/transport" element={<TransportMarketplace />} />
      </Route>
      
      {/* Buyer Routes */}
      <Route element={
        <ProtectedRoute allowedRoles={['buyer']}>
          <BuyerLayout />
        </ProtectedRoute>
      }>
        <Route path="/buyer/market" element={<MarketCatalog />} />
        <Route path="/buyer/listing/:id" element={<ListingDetail />} />
        <Route path="/buyer/cart" element={<NegotiationCart />} />
        <Route path="/buyer/messages" element={<ListingInbox role="buyer" />} />
        <Route path="/buyer/orders" element={<ActiveOrders />} />
        <Route path="/buyer/orders/track/:orderId" element={<OrderTracking />} />
        <Route path="/buyer/profile" element={<BusinessProfile />} />
        <Route path="/buyer/chatbot" element={<DemandChatbot />} />
        <Route path="/buyer/bookings" element={<ForwardBookings />} />
        <Route path="/buyer/transport" element={<TransportMarketplace />} />
      </Route>
      
      {/* Admin Routes */}
      <Route path="/admin" element={
        <ProtectedRoute allowedRoles={['admin']}>
          <AdminLayout />
        </ProtectedRoute>
      }>
        <Route index element={<AdminDashboard />} />
        <Route path="/admin/metrics" element={<SystemMetrics />} />
        <Route path="/admin/verification" element={<UserVerification />} />
        <Route path="/admin/escrow" element={<EscrowManager />} />
        <Route path="/admin/disputes" element={<DisputeResolution />} />
        <Route path="/admin/kiosks" element={<KioskRegistration />} />
        <Route path="/admin/fraud" element={<FraudDetection />} />
        <Route path="/admin/analytics" element={<AnalyticsOverview />} />
      </Route>

      {/* Shared authenticated notifications route */}
      <Route
        path="/notifications"
        element={
          <ProtectedRoute allowedRoles={['farmer', 'buyer', 'admin']}>
            <NotificationsRoute />
          </ProtectedRoute>
        }
      >
        <Route index element={<NotificationsPage />} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    {/* Voice agent: available on every signed-in screen (renders null for guests) */}
    <AgriAssistant userRole={profile?.role || 'farmer'} />
    </>
  )
}

export default App
