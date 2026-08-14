import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout, Home, ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';

export const NotFound = () => {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="glass-card max-w-md p-8 rounded-3xl border border-slate-200 shadow-2xl space-y-4"
      >
        <div className="w-16 h-16 bg-emerald-50 text-emerald-800 rounded-2xl flex items-center justify-center mx-auto mb-2 border border-emerald-200">
          <Sprout className="w-8 h-8 opacity-40" />
        </div>
        <span className="badge-emerald font-extrabold text-xs">Error 404</span>
        <h1 className="text-3xl font-extrabold text-slate-900">Crop Route Not Found</h1>
        <p className="text-xs text-slate-500 leading-relaxed">
          The agricultural page or produce listing you are searching for does not exist or has been moved.
        </p>

        <div className="pt-4 flex items-center justify-center gap-3">
          <Link
            to="/"
            className="gradient-btn px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Return to Home</span>
          </Link>
        </div>
      </motion.div>
    </div>
  );
};

export default NotFound;
