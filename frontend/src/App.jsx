import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { CartDrawer } from './components/ui/CartDrawer';

// Pages
import Splash from './pages/Splash';
import Auth from './pages/Auth';
import FarmerDashboard from './pages/farmer/Dashboard';
import AddListing from './pages/farmer/AddListing';
import Marketplace from './pages/buyer/Marketplace';
import CropDetail from './pages/buyer/CropDetail';
import Checkout from './pages/Checkout';
import OrderHistory from './pages/OrderHistory';
import AdminMonitor from './pages/admin/Monitor';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';
import Forbidden from './pages/Forbidden';

export function App() {
  return (
    <div className="flex flex-col min-h-screen bg-[#f9f9f9] text-[#1a1c1c] font-sans antialiased selection:bg-[#006d36] selection:text-white">
      {/* Sticky Glass Header */}
      <Navbar />

      {/* Main Dynamic Workspace Content */}
      <main className="flex-1">
        <Routes>
          {/* Public Landing & Login Routes */}
          <Route path="/" element={<Splash />} />
          <Route path="/auth" element={<Auth />} />

          {/* Farmer Protected Space */}
          <Route element={<ProtectedRoute allowedRoles={['farmer']} />}>
            <Route path="/farmer/dashboard" element={<FarmerDashboard />} />
            <Route path="/farmer/add-listing" element={<AddListing />} />
          </Route>

          {/* Buyer Protected Space */}
          <Route element={<ProtectedRoute allowedRoles={['buyer']} />}>
            <Route path="/buyer/marketplace" element={<Marketplace />} />
            <Route path="/buyer/marketplace/:id" element={<CropDetail />} />
          </Route>

          {/* Admin Telemetry Space */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin/monitor" element={<AdminMonitor />} />
          </Route>

          {/* Shared Authenticated Routes */}
          <Route element={<ProtectedRoute allowedRoles={['farmer', 'buyer', 'admin']} />}>
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/orders" element={<OrderHistory />} />
            <Route path="/profile" element={<Profile />} />
          </Route>

          {/* Error Edge Cases */}
          <Route path="/403" element={<Forbidden />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {/* Slide-over Escrow Cart Drawer */}
      <CartDrawer />

      {/* Footer */}
      <Footer />
    </div>
  );
}

export default App;
