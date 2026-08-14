import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sprout, ShoppingBag, Shield, CheckCircle2, ChevronRight, Phone, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Auth = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState('farmer');
  const [phone, setPhone] = useState('9876543210');
  const [countryCode, setCountryCode] = useState('+91');
  const [otpSent, setOtpSent] = useState(false);
  const [otpValues, setOtpValues] = useState(['4', '3', '2', '1', '0', '0']);

  const handleSelectWorkspace = (role) => {
    setSelectedRole(role);
  };

  const handleSendOtp = (e) => {
    e.preventDefault();
    if (phone.length >= 10) {
      setOtpSent(true);
    }
  };

  const handleOtpChange = (index, value) => {
    if (value.length > 1) value = value[0];
    const newOtp = [...otpValues];
    newOtp[index] = value;
    setOtpValues(newOtp);

    // Auto focus next input
    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-input-${index + 1}`);
      if (nextInput) nextInput.focus();
    }
  };

  const handleCompleteSignIn = (e) => {
    e.preventDefault();
    const fullPhone = `${countryCode} ${phone}`;
    
    // Login in context and redirect based on selected role
    login({ role: selectedRole, phone: fullPhone, name: 'Abhay' });

    if (selectedRole === 'farmer') {
      navigate('/farmer/dashboard');
    } else if (selectedRole === 'buyer') {
      navigate('/buyer/marketplace');
    } else {
      navigate('/admin/monitor');
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12 bg-[#f9f9f9]">
      <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        
        {/* LEFT COLUMN: Workspace Selection (Stitch Wireframe Layout) */}
        <div className="flex flex-col gap-6">
          <div>
            <h1 className="text-3xl font-extrabold text-[#1a1c1c] tracking-tight font-display-lg">
              Select Your Workspace
            </h1>
            <p className="text-sm text-[#3e4a3f] mt-2 leading-relaxed">
              Choose your role to access customized features and tools for your agricultural needs.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            {/* Farmer Card */}
            <button
              type="button"
              onClick={() => handleSelectWorkspace('farmer')}
              className={`p-6 rounded-2xl flex items-center gap-5 text-left transition-all duration-300 relative overflow-hidden glass-card ${
                selectedRole === 'farmer'
                  ? 'border-2 border-[#006d36] bg-[#006d36]/5 shadow-md'
                  : 'border border-slate-200 hover:border-slate-300 bg-white/70'
              }`}
            >
              <div className="w-14 h-14 rounded-full bg-[#50c878]/20 text-[#006d36] flex items-center justify-center shrink-0">
                <Sprout className="w-7 h-7" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-[#1a1c1c] font-title-md">Farmer</h3>
                <p className="text-xs text-[#3e4a3f] mt-1">
                  Manage crops, yields, and sell directly to buyers via KisanVani voice.
                </p>
              </div>
              {selectedRole === 'farmer' ? (
                <CheckCircle2 className="w-6 h-6 text-[#006d36] shrink-0" />
              ) : (
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              )}
            </button>

            {/* Buyer Card */}
            <button
              type="button"
              onClick={() => handleSelectWorkspace('buyer')}
              className={`p-6 rounded-2xl flex items-center gap-5 text-left transition-all duration-300 relative overflow-hidden glass-card ${
                selectedRole === 'buyer'
                  ? 'border-2 border-[#006d36] bg-[#006d36]/5 shadow-md'
                  : 'border border-slate-200 hover:border-slate-300 bg-white/70'
              }`}
            >
              <div className="w-14 h-14 rounded-full bg-[#50c878]/20 text-[#006d36] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-[#1a1c1c] font-title-md">Buyer</h3>
                <p className="text-xs text-[#3e4a3f] mt-1">
                  Source organic produce and manage institutional orders via Escrow.
                </p>
              </div>
              {selectedRole === 'buyer' ? (
                <CheckCircle2 className="w-6 h-6 text-[#006d36] shrink-0" />
              ) : (
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              )}
            </button>

            {/* Admin Card */}
            <button
              type="button"
              onClick={() => handleSelectWorkspace('admin')}
              className={`p-6 rounded-2xl flex items-center gap-5 text-left transition-all duration-300 relative overflow-hidden glass-card ${
                selectedRole === 'admin'
                  ? 'border-2 border-[#006d36] bg-[#006d36]/5 shadow-md'
                  : 'border border-slate-200 hover:border-slate-300 bg-white/70'
              }`}
            >
              <div className="w-14 h-14 rounded-full bg-[#50c878]/20 text-[#006d36] flex items-center justify-center shrink-0">
                <Shield className="w-7 h-7" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-[#1a1c1c] font-title-md">Admin</h3>
                <p className="text-xs text-[#3e4a3f] mt-1">
                  Platform telemetry, dispute resolution, and escrow audit oversight.
                </p>
              </div>
              {selectedRole === 'admin' ? (
                <CheckCircle2 className="w-6 h-6 text-[#006d36] shrink-0" />
              ) : (
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Sign-in Form (Stitch Wireframe Layout) */}
        <div className="flex justify-center">
          <div className="glass-card rounded-3xl p-8 sm:p-10 w-full max-w-md bg-white/80 backdrop-blur-[30px] border border-[#006d36]/10 shadow-2xl relative">
            
            <div className="text-center mb-8">
              <span className="bg-[#006d36]/10 text-[#006d36] text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                {selectedRole} Account Access
              </span>
              <h2 className="text-2xl font-extrabold text-[#1a1c1c] mt-3 font-display-lg">
                Sign In to AgriMart
              </h2>
              <p className="text-xs text-[#3e4a3f] mt-1">
                Enter your mobile phone number to receive a secure OTP code.
              </p>
            </div>

            <form onSubmit={handleCompleteSignIn} className="space-y-6">
              
              {/* Phone Input */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#3e4a3f] block">
                  Mobile Phone Number
                </label>
                <div className="flex gap-2">
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="bg-white border border-slate-300 rounded-full px-3 py-3 text-xs font-bold text-[#1a1c1c] focus:border-[#006d36] outline-none"
                  >
                    <option value="+91">🇮🇳 +91</option>
                    <option value="+1">🇺🇸 +1</option>
                  </select>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Enter mobile number"
                    className="flex-1 bg-white border border-slate-300 rounded-full px-5 py-3 text-sm font-semibold text-[#1a1c1c] focus:border-[#006d36] focus:ring-1 focus:ring-[#006d36] outline-none transition-colors"
                    required
                  />
                </div>
              </div>

              {/* OTP Trigger Button */}
              {!otpSent ? (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="w-full bg-[#006d36] hover:bg-[#005025] text-white rounded-full py-3.5 text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2"
                >
                  <span>Send SMS OTP</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <div className="space-y-4 pt-2">
                  <div className="flex justify-between items-center text-xs">
                    <label className="font-bold text-[#3e4a3f] uppercase text-[11px]">Enter 6-Digit OTP</label>
                    <span className="text-[#006d36] font-bold cursor-pointer hover:underline text-[11px]">
                      Resend Code
                    </span>
                  </div>

                  {/* 6-Digit OTP Input Grid */}
                  <div className="grid grid-cols-6 gap-2">
                    {otpValues.map((val, idx) => (
                      <input
                        key={idx}
                        id={`otp-input-${idx}`}
                        type="text"
                        maxLength={1}
                        value={val}
                        onChange={(e) => handleOtpChange(idx, e.target.value)}
                        className="w-full text-center bg-white border border-slate-300 rounded-xl aspect-square font-bold text-lg text-[#1a1c1c] focus:border-[#006d36] focus:ring-1 focus:ring-[#006d36] outline-none"
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-[#006d36] hover:bg-[#005025] text-white rounded-full py-4 text-xs font-extrabold uppercase tracking-wider transition-all shadow-lg shadow-[#006d36]/20 mt-4"
                  >
                    Authenticate & Enter {selectedRole.toUpperCase()} Workspace
                  </button>
                </div>
              )}

              {/* Divider */}
              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-slate-200"></div>
                <span className="flex-shrink-0 mx-3 text-[10px] uppercase font-bold text-slate-400">
                  Or Sign in With
                </span>
                <div className="flex-grow border-t border-slate-200"></div>
              </div>

              {/* Google Button */}
              <button
                type="button"
                onClick={() => {
                  login({ role: selectedRole, phone: '+91 98765 43210', name: 'Abhay' });
                  if (selectedRole === 'farmer') navigate('/farmer/dashboard');
                  else if (selectedRole === 'buyer') navigate('/buyer/marketplace');
                  else navigate('/admin/monitor');
                }}
                className="w-full bg-white border border-slate-200 text-[#1a1c1c] rounded-full py-3 px-6 flex items-center justify-center gap-3 text-xs font-bold hover:bg-slate-50 transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"></path>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"></path>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"></path>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"></path>
                </svg>
                <span>Continue with Google OAuth</span>
              </button>

            </form>

          </div>
        </div>

      </div>
    </div>
  );
};

export default Auth;
