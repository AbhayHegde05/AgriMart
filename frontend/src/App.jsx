// Main App with Routing
import { Routes, Route, Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from './hooks/useAuth'
import { dashboardFor } from './lib/authProfile'
import { CALLBACK_PATH } from './lib/googleAuth'
import FarmerLayout from './components/FarmerLayout'
import BuyerLayout from './components/BuyerLayout'
import AdminLayout from './components/AdminLayout'
import LoadingScreen from './components/ui/LoadingScreen'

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

// Buyer Pages
import MarketCatalog from './pages/buyer/MarketCatalog'
import ListingDetail from './pages/buyer/ListingDetail'
import NegotiationCart from './pages/buyer/NegotiationCart'
import ActiveOrders from './pages/buyer/ActiveOrders'
import OrderTracking from './pages/buyer/OrderTracking'
import BusinessProfile from './pages/buyer/BusinessProfile'
import DemandChatbot from './pages/buyer/DemandChatbot'

// Admin Pages
import SystemMetrics from './pages/admin/SystemMetrics'
import UserVerification from './pages/admin/UserVerification'
import EscrowManager from './pages/admin/EscrowManager'
import DisputeResolution from './pages/admin/DisputeResolution'
import KioskRegistration from './pages/admin/KioskRegistration'
import FraudDetection from './pages/admin/FraudDetection'

function ProtectedRoute({ children, allowedRoles }) {
  const { t } = useTranslation('common')
  const { user, profile, loading } = useAuth()
  
  if (loading) {
    return <LoadingScreen message={t('loadingScreen.dashboard')} showConnectionStatus={true} />
  }
  
  if (!user) {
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
  const { profileError, retryProfile, signOut } = useAuth()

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
        <Route path="/farmer/orders" element={<OrderHub />} />
        <Route path="/farmer/dispatch" element={<DispatchManager />} />
        <Route path="/farmer/wallet" element={<WalletPayouts />} />
        <Route path="/farmer/profile" element={<FarmerProfile />} />
        <Route path="/farmer/crop-doctor" element={<CropDoctor />} />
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
        <Route path="/buyer/orders" element={<ActiveOrders />} />
        <Route path="/buyer/orders/track/:orderId" element={<OrderTracking />} />
        <Route path="/buyer/profile" element={<BusinessProfile />} />
        <Route path="/buyer/chatbot" element={<DemandChatbot />} />
      </Route>
      
      {/* Admin Routes */}
      <Route element={
        <ProtectedRoute allowedRoles={['admin']}>
          <AdminLayout />
        </ProtectedRoute>
      }>
        <Route path="/admin/metrics" element={<SystemMetrics />} />
        <Route path="/admin/verification" element={<UserVerification />} />
        <Route path="/admin/escrow" element={<EscrowManager />} />
        <Route path="/admin/disputes" element={<DisputeResolution />} />
        <Route path="/admin/kiosks" element={<KioskRegistration />} />
        <Route path="/admin/fraud" element={<FraudDetection />} />
      </Route>
      
      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
