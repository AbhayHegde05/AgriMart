import React from 'react';
import { PackageX } from 'lucide-react';
import { motion } from 'framer-motion';

export const EmptyState = ({
  icon: Icon = PackageX,
  title = "No listings available at the moment",
  description = "Check back soon or refine your search filters to discover fresh produce directly from verified farmers.",
  actionButton = null
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-card p-8 md:p-12 text-center max-w-lg mx-auto my-8 border border-dashed border-emerald-900/20"
    >
      <div className="w-16 h-16 bg-emerald-50 text-emerald-700 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-emerald-200/60 shadow-sm">
        <Icon className="w-8 h-8" />
      </div>
      <h3 className="text-xl font-bold text-slate-800 mb-2">{title}</h3>
      <p className="text-slate-600 text-sm mb-6 leading-relaxed">{description}</p>
      {actionButton && <div>{actionButton}</div>}
    </motion.div>
  );
};

export default EmptyState;
