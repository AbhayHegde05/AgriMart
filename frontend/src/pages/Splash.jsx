import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sprout,
  Mic,
  Camera,
  Shield,
  ArrowRight,
  Store,
  CheckCircle2,
  Globe,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Splash = () => {
  const { isAuthenticated, role } = useAuth();
  const navigate = useNavigate();

  const handleGetStarted = () => {
    if (isAuthenticated) {
      if (role === 'farmer') navigate('/farmer/dashboard');
      else if (role === 'buyer') navigate('/buyer/marketplace');
      else if (role === 'admin') navigate('/admin/monitor');
      else navigate('/auth');
    } else {
      navigate('/auth');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f9f9f9] text-[#1a1c1c] font-sans antialiased relative selection:bg-[#006d36] selection:text-white">
      
      {/* Topographic Background Overlay Effect */}
      <div className="fixed inset-0 z-[-1] bg-[#f9f9f9] pointer-events-none opacity-90">
        <div className="absolute inset-0 bg-gradient-to-br from-[#f9f9f9] via-white to-emerald-50/40" />
      </div>

      {/* Main Content Area */}
      <div className="flex-grow pt-28 pb-20 px-4 sm:px-6 lg:px-16 max-w-7xl mx-auto w-full flex flex-col gap-24">
        
        {/* HERO SECTION - Strict 50/50 Grid Layout */}
        <section className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
          
          {/* LEFT 6 COLS: Text Content */}
          <div className="md:col-span-6 flex flex-col gap-6 relative z-10 text-left">
            
            {/* Headline with Underline Accent */}
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-[#1a1c1c] leading-tight font-display-lg">
              Direct Farm-to-Business Trading, <br />
              <span className="text-[#006d36] relative inline-block">
                Powered by AI.
                <svg
                  className="absolute -bottom-2 left-0 w-full h-3 text-[#50c878] opacity-60"
                  preserveAspectRatio="none"
                  viewBox="0 0 100 10"
                >
                  <path d="M0,5 Q50,10 100,5" fill="none" stroke="currentColor" strokeWidth="3" />
                </svg>
              </span>
            </h1>

            <p className="text-[#3e4a3f] text-base sm:text-lg leading-relaxed max-w-xl">
              Skip the middlemen. List produce using KisanVani voice. Procure with AI-verified quality and secure escrow.
            </p>

            {/* Pill Hero Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-4 mt-2">
              <button
                onClick={handleGetStarted}
                className="bg-[#006d36] hover:bg-[#005025] text-white font-bold text-sm px-8 py-4 rounded-full shadow-lg shadow-[#006d36]/20 transition-all flex items-center justify-center gap-2 hover:scale-[1.02]"
              >
                <span>Join the Marketplace</span>
                <ArrowRight className="w-5 h-5" />
              </button>

              <Link
                to={isAuthenticated ? '/buyer/marketplace' : '/auth'}
                className="bg-white hover:bg-slate-50 text-[#006d36] font-bold text-sm px-8 py-4 rounded-full border border-slate-300 transition-all flex items-center justify-center gap-2 shadow-xs"
              >
                <Store className="w-5 h-5" />
                <span>Explore Live Listings</span>
              </Link>
            </div>

            {/* Quick Stats Divider */}
            <div className="grid grid-cols-3 gap-4 mt-6 pt-6 border-t border-slate-200">
              <div>
                <p className="text-3xl font-extrabold text-[#006d36] font-display-lg">50k+</p>
                <p className="text-[11px] font-bold text-[#3e4a3f] uppercase tracking-wider mt-0.5">Verified Farmers</p>
              </div>
              <div>
                <p className="text-3xl font-extrabold text-[#006d36] font-display-lg">100k</p>
                <p className="text-[11px] font-bold text-[#3e4a3f] uppercase tracking-wider mt-0.5">Tons Traded</p>
              </div>
              <div>
                <p className="text-3xl font-extrabold text-[#006d36] font-display-lg">100%</p>
                <p className="text-[11px] font-bold text-[#3e4a3f] uppercase tracking-wider mt-0.5">Secure Escrow</p>
              </div>
            </div>

          </div>

          {/* RIGHT 6 COLS: Image Content Mockup & Floating Widget */}
          <div className="md:col-span-6 relative z-10 mt-8 md:mt-0">
            <div className="glass-panel rounded-[3rem] p-4 md:p-8 transform md:rotate-2 hover:rotate-0 transition-all duration-500 relative bg-white/70 backdrop-blur-[30px] border border-slate-200 shadow-xl">
              
              {/* Decorative Glow Elements */}
              <div className="absolute -top-6 -right-6 w-24 h-24 bg-[#90f691] rounded-full blur-2xl opacity-60 z-0" />
              <div className="absolute -bottom-8 -left-8 w-32 h-32 bg-[#50c878] rounded-full blur-3xl opacity-40 z-0" />

              {/* Designated Image Container Placeholder */}
              <div className="w-full h-[380px] sm:h-[420px] rounded-[2.5rem] bg-slate-100 border border-slate-200 flex flex-col items-center justify-center relative overflow-hidden z-10 shadow-inner">
                <div className="flex flex-col items-center justify-center text-slate-400 p-6 text-center">
                  <Sprout className="w-16 h-16 stroke-[1.5] text-[#006d36] mb-3 animate-pulse" />
                  <span className="text-sm font-bold text-slate-700 uppercase tracking-wider font-display-lg">
                    Agricultural Tech Platform Mockup
                  </span>
                  <span className="text-xs text-slate-500 mt-1 max-w-xs">
                    AI-Verified Crop Grading Dashboard & KisanVani Audio Interface
                  </span>
                </div>
              </div>

              {/* Floating Quality Assured Widget */}
              <div className="absolute top-12 -left-6 glass-panel rounded-2xl p-4 flex items-center gap-3.5 z-20 shadow-lg bg-white/90 backdrop-blur-md border border-slate-200 animate-pulse">
                <div className="w-10 h-10 rounded-full bg-[#50c878] flex items-center justify-center text-[#005025] shadow-xs">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-[#3e4a3f] uppercase tracking-wider">Quality Assured</p>
                  <p className="text-sm font-extrabold text-[#1a1c1c]">Grade A Wheat (98.4%)</p>
                </div>
              </div>

            </div>
          </div>

        </section>

        {/* FEATURES GRID SECTION */}
        <section className="mt-8">
          <div className="text-center mb-12 space-y-3">
            <h2 className="text-3xl font-extrabold text-[#1a1c1c] font-display-lg">
              Empowering the Agricultural Supply Chain
            </h2>
            <p className="text-[#3e4a3f] text-sm max-w-2xl mx-auto">
              Innovative tools designed to bring transparency, efficiency, and trust to every transaction.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            
            {/* Feature 1 */}
            <div className="md:col-span-4 glass-panel rounded-2xl p-8 flex flex-col gap-4 bg-white/70 backdrop-blur-[30px] border border-slate-200 hover:-translate-y-2 transition-all duration-300 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-[#006d36] flex items-center justify-center mb-2">
                <Mic className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-[#1a1c1c] font-title-md">KisanVani Voice Input</h3>
              <p className="text-xs text-[#3e4a3f] leading-relaxed">
                Speak in local languages to create instant inventory. Our AI transcribes and categorizes your produce, making listing effortless for farmers everywhere.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="md:col-span-4 glass-panel rounded-2xl p-8 flex flex-col gap-4 bg-white/70 backdrop-blur-[30px] border border-slate-200 hover:-translate-y-2 transition-all duration-300 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-[#006d36] flex items-center justify-center mb-2">
                <Camera className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-[#1a1c1c] font-title-md">AI Vision Grading</h3>
              <p className="text-xs text-[#3e4a3f] leading-relaxed">
                Upload photos for instant Grade A/B/C quality certification. Machine learning analyzes visual cues to guarantee product standards before purchase.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="md:col-span-4 glass-panel rounded-2xl p-8 flex flex-col gap-4 bg-white/70 backdrop-blur-[30px] border border-slate-200 hover:-translate-y-2 transition-all duration-300 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-[#006d36] flex items-center justify-center mb-2">
                <Shield className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-[#1a1c1c] font-title-md">Smart Escrow Payments</h3>
              <p className="text-xs text-[#3e4a3f] leading-relaxed">
                Funds are locked securely in escrow and only released upon successful delivery and buyer confirmation, ensuring zero-risk transactions.
              </p>
            </div>

          </div>
        </section>

      </div>

    </div>
  );
};

export default Splash;
