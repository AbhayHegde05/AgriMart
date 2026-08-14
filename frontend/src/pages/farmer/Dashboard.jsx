import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sprout,
  Plus,
  Package,
  Clock,
  ShieldCheck,
  CheckCircle2,
  Truck,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { useAuth } from '../../context/AuthContext';
import EmptyState from '../../components/ui/EmptyState';

export const FarmerDashboard = () => {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    const allListings = mockApi.getListings();
    const farmerListings = allListings.filter(l => l.farmer_id === user?.id || l.farmer_name.includes('Abhay'));
    setListings(farmerListings.length > 0 ? farmerListings : allListings.slice(0, 4));

    const allOrders = mockApi.getOrders();
    setOrders(allOrders);
  }, [user]);

  const handleUpdateOrderStatus = (orderId, newStatus) => {
    const updated = mockApi.updateOrderStatus(orderId, newStatus);
    setOrders(updated);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-[#f9f9f9] min-h-[85vh]">
      
      {/* Stitch Hero Banner */}
      <div className="glass-panel rounded-2xl p-8 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col md:flex-row justify-between items-center gap-6 shadow-sm">
        <div>
          <h1 className="text-3xl font-extrabold text-[#1a1c1c] font-display-lg">
            Welcome back, {user?.full_name || 'Abhay'}
          </h1>
          <p className="text-sm text-[#3e4a3f] mt-1 font-body-lg">
            Manage your produce inventory and track incoming procurement orders seamlessly.
          </p>
        </div>
        <Link
          to="/farmer/add-listing"
          className="bg-[#006d36] hover:bg-[#005025] text-white font-bold text-sm py-4 px-8 rounded-full shadow-lg shadow-[#006d36]/20 transition-all flex items-center gap-2 shrink-0 hover:scale-105"
        >
          <Plus className="w-5 h-5" />
          <span>Create New Listing (Voice/Vision)</span>
        </Link>
      </div>

      {/* Stitch Metrics Row (3-Column Layout from Wireframe) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-panel rounded-2xl p-6 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col gap-2">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold uppercase tracking-wider text-[#3e4a3f]">Active Listings</span>
            <Package className="w-5 h-5 text-[#006d36]" />
          </div>
          <div className="text-3xl font-extrabold text-[#1a1c1c] font-display-lg">
            {listings.length}
          </div>
          <p className="text-xs text-[#006d36] font-semibold">Live on Marketplace</p>
        </div>

        <div className="glass-panel rounded-2xl p-6 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col gap-2">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold uppercase tracking-wider text-[#3e4a3f]">Escrow Held</span>
            <ShieldCheck className="w-5 h-5 text-[#006d36]" />
          </div>
          <div className="text-3xl font-extrabold text-[#1a1c1c] font-display-lg">
            ₹45,200
          </div>
          <p className="text-xs text-[#006d36] font-semibold">Razorpay Protected</p>
        </div>

        <div className="glass-panel rounded-2xl p-6 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col gap-2">
          <div className="flex justify-between items-start">
            <span className="text-xs font-bold uppercase tracking-wider text-[#3e4a3f]">Completed Orders</span>
            <CheckCircle2 className="w-5 h-5 text-[#006d36]" />
          </div>
          <div className="text-3xl font-extrabold text-[#1a1c1c] font-display-lg">
            128
          </div>
          <p className="text-xs text-[#006d36] font-semibold">100% Payout Verified</p>
        </div>
      </div>

      {/* Main Split Layout: 70% Left Inventory, 30% Right Incoming Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Live Produce Inventory (70% width -> 8 Cols) */}
        <div className="lg:col-span-8 glass-panel rounded-2xl p-6 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col gap-4">
          <div className="flex justify-between items-center border-b border-slate-200 pb-4">
            <h2 className="text-lg font-bold text-[#1a1c1c] font-title-md">Live Produce Inventory</h2>
            <Link to="/farmer/add-listing" className="text-xs font-bold text-[#006d36] hover:underline">
              + Add Item
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold uppercase text-[#3e4a3f]">
                  <th className="py-3">Batch #</th>
                  <th className="py-3">Crop Name</th>
                  <th className="py-3">Available Stock</th>
                  <th className="py-3 text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {listings.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-white/50 transition-colors">
                    <td className="py-4 font-mono font-bold text-[#1a1c1c]">#AM10{idx + 1}</td>
                    <td className="py-4 font-semibold text-[#1a1c1c]">{item.crop_type}</td>
                    <td className="py-4 pr-4">
                      <div className="flex flex-col gap-1 max-w-xs">
                        <div className="flex justify-between text-[11px] font-bold text-[#3e4a3f]">
                          <span>{item.qty_avail} {item.unit}</span>
                          <span>Available</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-1.5">
                          <div className="bg-[#006d36] h-1.5 rounded-full" style={{ width: '80%' }}></div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 text-right">
                      <span className="inline-block px-3 py-1 bg-[#006d36]/10 text-[#006d36] text-[11px] font-bold rounded-full">
                        Grade {item.ai_grade}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Incoming Orders & Escrow Manager (4 Cols) */}
        <div className="lg:col-span-4 glass-panel rounded-2xl p-6 bg-white/70 backdrop-blur-[30px] border border-[#006d36]/10 flex flex-col gap-4">
          <h2 className="text-lg font-bold text-[#1a1c1c] font-title-md border-b border-slate-200 pb-4">
            Incoming Buyer Orders
          </h2>

          <div className="space-y-4">
            {orders.map((ord) => (
              <div key={ord.id} className="p-4 rounded-xl border border-slate-200 bg-white/80 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-[#1a1c1c] text-sm">{ord.crop_type}</h4>
                    <p className="text-xs text-[#3e4a3f] mt-0.5">Buyer: {ord.buyer_name}</p>
                  </div>
                  <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#006d36]">
                    {ord.status}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs font-semibold bg-slate-50 p-2.5 rounded-lg">
                  <span>Qty: {ord.quantity} {ord.unit}</span>
                  <span className="font-bold text-[#006d36]">₹{ord.total_cost.toLocaleString()}</span>
                </div>

                {ord.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateOrderStatus(ord.id, 'Accepted')}
                    className="w-full bg-[#006d36] hover:bg-[#005025] text-white py-2 rounded-full text-xs font-bold transition-all shadow-sm"
                  >
                    Accept Order & Lock Escrow
                  </button>
                )}

                {ord.status === 'Accepted' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateOrderStatus(ord.id, 'Dispatched')}
                    className="w-full bg-[#006d36] hover:bg-[#005025] text-white py-2 rounded-full text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Dispatch Produce</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

      </div>

    </div>
  );
};

export default FarmerDashboard;
