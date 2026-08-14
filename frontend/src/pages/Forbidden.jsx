import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowRight, RefreshCw } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';

export const Forbidden = () => {
  const { role, switchRole } = useAuth();
  const navigate = useNavigate();

  const handleRoleSwitch = (newRole) => {
    switchRole(newRole);
    if (newRole === 'farmer') navigate('/farmer/dashboard');
    else if (newRole === 'buyer') navigate('/buyer/marketplace');
    else navigate('/admin/monitor');
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="glass-card max-w-md p-8 rounded-3xl border border-red-200 shadow-2xl space-y-4"
      >
        <div className="w-16 h-16 bg-red-50 text-red-700 rounded-2xl flex items-center justify-center mx-auto mb-2 border border-red-200">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <span className="bg-red-100 text-red-800 text-xs font-extrabold px-2.5 py-1 rounded-full border border-red-200">
          Access Denied (403)
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900">Role Authorization Required</h1>
        <p className="text-xs text-slate-500 leading-relaxed">
          Your current session role (<strong>{role}</strong>) does not have permission to view this section.
        </p>

        <div className="pt-2 space-y-2">
          <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
            Quick Switch Active Test Role:
          </p>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => handleRoleSwitch('farmer')}
              className="py-2 px-3 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 rounded-xl text-xs font-bold border border-emerald-200"
            >
              Switch to Farmer Role
            </button>
            <button
              onClick={() => handleRoleSwitch('buyer')}
              className="py-2 px-3 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-xl text-xs font-bold border border-blue-200"
            >
              Switch to Buyer Role
            </button>
            <button
              onClick={() => handleRoleSwitch('admin')}
              className="py-2 px-3 bg-purple-50 text-purple-800 hover:bg-purple-100 rounded-xl text-xs font-bold border border-purple-200"
            >
              Switch to Admin Role
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default Forbidden;
