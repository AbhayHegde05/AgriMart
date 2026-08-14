import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Sprout,
  ShoppingBag,
  User,
  Shield,
  LayoutDashboard,
  PlusCircle,
  Store,
  Clock,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Bell
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { motion, AnimatePresence } from 'framer-motion';

export const Navbar = () => {
  const { isAuthenticated, role, user, logout } = useAuth();
  const { setIsCartOpen, totalItemCount } = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isActive = (path) => location.pathname === path;

  const handleLogout = () => {
    logout();
    setProfileMenuOpen(false);
    navigate('/auth');
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-white/70 backdrop-blur-[30px] border-b border-slate-900/10 transition-all duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
        
        {/* Brand Logo - Google Stitch Style */}
        <Link to={isAuthenticated ? (role === 'farmer' ? '/farmer/dashboard' : role === 'buyer' ? '/buyer/marketplace' : '/admin/monitor') : '/'} className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-full bg-[#006d36] flex items-center justify-center text-white shadow-md shadow-[#006d36]/20 group-hover:scale-105 transition-transform">
            <Sprout className="w-6 h-6" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-[#006d36] font-display-lg">
            AgriMart
          </span>
        </Link>

        {/* Role-Based Navigation Links (Only visible when authenticated) */}
        {isAuthenticated && (
          <nav className="hidden md:flex items-center gap-6 text-sm">
            {role === 'farmer' && (
              <>
                <Link
                  to="/farmer/dashboard"
                  className={`font-semibold transition-colors ${
                    isActive('/farmer/dashboard')
                      ? 'text-[#006d36] font-bold border-b-2 border-[#006d36] pb-1'
                      : 'text-slate-600 hover:text-[#006d36]'
                  }`}
                >
                  Farmer Hub
                </Link>
                <Link
                  to="/farmer/add-listing"
                  className={`font-semibold flex items-center gap-1 transition-colors ${
                    isActive('/farmer/add-listing')
                      ? 'text-[#006d36] font-bold border-b-2 border-[#006d36] pb-1'
                      : 'text-slate-600 hover:text-[#006d36]'
                  }`}
                >
                  <PlusCircle className="w-4 h-4 text-[#006d36]" />
                  <span>+ Create Listing</span>
                </Link>
              </>
            )}

            {role === 'buyer' && (
              <Link
                to="/buyer/marketplace"
                className={`font-semibold transition-colors ${
                  isActive('/buyer/marketplace')
                    ? 'text-[#006d36] font-bold border-b-2 border-[#006d36] pb-1'
                    : 'text-slate-600 hover:text-[#006d36]'
                }`}
              >
                Marketplace
              </Link>
            )}

            {role === 'admin' && (
              <Link
                to="/admin/monitor"
                className={`font-semibold flex items-center gap-1 transition-colors ${
                  isActive('/admin/monitor')
                    ? 'text-[#006d36] font-bold border-b-2 border-[#006d36] pb-1'
                    : 'text-slate-600 hover:text-[#006d36]'
                }`}
              >
                <Shield className="w-4 h-4 text-[#006d36]" />
                <span>Admin Telemetry</span>
              </Link>
            )}

            <Link
              to="/orders"
              className={`font-semibold transition-colors ${
                isActive('/orders')
                  ? 'text-[#006d36] font-bold border-b-2 border-[#006d36] pb-1'
                  : 'text-slate-600 hover:text-[#006d36]'
              }`}
            >
              Orders & Logistics
            </Link>
          </nav>
        )}

        {/* Right Action Controls */}
        <div className="flex items-center gap-4">
          
          {/* Live Indicator Pill */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#006d36]">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#50c878] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#006d36]"></span>
            </span>
            <span className="uppercase tracking-wider">Live System</span>
          </div>

          {isAuthenticated ? (
            <>
              {/* Cart Drawer Trigger (For Buyers & Farmers) */}
              <button
                onClick={() => setIsCartOpen(true)}
                className="relative p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors"
                title="Open Cart"
              >
                <ShoppingBag className="w-5 h-5 text-slate-700" />
                {totalItemCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#006d36] text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center shadow-xs">
                    {totalItemCount}
                  </span>
                )}
              </button>

              {/* User Profile Dropdown with Logout */}
              <div className="relative">
                <button
                  onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                  className="flex items-center gap-2.5 p-1 pl-2 rounded-full border border-slate-200 hover:border-[#006d36]/30 bg-white/80 transition-all"
                >
                  <div className="text-right hidden sm:block">
                    <p className="text-xs font-bold text-slate-900 leading-tight">{user?.full_name || 'Abhay'}</p>
                    <p className="text-[10px] text-slate-500 capitalize">{role} Mode</p>
                  </div>
                  <div className="w-9 h-9 rounded-full bg-[#006d36] text-white font-bold text-xs flex items-center justify-center shadow-sm">
                    {user?.full_name ? user.full_name[0] : 'A'}
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400 mr-1" />
                </button>

                {/* Glass Dropdown Menu */}
                <AnimatePresence>
                  {profileMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      className="absolute right-0 mt-2 w-56 bg-white/95 backdrop-blur-[30px] rounded-2xl shadow-xl border border-slate-200 p-2 z-50 space-y-1"
                    >
                      <div className="px-3 py-2 border-b border-slate-100 mb-1">
                        <p className="text-xs font-bold text-slate-900">{user?.full_name || 'Abhay'}</p>
                        <p className="text-[11px] text-slate-500 capitalize">{role} Account</p>
                      </div>

                      <Link
                        to="/profile"
                        onClick={() => setProfileMenuOpen(false)}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <User className="w-4 h-4 text-slate-500" />
                        <span>My Account Settings</span>
                      </Link>

                      <button
                        onClick={handleLogout}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
                      >
                        <LogOut className="w-4 h-4 text-red-600" />
                        <span>Sign Out (Logout)</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          ) : (
            <Link
              to="/auth"
              className="bg-[#006d36] hover:bg-[#005025] text-white px-6 py-2.5 rounded-full text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
            >
              <span>Sign In</span>
            </Link>
          )}

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-slate-600 hover:text-slate-900"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

      </div>

      {/* Mobile Drawer Navigation */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="md:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-6 space-y-2 shadow-lg"
          >
            {isAuthenticated ? (
              <>
                {role === 'farmer' && (
                  <>
                    <Link
                      to="/farmer/dashboard"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Farmer Hub
                    </Link>
                    <Link
                      to="/farmer/add-listing"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block px-3 py-2 rounded-xl text-sm font-semibold text-[#006d36] hover:bg-emerald-50"
                    >
                      + Create Listing
                    </Link>
                  </>
                )}

                {role === 'buyer' && (
                  <Link
                    to="/buyer/marketplace"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Buyer Marketplace
                  </Link>
                )}

                {role === 'admin' && (
                  <Link
                    to="/admin/monitor"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Admin Telemetry
                  </Link>
                )}

                <Link
                  to="/orders"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Orders & Logistics
                </Link>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 flex items-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMobileMenuOpen(false)}
                className="block text-center bg-[#006d36] text-white py-3 rounded-full text-sm font-bold"
              >
                Sign In / Select Role
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Navbar;
