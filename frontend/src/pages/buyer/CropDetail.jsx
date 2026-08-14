import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sprout,
  ShieldCheck,
  MapPin,
  Sparkles,
  CheckCircle2,
  ArrowLeft,
  ShoppingBag,
  Cpu,
  User,
  Truck,
  Plus,
  Minus
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { useCart } from '../../context/CartContext';

export const CropDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [crop, setCrop] = useState(null);
  const [quantity, setQuantity] = useState(100);
  const { addToCart, setIsCartOpen } = useCart();

  useEffect(() => {
    const found = mockApi.getListingById(id);
    if (found) {
      setCrop(found);
    } else {
      // Fallback first item
      const listings = mockApi.getListings();
      setCrop(listings[0] || null);
    }
  }, [id]);

  if (!crop) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <Sprout className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-slate-800">Crop Listing Not Found</h2>
        <Link to="/buyer/marketplace" className="gradient-btn px-4 py-2 rounded-xl text-xs font-bold mt-4 inline-block">
          Return to Marketplace
        </Link>
      </div>
    );
  }

  const handleAddToCart = () => {
    addToCart(crop, quantity);
  };

  const handleDirectBuy = () => {
    addToCart(crop, quantity);
    setIsCartOpen(false);
    navigate('/checkout');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Back Button */}
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Crop Listings</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Image Placeholder & AI Metrics (6 Cols) */}
        <div className="lg:col-span-6 space-y-6">
          
          {/* Clean Gray Placeholder Div with Centered Icon */}
          <div className="h-80 bg-slate-100 rounded-3xl border border-slate-200/80 relative flex items-center justify-center overflow-hidden">
            <div className="flex flex-col items-center justify-center text-slate-400">
              <Sprout className="w-20 h-20 stroke-[1.5] text-slate-400 mb-2 animate-pulse" />
              <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                {crop.crop_type} High-Res Sample
              </span>
            </div>

            <span className="absolute top-4 left-4 badge-emerald font-extrabold text-sm shadow-md">
              Grade {crop.ai_grade} ({crop.ai_confidence}% Match)
            </span>

            {crop.organic && (
              <span className="absolute top-4 right-4 badge-mint font-bold text-sm shadow-md">
                Certified Organic
              </span>
            )}
          </div>

          {/* AI Quality Breakdown Specs Box */}
          <div className="glass-card p-6 border border-emerald-500/20 space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-base">
                Computer Vision Quality Metrics
              </h3>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <span className="text-slate-400 text-[10px] block uppercase font-bold">Moisture</span>
                <strong className="text-slate-800 text-sm font-bold">11.2%</strong>
              </div>
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <span className="text-slate-400 text-[10px] block uppercase font-bold">Uniformity</span>
                <strong className="text-slate-800 text-sm font-bold">98.4%</strong>
              </div>
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <span className="text-slate-400 text-[10px] block uppercase font-bold">Blemish Free</span>
                <strong className="text-slate-800 text-sm font-bold">99.0%</strong>
              </div>
            </div>

            <p className="text-xs text-slate-500 italic">
              Verified by AgriMart AI Grading Microservice • Refreshed 2 hours ago.
            </p>
          </div>

        </div>

        {/* Right Column: Crop Info, Quantity Calculator, Escrow Terms (6 Cols) */}
        <div className="lg:col-span-6 space-y-6">
          
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="badge-emerald text-xs font-bold">{crop.category}</span>
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                {crop.district}
              </span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900">{crop.crop_type}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{crop.description}</p>
          </div>

          {/* Farmer Card */}
          <div className="glass-card p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-800 text-sm">{crop.farmer_name}</h4>
                <p className="text-xs text-slate-500">Verified Producer • Mysuru District</p>
              </div>
            </div>
            <span className="badge-mint font-bold text-xs">4.9 ★ Rating</span>
          </div>

          {/* Pricing & Quantity Selector */}
          <div className="glass-card p-6 rounded-3xl border border-slate-200 space-y-6">
            <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-xs text-slate-400 block">Unit Price</span>
                <span className="text-3xl font-extrabold text-emerald-900">
                  ₹{crop.price} <span className="text-sm text-slate-500 font-medium">/ {crop.unit}</span>
                </span>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-400 block">Available Inventory</span>
                <span className="text-sm font-bold text-slate-800">{crop.qty_avail} {crop.unit}</span>
              </div>
            </div>

            {/* Quantity Controls */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">Order Quantity ({crop.unit})</label>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl">
                  <button
                    onClick={() => setQuantity(Math.max(10, quantity - 50))}
                    className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg shadow-xs transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-24 text-center font-extrabold text-slate-800 bg-transparent text-sm outline-none"
                  />
                  <button
                    onClick={() => setQuantity(quantity + 50)}
                    className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg shadow-xs transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs font-semibold text-slate-500">{crop.unit}</span>
              </div>
            </div>

            {/* Total Cost Display */}
            <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 flex items-center justify-between">
              <div>
                <span className="text-xs text-emerald-800 font-bold block">Escrow Total Amount</span>
                <span className="text-xs text-emerald-600">Includes 0% holding fee</span>
              </div>
              <span className="text-2xl font-extrabold text-emerald-950">
                ₹{(crop.price * quantity).toLocaleString()}
              </span>
            </div>

            {/* Escrow Banner */}
            <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>
                Payment remains locked safely in Escrow until you inspect and accept produce arrival.
              </span>
            </div>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                onClick={handleAddToCart}
                className="flex-1 py-3 px-4 rounded-xl border border-emerald-600 text-emerald-800 hover:bg-emerald-50 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Escrow Cart</span>
              </button>

              <button
                onClick={handleDirectBuy}
                className="flex-1 gradient-btn py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md"
              >
                <span>Instant Escrow Lock</span>
              </button>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

export default CropDetail;
