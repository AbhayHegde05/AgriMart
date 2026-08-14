import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Shield,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCcw,
  UserCheck,
  TrendingUp,
  Cpu,
  Database,
  ArrowUpRight
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';

export const AdminMonitor = () => {
  const [transactions, setTransactions] = useState([]);
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    setTransactions(mockApi.getTransactions());
    setOrders(mockApi.getOrders());
  }, []);

  const handleResolveEscrow = (txnId, newStatus) => {
    const updated = mockApi.updateTransactionStatus(txnId, newStatus);
    setTransactions(updated);
    setOrders(mockApi.getOrders());
  };

  const totalVaultVolume = transactions.reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Admin Telemetry Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 glass-card p-6 border-l-4 border-l-purple-600">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Admin Escrow & Risk Telemetry
            </h1>
            <span className="bg-purple-100 text-purple-800 text-xs font-extrabold px-2.5 py-1 rounded-full border border-purple-200">
              Auditor View
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time control tower for dispute resolution, escrow release, and AI verification oversight.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-xs font-bold text-slate-700">PostgreSQL WAL Listener Active</span>
        </div>
      </div>

      {/* Wide Telemetry Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        <div className="glass-card p-5 border-l-4 border-l-emerald-500">
          <div className="flex justify-between items-start text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Total Vault Locked</span>
            <Lock className="w-5 h-5 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            ₹{totalVaultVolume.toLocaleString()}
          </p>
          <p className="text-[11px] text-emerald-600 font-semibold mt-1">Razorpay & Stripe Vault</p>
        </div>

        <div className="glass-card p-5 border-l-4 border-l-amber-500">
          <div className="flex justify-between items-start text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Dispute Tickets</span>
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {transactions.filter((t) => t.dispute_reason).length} Active
          </p>
          <p className="text-[11px] text-amber-700 font-semibold mt-1">Action Required</p>
        </div>

        <div className="glass-card p-5 border-l-4 border-l-blue-500">
          <div className="flex justify-between items-start text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">System Latency</span>
            <Activity className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">42 ms</p>
          <p className="text-[11px] text-blue-600 font-semibold mt-1">WebSockets Operational</p>
        </div>

        <div className="glass-card p-5 border-l-4 border-l-purple-500">
          <div className="flex justify-between items-start text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">AI Verification</span>
            <Cpu className="w-5 h-5 text-purple-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">98.4% Accuracy</p>
          <p className="text-[11px] text-purple-600 font-semibold mt-1">FastAPI Computer Vision</p>
        </div>

      </div>

      {/* ESCROW & DISPUTES DATA TABLE */}
      <div className="glass-card p-6 rounded-3xl border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Escrow Transaction & Dispute Audit</h2>
            <p className="text-xs text-slate-500">
              Manage locked escrow balances, inspect dispute reasons, and authorize financial payouts.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="p-3.5">Txn ID</th>
                <th className="p-3.5">Produce & Parties</th>
                <th className="p-3.5">Escrow Amount</th>
                <th className="p-3.5">Dispute / Audit Flag</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {transactions.map((txn) => (
                <tr key={txn.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-700">#{txn.id}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-800">{txn.crop_type}</div>
                    <div className="text-[11px] text-slate-500">
                      Buyer: <span className="font-medium text-slate-700">{txn.buyer_name}</span> → Producer: <span className="font-medium text-slate-700">{txn.farmer_name}</span>
                    </div>
                  </td>
                  <td className="p-3.5 font-extrabold text-emerald-900 text-sm">
                    ₹{txn.amount.toLocaleString()}
                  </td>
                  <td className="p-3.5">
                    {txn.dispute_reason ? (
                      <span className="badge-amber font-semibold">
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                        {txn.dispute_reason}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic">No disputes logged</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`font-bold text-[11px] px-2.5 py-0.5 rounded-full border ${
                        txn.status === 'Released'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : txn.status === 'Refunded'
                          ? 'bg-red-100 text-red-800 border-red-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}
                    >
                      {txn.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right space-x-2">
                    {txn.status === 'Locked' ? (
                      <>
                        <button
                          onClick={() => handleResolveEscrow(txn.id, 'Released')}
                          className="gradient-btn px-3 py-1 rounded-lg text-[11px] font-bold"
                        >
                          Release Payout
                        </button>

                        <button
                          onClick={() => handleResolveEscrow(txn.id, 'Refunded')}
                          className="px-3 py-1 bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 rounded-lg text-[11px] font-bold"
                        >
                          Refund Buyer
                        </button>
                      </>
                    ) : (
                      <span className="text-slate-400 font-medium">Audit Closed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};

export default AdminMonitor;
