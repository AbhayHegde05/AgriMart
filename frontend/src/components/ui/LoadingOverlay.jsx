import React from 'react';
import { Sprout } from 'lucide-react';
import { motion } from 'framer-motion';

export const LoadingOverlay = ({ message = "Processing..." }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex flex-col items-center justify-center p-4">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="glass-card p-6 rounded-2xl flex flex-col items-center text-center shadow-2xl max-w-xs w-full bg-white/90 border border-emerald-500/20"
      >
        <div className="relative mb-4">
          <div className="w-16 h-16 rounded-full border-4 border-emerald-100 border-t-emerald-600 animate-spin"></div>
          <div className="absolute inset-0 flex items-center justify-center text-emerald-700">
            <Sprout className="w-6 h-6 animate-bounce" />
          </div>
        </div>
        <h4 className="font-bold text-slate-800 text-base">{message}</h4>
        <p className="text-xs text-slate-500 mt-1">AgriMart AI & Escrow Engine</p>
      </motion.div>
    </div>
  );
};

export default LoadingOverlay;
