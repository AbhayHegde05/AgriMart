import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Clock,
  ShieldCheck,
  Truck,
  CheckCircle2,
  Package,
  MapPin,
  FileText,
  AlertCircle
} from 'lucide-react';
import { mockApi } from '../services/mockApi';
import EmptyState from '../components/ui/EmptyState';

export const OrderHistory = () => {
  const [orders, setOrders] = useState([]);
  const [transports, setTransports] = useState([]);

  useEffect(() => {
    const loadedOrders = mockApi.getOrders();
    const loadedTransports = mockApi.getTransports();
    setOrders(loadedOrders);
    setTransports(loadedTransports);
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-card p-6 border-l-4 border-l-emerald-600">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Orders & Escrow Logistics Tracker
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track real-time shipment updates powered by PostgreSQL WebSockets.
          </p>
        </div>
        <div className="badge-emerald font-bold self-start sm:self-auto">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Escrow Vault Active</span>
        </div>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders found"
          description="Place an order from the Buyer Marketplace to track its live status and Escrow milestones."
        />
      ) : (
        <div className="space-y-6">
          {orders.map((ord) => {
            const transport = transports.find((t) => t.order_id === ord.id) || {
              driver: 'Mahadeva Swamy',
              plate_num: 'KA-09-EA-8812',
              dispatch: 'In Transit',
              eta: 'Today, 4:30 PM'
            };

            const steps = [
              { label: 'Order Placed', done: true },
              { label: 'Escrow Locked', done: true },
              { label: 'Farmer Accepted', done: ord.status !== 'Pending' },
              { label: 'Dispatched', done: ord.status === 'Dispatched' || ord.status === 'Completed' },
              { label: 'Delivered', done: ord.status === 'Completed' }
            ];

            return (
              <motion.div
                key={ord.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-card p-6 rounded-3xl border border-slate-200/80 hover:border-emerald-400 transition-all space-y-6 shadow-md"
              >
                {/* Top Info Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-slate-900 text-lg">{ord.crop_type}</h3>
                      <span className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded font-bold text-slate-700">
                        #{ord.id}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Buyer: <strong className="text-slate-700">{ord.buyer_name}</strong> • Producer: <strong className="text-slate-700">{ord.farmer_name}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-xs text-slate-400 block">Total Locked Amount</span>
                    <span className="text-xl font-extrabold text-emerald-900">
                      ₹{ord.total_cost.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* VISUAL TIMELINE STEPPER */}
                <div className="py-2">
                  <div className="grid grid-cols-5 gap-2 text-center relative">
                    {steps.map((step, idx) => (
                      <div key={step.label} className="flex flex-col items-center gap-2 relative z-10">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                            step.done
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-400 border border-slate-200'
                          }`}
                        >
                          {step.done ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <span className={`text-[11px] font-semibold ${step.done ? 'text-slate-800' : 'text-slate-400'}`}>
                          {step.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Transport & Logistics Box */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-blue-100 text-blue-800 rounded-xl">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Logistics Driver</span>
                      <strong className="text-slate-800 text-sm">{transport.driver}</strong>
                      <span className="block text-[11px] text-slate-500 font-mono">{transport.plate_num}</span>
                    </div>
                  </div>

                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-bold">Dispatch Status</span>
                    <span className="badge-blue font-bold mt-1">
                      {transport.dispatch}
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-1">ETA: {transport.eta}</span>
                  </div>

                  <div className="flex flex-col justify-between">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase font-bold">Escrow Guarantee</span>
                      <span className="badge-emerald font-bold mt-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        Status: {ord.escrow_status}
                      </span>
                    </div>
                  </div>
                </div>

              </motion.div>
            );
          })}
        </div>
      )}

    </div>
  );
};

export default OrderHistory;
