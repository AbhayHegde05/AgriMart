import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout, ShieldCheck, Cpu, Mic, Activity, CheckCircle2 } from 'lucide-react';

export const Footer = () => {
  return (
    <footer className="bg-slate-900 text-slate-300 mt-auto border-t border-slate-800">
      
      {/* Live Tech Metrics Ticker Bar */}
      <div className="bg-emerald-950/80 border-b border-emerald-900/40 py-2.5 px-4 text-xs font-medium overflow-x-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-between min-w-[650px] text-emerald-200">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span className="font-semibold text-white">Platform Telemetry (Live 2026):</span>
          </div>
          <div className="flex items-center gap-6">
            <span>Escrow Vault Volume: <strong className="text-white">₹42,85,000</strong></span>
            <span className="text-emerald-500">•</span>
            <span>AI Quality Scan Accuracy: <strong className="text-white">98.4%</strong></span>
            <span className="text-emerald-500">•</span>
            <span>KisanVani Audio Processed: <strong className="text-white">12,400+ min</strong></span>
          </div>
          <div className="flex items-center gap-1.5 bg-emerald-900/60 px-2.5 py-0.5 rounded-full text-[11px] text-emerald-300 border border-emerald-700/50">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Supabase Sync Active</span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          
          {/* Col 1: Brand & Tagline */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md">
                <Sprout className="w-5 h-5" />
              </div>
              <span className="text-xl font-extrabold text-white tracking-tight">
                Agri<span className="text-emerald-400">Mart</span>
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Empowering Indian agriculture with AI crop grading, KisanVani speech recognition, and secure Escrow payment settlements.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-400 pt-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Escrow Protection Guarantee</span>
            </div>
          </div>

          {/* Col 2: Platform Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Platform Modules
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <Link to="/farmer/dashboard" className="hover:text-emerald-400 transition-colors">
                  Farmer Supply Hub
                </Link>
              </li>
              <li>
                <Link to="/farmer/add-listing" className="hover:text-emerald-400 transition-colors">
                  Multi-modal Listing Tool
                </Link>
              </li>
              <li>
                <Link to="/buyer/marketplace" className="hover:text-emerald-400 transition-colors">
                  B2B & B2C Marketplace
                </Link>
              </li>
              <li>
                <Link to="/admin/monitor" className="hover:text-emerald-400 transition-colors">
                  Admin Escrow Telemetry
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: AI & Innovation */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              AI Microservices
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li className="flex items-center gap-2">
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                <span>KisanVani Speech-to-Listing</span>
              </li>
              <li className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                <span>Vision Computer Grading (A+)</span>
              </li>
              <li className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <span>PostgreSQL WAL Real-time Observer</span>
              </li>
            </ul>
          </div>

          {/* Col 4: Operational Status */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              System Health
            </h4>
            <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Database (Supabase)</span>
                <span className="text-emerald-400 font-semibold">99.99%</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">FastAPI AI Engine</span>
                <span className="text-emerald-400 font-semibold">Operational</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Escrow Payment Gateway</span>
                <span className="text-emerald-400 font-semibold">Active</span>
              </div>
            </div>
          </div>

        </div>

        <div className="border-t border-slate-800 mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-4">
          <p>© 2026 AgriMart Platform Inc. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <span className="hover:text-slate-300 cursor-pointer">Privacy Policy</span>
            <span>•</span>
            <span className="hover:text-slate-300 cursor-pointer">Escrow Terms</span>
            <span>•</span>
            <span className="hover:text-slate-300 cursor-pointer">API Schema</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
