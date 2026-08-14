import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  Building,
  MapPin,
  CreditCard,
  CheckCircle2,
  Lock,
  ArrowRight,
  ShoppingBag
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { mockApi } from '../services/mockApi';

export const Checkout = () => {
  const { cartItems, totalAmount, clearCart } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState('address'); // 'address', 'payment', 'confirm'

  const [addressData, setAddressData] = useState({
    full_name: user.full_name || 'Abhay',
    biz_name: user.biz_name || 'Apex Organics Pvt Ltd',
    gstin: user.gstin || '29ABCDE1234F1ZH',
    delivery_address: user.address || 'APMC Trade Complex, Gate 4, Bengaluru, KA',
    phone: user.phone || '+91 98765 43210'
  });

  const [paymentMethod, setPaymentMethod] = useState('escrow_razorpay');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleCreateEscrowOrder = (e) => {
    e.preventDefault();
    setIsProcessing(true);

    setTimeout(() => {
      // Create order records for all cart items
      cartItems.forEach((item) => {
        mockApi.createOrder({
          buyer_name: addressData.full_name
            ? `${addressData.full_name} (${addressData.biz_name})`
            : 'Abhay (Apex Organics)',
          buyer_type: 'Wholesaler',
          listing_id: item.listing_id || item.id,
          crop_type: item.crop_type,
          farmer_name: item.farmer_name,
          quantity: item.quantity,
          unit: item.unit,
          total_cost: item.price * item.quantity
        });
      });

      clearCart();
      setIsProcessing(false);
      navigate('/orders');
    }, 2000);
  };

  if (cartItems.length === 0 && step !== 'confirm') {
    return (
      <div className="max-w-md mx-auto my-16 p-8 glass-card text-center space-y-4">
        <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
        <h3 className="text-xl font-bold text-slate-800">Your Escrow Cart is empty</h3>
        <p className="text-xs text-slate-500">
          Add produce listings from the marketplace before checking out.
        </p>
        <button
          onClick={() => navigate('/buyer/marketplace')}
          className="gradient-btn px-5 py-2.5 rounded-xl text-xs font-bold"
        >
          Return to Marketplace
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Title */}
      <div className="text-center max-w-xl mx-auto space-y-2">
        <span className="badge-emerald uppercase font-extrabold text-[11px]">
          256-Bit SSL Secured
        </span>
        <h1 className="text-3xl font-extrabold text-slate-900">Escrow Checkout Wizard</h1>
        <p className="text-xs text-slate-500">
          Funds are locked safely in Escrow until you confirm produce receipt.
        </p>
      </div>

      {/* Progress Stepper */}
      <div className="flex items-center justify-center gap-4 text-xs font-bold max-w-sm mx-auto">
        <div className={`flex items-center gap-1.5 ${step === 'address' ? 'text-emerald-800' : 'text-slate-400'}`}>
          <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center text-xs">1</span>
          <span>Delivery Info</span>
        </div>
        <span className="text-slate-300">—</span>
        <div className={`flex items-center gap-1.5 ${step === 'payment' ? 'text-emerald-800' : 'text-slate-400'}`}>
          <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center text-xs">2</span>
          <span>Escrow Vault</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Form Steps (7 Cols) */}
        <div className="lg:col-span-7">
          <div className="glass-card p-6 rounded-3xl border border-slate-200/80 shadow-xl space-y-6">
            
            {step === 'address' ? (
              <form onSubmit={() => setStep('payment')} className="space-y-4">
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>Delivery Address & Business GSTIN</span>
                </h3>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Full Contact Name</label>
                    <input
                      type="text"
                      value={addressData.full_name}
                      onChange={(e) => setAddressData({ ...addressData, full_name: e.target.value })}
                      className="w-full glass-input px-3.5 py-2.5 font-semibold text-slate-800"
                      required
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Business Name (B2B Wholesaler)</label>
                    <input
                      type="text"
                      value={addressData.biz_name}
                      onChange={(e) => setAddressData({ ...addressData, biz_name: e.target.value })}
                      className="w-full glass-input px-3.5 py-2.5 font-semibold text-slate-800"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">GSTIN Number</label>
                      <input
                        type="text"
                        value={addressData.gstin}
                        onChange={(e) => setAddressData({ ...addressData, gstin: e.target.value })}
                        className="w-full glass-input px-3.5 py-2.5 font-semibold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Phone Number</label>
                      <input
                        type="text"
                        value={addressData.phone}
                        onChange={(e) => setAddressData({ ...addressData, phone: e.target.value })}
                        className="w-full glass-input px-3.5 py-2.5 font-semibold text-slate-800"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Full Delivery Address / APMC Warehouse</label>
                    <textarea
                      rows={3}
                      value={addressData.delivery_address}
                      onChange={(e) => setAddressData({ ...addressData, delivery_address: e.target.value })}
                      className="w-full glass-input px-3.5 py-2.5 text-slate-800"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full gradient-btn py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md mt-4"
                >
                  <span>Proceed to Escrow Payment Selection</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreateEscrowOrder} className="space-y-6">
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-600" />
                  <span>Escrow Payment Lock Gateway</span>
                </h3>

                <div className="space-y-3">
                  <div
                    onClick={() => setPaymentMethod('escrow_razorpay')}
                    className={`p-4 rounded-2xl border cursor-pointer flex items-center justify-between transition-all ${
                      paymentMethod === 'escrow_razorpay'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <CreditCard className="w-5 h-5 text-emerald-700" />
                      <div>
                        <h4 className="font-bold text-slate-800 text-sm">Razorpay Escrow Lock</h4>
                        <p className="text-xs text-slate-500">UPI, NetBanking, Corporate Cards</p>
                      </div>
                    </div>
                    {paymentMethod === 'escrow_razorpay' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                  </div>

                  <div
                    onClick={() => setPaymentMethod('escrow_stripe')}
                    className={`p-4 rounded-2xl border cursor-pointer flex items-center justify-between transition-all ${
                      paymentMethod === 'escrow_stripe'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="w-5 h-5 text-teal-700" />
                      <div>
                        <h4 className="font-bold text-slate-800 text-sm">Stripe Institutional Escrow</h4>
                        <p className="text-xs text-slate-500">B2B Wire Transfers & Letters of Credit</p>
                      </div>
                    </div>
                    {paymentMethod === 'escrow_stripe' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                  </div>
                </div>

                <div className="bg-emerald-900/5 p-4 rounded-2xl border border-emerald-900/10 text-xs text-emerald-950 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>Escrow Guarantee Protocol</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Funds will be locked in the AgriMart Vault. The farmer will be notified to dispatch the produce. Payout is released automatically upon receipt acceptance.
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep('address')}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                  >
                    ← Edit Address
                  </button>

                  <button
                    type="submit"
                    disabled={isProcessing}
                    className="flex-1 gradient-btn py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md"
                  >
                    {isProcessing ? (
                      <span>Locking Funds in Escrow...</span>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Lock ₹{totalAmount.toLocaleString()} in Escrow</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>

        {/* Right Column: Order Summary (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-card p-6 rounded-3xl border border-slate-200/80 space-y-4">
            <h3 className="font-bold text-slate-800 text-base">Escrow Order Summary</h3>

            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {cartItems.map((item) => (
                <div key={item.id} className="flex justify-between items-center text-xs pb-2 border-b border-slate-100">
                  <div>
                    <h4 className="font-bold text-slate-800">{item.crop_type}</h4>
                    <p className="text-[11px] text-slate-500">
                      {item.quantity} {item.unit} x ₹{item.price}
                    </p>
                  </div>
                  <span className="font-bold text-emerald-900">
                    ₹{(item.price * item.quantity).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs text-slate-600 pt-2 border-t border-slate-200">
              <div className="flex justify-between">
                <span>Items Total</span>
                <span className="font-semibold text-slate-800">₹{totalAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Escrow Processing Fee</span>
                <span className="font-bold text-emerald-700">FREE</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Amount Locked</span>
                <span className="text-emerald-800 text-lg">₹{totalAmount.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};

export default Checkout;
