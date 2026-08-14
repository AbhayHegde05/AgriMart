import React from 'react';
import { motion } from 'framer-motion';
import {
  User,
  ShieldCheck,
  MapPin,
  Phone,
  Building,
  Sprout,
  CheckCircle2,
  Lock,
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

export const Profile = () => {
  const { user, role, switchRole } = useAuth();
  const navigate = useNavigate();

  const handleSwitch = (newRole) => {
    switchRole(newRole);
    if (newRole === 'farmer') navigate('/farmer/dashboard');
    else if (newRole === 'buyer') navigate('/buyer/marketplace');
    else navigate('/admin/monitor');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Profile Header */}
      <div className="glass-card p-6 md:p-8 rounded-3xl border border-slate-200/80 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#0F5132] to-emerald-600 text-white font-extrabold text-2xl flex items-center justify-center shadow-md">
            {user.full_name ? user.full_name[0] : 'A'}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-slate-900">{user.full_name}</h1>
              <span className="badge-emerald font-bold">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Verified {role.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Phone: <strong className="text-slate-700">{user.phone}</strong> • Member since 2026
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-emerald-50 p-3 rounded-2xl border border-emerald-200 text-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <span className="font-bold text-emerald-900 block">Supabase Identity Synchronized</span>
            <span className="text-emerald-700">Role level: {role}</span>
          </div>
        </div>
      </div>

      {/* Role Specific Details Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Account Metadata */}
        <div className="glass-card p-6 rounded-3xl border border-slate-200/80 space-y-4">
          <h3 className="font-bold text-slate-800 text-base">Profile Specifications</h3>

          <div className="space-y-3 text-xs">
            {role === 'farmer' && (
              <>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">District Location</span>
                  <strong className="text-slate-800">{user.district}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Total Farm Capacity</span>
                  <strong className="text-slate-800">{user.land_size}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Producer Rating</span>
                  <strong className="text-emerald-700 font-bold">{user.rating} ★</strong>
                </div>
              </>
            )}

            {role === 'buyer' && (
              <>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Buyer Type</span>
                  <strong className="text-slate-800">{user.buyer_type}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Business Name</span>
                  <strong className="text-slate-800">{user.biz_name}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">GSTIN Verification</span>
                  <strong className="text-emerald-700 font-mono font-bold">{user.gstin}</strong>
                </div>
              </>
            )}

            {role === 'admin' && (
              <>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Admin Department</span>
                  <strong className="text-slate-800">{user.department}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Access Scope</span>
                  <strong className="text-purple-700 font-bold">{user.permissions}</strong>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Quick Role Switcher Panel */}
        <div className="glass-card p-6 rounded-3xl border border-slate-200/80 space-y-4">
          <h3 className="font-bold text-slate-800 text-base">Test Role Switcher</h3>
          <p className="text-xs text-slate-500">
            Switch your active session role instantly for UI demonstration:
          </p>

          <div className="space-y-2">
            <button
              onClick={() => handleSwitch('farmer')}
              className={`w-full p-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all ${
                role === 'farmer'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>Farmer Hub</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => handleSwitch('buyer')}
              className={`w-full p-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all ${
                role === 'buyer'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>Buyer Marketplace</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => handleSwitch('admin')}
              className={`w-full p-3 rounded-xl text-xs font-bold flex items-center justify-between transition-all ${
                role === 'admin'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>Admin Telemetry</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>

    </div>
  );
};

export default Profile;
