import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic,
  Cpu,
  FileText,
  UploadCloud,
  CheckCircle,
  Sparkles,
  ArrowRight,
  Sprout,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { useAuth } from '../../context/AuthContext';

export const AddListing = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('voice'); // 'voice', 'vision', 'manual'

  // Form State
  const [formData, setFormData] = useState({
    crop_type: 'Alphonso Mangoes',
    category: 'Fruits',
    qty_avail: 850,
    unit: 'Kg',
    price: 180,
    district: 'Ratnagiri, MH',
    organic: true,
    harvest_date: '2026-08-15',
    description: 'Freshly harvested Grade A Alphonso mangoes. Uniform size and natural aroma.',
    ai_grade: 'A+',
    ai_confidence: 96.5
  });

  // Voice Simulation State
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');

  // Vision Simulation State
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  // Handle Form Change
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  // Simulate KisanVani Audio Speech Recognition
  const handleToggleVoice = () => {
    if (!isRecording) {
      setIsRecording(true);
      setTranscript('Listening to voice input...');
      setTimeout(() => {
        setTranscript(
          '“Harvested 850 kg of organic Alphonso Mangoes in Ratnagiri. Price set at 180 rupees per kg.”'
        );
        setIsRecording(false);
        setFormData((prev) => ({
          ...prev,
          crop_type: 'Alphonso Mangoes',
          category: 'Fruits',
          qty_avail: 850,
          unit: 'Kg',
          price: 180,
          district: 'Ratnagiri, MH',
          organic: true,
          ai_grade: 'A+',
          ai_confidence: 98.2
        }));
      }, 3000);
    } else {
      setIsRecording(false);
    }
  };

  // Simulate AI Vision Scanning
  const handleSimulateScan = () => {
    setIsScanning(true);
    setScanResult(null);
    setTimeout(() => {
      setIsScanning(false);
      setScanResult({
        grade: 'A+',
        confidence: 97.8,
        moisture: '10.8%',
        size_uniformity: '98.5%',
        blemish_free: '99.1%',
        suggested_price: 185
      });
      setFormData((prev) => ({
        ...prev,
        ai_grade: 'A+',
        ai_confidence: 97.8,
        price: 185
      }));
    }, 2500);
  };

  // Submit Listing
  const handleSubmit = (e) => {
    e.preventDefault();
    mockApi.addListing({
      ...formData,
      farmer_name: user.full_name ? `${user.full_name} (${user.district || 'Mysuru'})` : 'Abhay (Mysuru Farms)'
    });
    navigate('/farmer/dashboard');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Title */}
      <div className="text-center max-w-2xl mx-auto space-y-2">
        <span className="badge-emerald uppercase tracking-wider font-extrabold text-[11px]">
          Multi-Modal Listing Engine
        </span>
        <h1 className="text-3xl font-extrabold text-slate-900">Create Farm Produce Listing</h1>
        <p className="text-slate-600 text-sm">
          Use KisanVani Voice, AI Vision Quality Scanner, or standard manual input.
        </p>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex p-1.5 bg-slate-200/80 rounded-2xl max-w-md mx-auto">
        <button
          onClick={() => setActiveTab('voice')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            activeTab === 'voice'
              ? 'bg-white text-emerald-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Mic className="w-4 h-4 text-emerald-600" />
          <span>KisanVani Voice</span>
        </button>

        <button
          onClick={() => setActiveTab('vision')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            activeTab === 'vision'
              ? 'bg-white text-emerald-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Cpu className="w-4 h-4 text-teal-600" />
          <span>AI Vision Scan</span>
        </button>

        <button
          onClick={() => setActiveTab('manual')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
            activeTab === 'manual'
              ? 'bg-white text-emerald-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4 text-blue-600" />
          <span>Manual Entry</span>
        </button>
      </div>

      {/* TAB CONTENT CARDS */}
      <div className="glass-card p-6 md:p-8 rounded-3xl border border-slate-200/80 shadow-xl">
        
        {/* MODE 1: KISANVANI VOICE */}
        {activeTab === 'voice' && (
          <div className="space-y-6 text-center py-4">
            <div className="max-w-md mx-auto space-y-2">
              <h3 className="text-xl font-bold text-slate-800">KisanVani Audio Assistant</h3>
              <p className="text-xs text-slate-500">
                Tap the microphone and speak your crop quantity, location, and price in Kannada, Hindi, or English.
              </p>
            </div>

            {/* Pulse Animated Mic Button */}
            <div className="flex flex-col items-center justify-center py-6">
              <button
                type="button"
                onClick={handleToggleVoice}
                className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all ${
                  isRecording
                    ? 'bg-red-500 text-white shadow-xl shadow-red-500/30 scale-110 animate-pulse'
                    : 'bg-gradient-to-br from-[#0F5132] to-emerald-600 text-white shadow-xl shadow-emerald-900/20 hover:scale-105'
                }`}
              >
                <Mic className="w-10 h-10" />
              </button>
              <p className="text-xs font-bold text-slate-600 mt-4">
                {isRecording ? 'Listening... Speak Now' : 'Click Mic to Start Speaking'}
              </p>
            </div>

            {/* Live Audio Wave Visualizer Simulation */}
            {isRecording && (
              <div className="flex items-center justify-center gap-1.5 h-8">
                <span className="w-1.5 h-full bg-emerald-500 rounded-full animate-wave" style={{ animationDelay: '0.1s' }} />
                <span className="w-1.5 h-full bg-emerald-600 rounded-full animate-wave" style={{ animationDelay: '0.2s' }} />
                <span className="w-1.5 h-full bg-teal-500 rounded-full animate-wave" style={{ animationDelay: '0.3s' }} />
                <span className="w-1.5 h-full bg-emerald-500 rounded-full animate-wave" style={{ animationDelay: '0.4s' }} />
                <span className="w-1.5 h-full bg-emerald-700 rounded-full animate-wave" style={{ animationDelay: '0.5s' }} />
              </div>
            )}

            {/* Speech-to-Text Transcript Display */}
            {transcript && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200 max-w-lg mx-auto text-left"
              >
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-bold mb-1">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  <span>KisanVani Audio Transcript:</span>
                </div>
                <p className="text-xs text-slate-700 italic">{transcript}</p>
                <div className="mt-3 pt-2 border-t border-emerald-200 text-[11px] text-emerald-700 font-semibold flex items-center justify-between">
                  <span>✓ Form fields auto-populated below</span>
                  <span className="badge-emerald py-0 px-2">98.2% NLP Confidence</span>
                </div>
              </motion.div>
            )}
          </div>
        )}

        {/* MODE 2: AI VISION SCAN */}
        {activeTab === 'vision' && (
          <div className="space-y-6 text-center py-4">
            <div className="max-w-md mx-auto space-y-2">
              <h3 className="text-xl font-bold text-slate-800">Computer Vision Quality Grading</h3>
              <p className="text-xs text-slate-500">
                Upload or capture produce images to receive instant AI grading, moisture calculation, and price recommendation.
              </p>
            </div>

            {/* Camera / Upload Drop Area */}
            <div
              onClick={handleSimulateScan}
              className="border-2 border-dashed border-emerald-900/20 hover:border-emerald-500/50 bg-slate-50/50 hover:bg-emerald-50/30 p-8 rounded-3xl cursor-pointer transition-all max-w-lg mx-auto relative overflow-hidden"
            >
              {isScanning ? (
                <div className="flex flex-col items-center justify-center py-6 space-y-3">
                  <RefreshCw className="w-10 h-10 text-emerald-600 animate-spin" />
                  <p className="text-sm font-bold text-slate-800">Analyzing Produce Cell Matrix...</p>
                  <p className="text-xs text-slate-500">Evaluating surface uniformity & color spectra</p>
                </div>
              ) : scanResult ? (
                <div className="space-y-4 text-left">
                  <div className="flex items-center justify-between">
                    <span className="badge-emerald text-sm font-extrabold px-3 py-1">
                      Grade {scanResult.grade} ({scanResult.confidence}% Match)
                    </span>
                    <span className="text-xs text-emerald-700 font-bold">✓ Scan Complete</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Moisture</span>
                      <strong className="text-slate-800">{scanResult.moisture}</strong>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Uniformity</span>
                      <strong className="text-slate-800">{scanResult.size_uniformity}</strong>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Purity</span>
                      <strong className="text-slate-800">{scanResult.blemish_free}</strong>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 text-center pt-2">
                    Click to rescan crop sample photo
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center space-y-3 py-4">
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-800 rounded-2xl flex items-center justify-center shadow-xs">
                    <UploadCloud className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-800">Click to Scan Produce Photo</p>
                    <p className="text-xs text-slate-500 mt-0.5">Supports PNG, JPG, or Live Camera Stream</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SHARED FORM FOR LISTING DATA */}
        <form onSubmit={handleSubmit} className="space-y-6 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-800 text-base">Listing Details</h4>
            <span className="badge-emerald font-bold">
              AI Grade: Grade {formData.ai_grade} ({formData.ai_confidence}%)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Crop Type */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Produce Name / Crop</label>
              <input
                type="text"
                name="crop_type"
                value={formData.crop_type}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
                required
              />
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Crop Category</label>
              <select
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
              >
                <option value="Fruits">Fruits</option>
                <option value="Vegetables">Vegetables</option>
                <option value="Grains">Grains & Paddy</option>
                <option value="Spices">Spices & Plantation</option>
              </select>
            </div>

            {/* Quantity */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Available Quantity</label>
              <input
                type="number"
                name="qty_avail"
                value={formData.qty_avail}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
                required
              />
            </div>

            {/* Unit */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Quantity Unit</label>
              <select
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
              >
                <option value="Kg">Kg</option>
                <option value="Ton">Ton</option>
                <option value="Quintal">Quintal</option>
              </select>
            </div>

            {/* Price */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Price per Unit (₹)</label>
              <input
                type="number"
                name="price"
                value={formData.price}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
                required
              />
            </div>

            {/* District Location */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">Farm District Location</label>
              <input
                type="text"
                name="district"
                value={formData.district}
                onChange={handleChange}
                className="w-full glass-input px-3.5 py-2.5 text-sm font-semibold text-slate-800"
                required
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">Produce Description</label>
            <textarea
              name="description"
              rows={3}
              value={formData.description}
              onChange={handleChange}
              className="w-full glass-input px-3.5 py-2.5 text-sm text-slate-800"
            />
          </div>

          {/* Organic Checkbox */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="organic"
              name="organic"
              checked={formData.organic}
              onChange={handleChange}
              className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
            />
            <label htmlFor="organic" className="text-xs font-bold text-slate-700">
              Certified Organic / Zero Chemical Residue
            </label>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => navigate('/farmer/dashboard')}
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="gradient-btn px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-md"
            >
              <span>Publish Listing to Marketplace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </form>

      </div>

    </div>
  );
};

export default AddListing;
