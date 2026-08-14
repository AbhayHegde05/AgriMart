import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  ShieldCheck,
  MapPin,
  Tag,
  Sprout,
  ChevronDown,
  Plus,
  Eye,
  CheckCircle2,
  User,
  Wheat,
  Apple,
  Carrot,
  Sparkles
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { useCart } from '../../context/CartContext';
import EmptyState from '../../components/ui/EmptyState';

export const Marketplace = () => {
  const [listings, setListings] = useState([]);
  const [filteredListings, setFilteredListings] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [onlyGradeA, setOnlyGradeA] = useState(false);
  const [onlyOrganic, setOnlyOrganic] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('featured');
  const { addToCart } = useCart();

  useEffect(() => {
    const data = mockApi.getListings();
    setListings(data);
    setFilteredListings(data);
  }, []);

  useEffect(() => {
    let result = [...listings];

    if (selectedCategory !== 'All') {
      result = result.filter((item) => item.category === selectedCategory);
    }

    if (onlyGradeA) {
      result = result.filter((item) => item.ai_grade === 'A+');
    }

    if (onlyOrganic) {
      result = result.filter((item) => item.organic);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (item) =>
          item.crop_type.toLowerCase().includes(q) ||
          item.district.toLowerCase().includes(q) ||
          item.farmer_name.toLowerCase().includes(q)
      );
    }

    if (sortBy === 'price-low') {
      result.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-high') {
      result.sort((a, b) => b.price - a.price);
    }

    setFilteredListings(result);
  }, [selectedCategory, onlyGradeA, onlyOrganic, searchQuery, sortBy, listings]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 bg-[#f9f9f9] min-h-[85vh]">
      
      {/* Stitch Command Bar (Glass Pill Search Bar) */}
      <section className="glass-panel rounded-full px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4 bg-white/70 backdrop-blur-[30px] border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center gap-4 flex-grow w-full md:w-auto">
          
          {/* Pill Search Input */}
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[#006d36]" />
            <input
              type="text"
              placeholder="Search districts or crops (e.g. Tomatoes, Mysuru)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/80 border border-slate-300 rounded-full py-2.5 pl-11 pr-4 text-xs font-semibold text-[#1a1c1c] focus:outline-none focus:border-[#006d36] focus:ring-1 focus:ring-[#006d36] transition-colors"
            />
          </div>

          {/* Stitch Pill Filter Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyGradeA(!onlyGradeA)}
              className={`px-4 py-2 rounded-full border text-xs font-bold transition-all flex items-center gap-1.5 ${
                onlyGradeA
                  ? 'bg-[#006d36] text-white border-[#006d36] shadow-sm'
                  : 'bg-white/80 border-slate-300 text-[#1a1c1c] hover:bg-emerald-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-[#50c878] inline-block"></span>
              <span>Grade A AI-Verified</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyOrganic(!onlyOrganic)}
              className={`px-4 py-2 rounded-full border text-xs font-bold transition-all ${
                onlyOrganic
                  ? 'bg-[#006d36] text-white border-[#006d36] shadow-sm'
                  : 'bg-white/80 border-slate-300 text-[#1a1c1c] hover:bg-emerald-50'
              }`}
            >
              Organic
            </button>
          </div>
        </div>

        {/* Sort Dropdown */}
        <div className="flex items-center gap-2 text-xs text-[#3e4a3f] shrink-0">
          <span className="font-bold">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-white border border-slate-300 rounded-full px-3 py-1.5 font-bold text-[#1a1c1c] outline-none"
          >
            <option value="featured">Best Match</option>
            <option value="price-low">Price: Low to High</option>
            <option value="price-high">Price: High to Low</option>
          </select>
        </div>
      </section>

      {/* CROP CARDS GRID (4-Column Layout from Stitch Wireframe) */}
      {filteredListings.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title="No produce listings found"
          description="Try clearing search queries or turning off active grade/organic filter chips."
          actionButton={
            <button
              onClick={() => {
                setSelectedCategory('All');
                setOnlyGradeA(false);
                setOnlyOrganic(false);
                setSearchQuery('');
              }}
              className="bg-[#006d36] text-white px-6 py-2.5 rounded-full text-xs font-bold"
            >
              Reset All Filters
            </button>
          }
        />
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredListings.map((item) => (
            <motion.article
              key={item.id}
              whileHover={{ y: -4 }}
              className="glass-card rounded-2xl overflow-hidden flex flex-col justify-between border border-slate-200/80 bg-white/80 backdrop-blur-[30px] hover:border-[#006d36]/30 transition-all duration-300 shadow-sm"
            >
              <div>
                {/* Crop Media Container with Stitch Grade Badge */}
                <div className="relative h-48 w-full bg-slate-100 flex items-center justify-center border-b border-slate-100">
                  <div className="flex flex-col items-center justify-center text-slate-400">
                    <Sprout className="w-12 h-12 stroke-[1.5] text-slate-400 mb-1" />
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {item.crop_type} Photo
                    </span>
                  </div>

                  {/* Stitch Grade A Verified Pill */}
                  <div className="absolute top-4 left-4 bg-[#006d36] text-white text-[11px] font-extrabold px-3 py-1 rounded-full shadow-sm flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Grade {item.ai_grade}</span>
                  </div>

                  {item.organic && (
                    <div className="absolute top-4 right-4 bg-[#50c878] text-[#005025] text-[11px] font-bold px-2.5 py-1 rounded-full">
                      Organic
                    </div>
                  )}
                </div>

                {/* Card Content Body */}
                <div className="p-5 flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-[#1a1c1c] text-base font-title-md">
                      {item.crop_type}
                    </h3>
                    <p className="text-xs text-[#3e4a3f] flex items-center gap-1 mt-1 font-medium">
                      <User className="w-3.5 h-3.5 text-[#006d36]" />
                      <span>{item.farmer_name}</span>
                      <span className="mx-1">•</span>
                      <MapPin className="w-3.5 h-3.5 text-[#006d36]" />
                      <span>{item.district}</span>
                    </p>
                  </div>

                  {/* Stock Availability Progress Bar (Stitch Component) */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#3e4a3f]">
                      <span>Available Stock</span>
                      <span>{item.qty_avail} {item.unit}</span>
                    </div>
                    <div className="h-2 w-full bg-emerald-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#006d36] w-[75%] rounded-r-full"></div>
                    </div>
                  </div>

                  {/* Unit Price */}
                  <div className="pt-2">
                    <div className="text-2xl font-extrabold text-[#006d36] font-display-lg">
                      ₹{item.price}<span className="text-xs font-normal text-[#3e4a3f]"> / {item.unit}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Pill Button */}
              <div className="p-5 pt-0">
                <button
                  type="button"
                  onClick={() => addToCart(item, 100)}
                  className="w-full bg-[#006d36] hover:bg-[#005025] text-white font-bold text-xs py-3 rounded-full transition-all shadow-sm flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add to Procurement Escrow</span>
                </button>
              </div>
            </motion.article>
          ))}
        </section>
      )}

    </div>
  );
};

export default Marketplace;
