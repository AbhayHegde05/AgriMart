// Mock API service for AgriMart Frontend
// Simulates Supabase Client data operations with localStorage persistence

const INITIAL_LISTINGS = [
  {
    id: "lst_101",
    crop_type: "Organic Tomatoes",
    category: "Vegetables",
    farmer_id: "usr_farmer_1",
    farmer_name: "Abhay (Mysuru Farms)",
    district: "Mysuru, KA",
    qty_avail: 1200,
    qty_reserv: 300,
    unit: "Kg",
    price: 32,
    ai_grade: "A+",
    ai_confidence: 97.8,
    is_active: true,
    harvest_date: "2026-08-12",
    organic: true,
    description: "Vine-ripened organic tomatoes harvested at peak ripeness. High Lycopene content and uniform sizing.",
    image_url: null
  },
  {
    id: "lst_102",
    crop_type: "Basmati Paddy Rice",
    category: "Grains",
    farmer_id: "usr_farmer_2",
    farmer_name: "Ramesh Patil",
    district: "Mandya, KA",
    qty_avail: 45,
    qty_reserv: 5,
    unit: "Ton",
    price: 48000,
    ai_grade: "A+",
    ai_confidence: 96.2,
    is_active: true,
    harvest_date: "2026-08-10",
    organic: false,
    description: "Premium long-grain aged 1121 Basmati paddy. Moisture content strictly measured at 11.2%.",
    image_url: null
  },
  {
    id: "lst_103",
    crop_type: "Alphonso Mangoes",
    category: "Fruits",
    farmer_id: "usr_farmer_3",
    farmer_name: "Suresh Kumar",
    district: "Ratnagiri, MH",
    qty_avail: 850,
    qty_reserv: 100,
    unit: "Kg",
    price: 180,
    ai_grade: "A",
    ai_confidence: 94.5,
    is_active: true,
    harvest_date: "2026-08-14",
    organic: true,
    description: "GI-tagged Ratnagiri Alphonso mangoes. Naturally ripened without chemical carbide treatment.",
    image_url: null
  },
  {
    id: "lst_104",
    crop_type: "Red Onions",
    category: "Vegetables",
    farmer_id: "usr_farmer_1",
    farmer_name: "Abhay (Mysuru Farms)",
    district: "Chitradurga, KA",
    qty_avail: 3500,
    qty_reserv: 500,
    unit: "Kg",
    price: 24,
    ai_grade: "A",
    ai_confidence: 92.1,
    is_active: true,
    harvest_date: "2026-08-08",
    organic: false,
    description: "Medium to large dry red onions. Excellent storage shelf life of up to 3 months.",
    image_url: null
  },
  {
    id: "lst_105",
    crop_type: "Wayanad Cardamom",
    category: "Spices",
    farmer_id: "usr_farmer_4",
    farmer_name: "Joseph Thomas",
    district: "Wayanad, KL",
    qty_avail: 250,
    qty_reserv: 20,
    unit: "Kg",
    price: 2100,
    ai_grade: "A+",
    ai_confidence: 98.9,
    is_active: true,
    harvest_date: "2026-08-11",
    organic: true,
    description: "8mm deep green bold cardamom pods. High essential oil concentration.",
    image_url: null
  },
  {
    id: "lst_106",
    crop_type: "Sugarcane Batch #4",
    category: "Grains",
    farmer_id: "usr_farmer_2",
    farmer_name: "Ramesh Patil",
    district: "Belagavi, KA",
    qty_avail: 120,
    qty_reserv: 10,
    unit: "Ton",
    price: 3100,
    ai_grade: "B+",
    ai_confidence: 89.4,
    is_active: true,
    harvest_date: "2026-08-13",
    organic: false,
    description: "High sucrose content Co-86032 variety sugarcane ready for immediate factory crushing.",
    image_url: null
  }
];

const INITIAL_ORDERS = [
  {
    id: "ord_901",
    buyer_id: "usr_buyer_1",
    buyer_name: "Abhay (Apex Organics)",
    buyer_type: "Wholesaler",
    listing_id: "lst_101",
    crop_type: "Organic Tomatoes",
    farmer_name: "Abhay (Mysuru Farms)",
    quantity: 300,
    unit: "Kg",
    total_cost: 9600,
    status: "Dispatched",
    escrow_status: "Locked",
    created_at: "2026-08-14T09:30:00Z"
  },
  {
    id: "ord_902",
    buyer_id: "usr_buyer_2",
    buyer_name: "GreenBasket Supermarkets",
    buyer_type: "Retailer",
    listing_id: "lst_103",
    crop_type: "Alphonso Mangoes",
    farmer_name: "Suresh Kumar",
    quantity: 100,
    unit: "Kg",
    total_cost: 18000,
    status: "Accepted",
    escrow_status: "Locked",
    created_at: "2026-08-14T11:15:00Z"
  },
  {
    id: "ord_903",
    buyer_id: "usr_buyer_1",
    buyer_name: "Abhay (Apex Organics)",
    buyer_type: "Wholesaler",
    listing_id: "lst_105",
    crop_type: "Wayanad Cardamom",
    farmer_name: "Joseph Thomas",
    quantity: 20,
    unit: "Kg",
    total_cost: 42000,
    status: "Pending",
    escrow_status: "Locked",
    created_at: "2026-08-14T14:00:00Z"
  }
];

const INITIAL_TRANSACTIONS = [
  {
    id: "txn_701",
    order_id: "ord_901",
    crop_type: "Organic Tomatoes",
    buyer_name: "Abhay (Apex Organics)",
    farmer_name: "Abhay (Mysuru Farms)",
    amount: 9600,
    status: "Locked",
    dispute_reason: null,
    updated_at: "2026-08-14T09:31:00Z"
  },
  {
    id: "txn_702",
    order_id: "ord_902",
    crop_type: "Alphonso Mangoes",
    buyer_name: "GreenBasket Supermarkets",
    farmer_name: "Suresh Kumar",
    amount: 18000,
    status: "Locked",
    dispute_reason: null,
    updated_at: "2026-08-14T11:16:00Z"
  },
  {
    id: "txn_703",
    order_id: "ord_903",
    crop_type: "Wayanad Cardamom",
    buyer_name: "Abhay (Apex Organics)",
    farmer_name: "Joseph Thomas",
    amount: 42000,
    status: "Locked",
    dispute_reason: "Quality Verification Pending",
    updated_at: "2026-08-14T14:01:00Z"
  }
];

const INITIAL_TRANSPORTS = [
  {
    id: "trp_401",
    order_id: "ord_901",
    crop_type: "Organic Tomatoes",
    driver: "Mahadeva Swamy",
    plate_num: "KA-09-EA-8812",
    dispatch: "In Transit",
    eta: "Today, 4:30 PM",
    current_location: "Mandya Toll Plaza, NH-275"
  },
  {
    id: "trp_402",
    order_id: "ord_902",
    crop_type: "Alphonso Mangoes",
    driver: "Venkatesh Rao",
    plate_num: "MH-08-B-4321",
    dispatch: "Picked Up",
    eta: "Tomorrow, 10:00 AM",
    current_location: "Ratnagiri Loading Bay 3"
  }
];

// Helper to safely get item from localStorage or fallback
const getStorageItem = (key, fallback) => {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : fallback;
  } catch (err) {
    console.warn(`localStorage read error for ${key}:`, err);
    return fallback;
  }
};

// Helper to set item in localStorage
const setStorageItem = (key, data) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`localStorage write error for ${key}:`, err);
  }
};

// API Services
export const mockApi = {
  // LISTINGS
  getListings: () => {
    return getStorageItem("agrimart_listings", INITIAL_LISTINGS);
  },

  getListingById: (id) => {
    const listings = mockApi.getListings();
    return listings.find((l) => l.id === id) || null;
  },

  addListing: (newListing) => {
    const listings = mockApi.getListings();
    const created = {
      id: `lst_${Date.now()}`,
      farmer_id: "usr_farmer_1",
      farmer_name: "Abhay (Mysuru Farms)",
      district: "Mysuru, KA",
      qty_reserv: 0,
      is_active: true,
      ai_confidence: newListing.ai_confidence || 95.0,
      ...newListing
    };
    const updated = [created, ...listings];
    setStorageItem("agrimart_listings", updated);
    return created;
  },

  // ORDERS
  getOrders: () => {
    return getStorageItem("agrimart_orders", INITIAL_ORDERS);
  },

  createOrder: (orderPayload) => {
    const orders = mockApi.getOrders();
    const transactions = mockApi.getTransactions();

    const newOrder = {
      id: `ord_${Date.now().toString().slice(-4)}`,
      buyer_id: "usr_buyer_1",
      buyer_name: orderPayload.buyer_name || "Abhay (Apex Organics)",
      buyer_type: orderPayload.buyer_type || "Wholesaler",
      listing_id: orderPayload.listing_id,
      crop_type: orderPayload.crop_type,
      farmer_name: orderPayload.farmer_name || "Mysuru Organic Producer",
      quantity: orderPayload.quantity,
      unit: orderPayload.unit || "Kg",
      total_cost: orderPayload.total_cost,
      status: "Pending",
      escrow_status: "Locked",
      created_at: new Date().toISOString()
    };

    const newTxn = {
      id: `txn_${Date.now().toString().slice(-4)}`,
      order_id: newOrder.id,
      crop_type: newOrder.crop_type,
      buyer_name: newOrder.buyer_name,
      farmer_name: newOrder.farmer_name,
      amount: newOrder.total_cost,
      status: "Locked",
      dispute_reason: null,
      updated_at: new Date().toISOString()
    };

    setStorageItem("agrimart_orders", [newOrder, ...orders]);
    setStorageItem("agrimart_transactions", [newTxn, ...transactions]);

    return newOrder;
  },

  updateOrderStatus: (orderId, newStatus) => {
    const orders = mockApi.getOrders();
    const updated = orders.map((o) => {
      if (o.id === orderId) {
        let escrow = o.escrow_status;
        if (newStatus === "Completed") escrow = "Released";
        return { ...o, status: newStatus, escrow_status: escrow };
      }
      return o;
    });
    setStorageItem("agrimart_orders", updated);
    return updated;
  },

  // TRANSACTIONS / ESCROW
  getTransactions: () => {
    return getStorageItem("agrimart_transactions", INITIAL_TRANSACTIONS);
  },

  updateTransactionStatus: (txnId, newStatus) => {
    const txns = mockApi.getTransactions();
    const updated = txns.map((t) => {
      if (t.id === txnId) {
        return { ...t, status: newStatus, updated_at: new Date().toISOString() };
      }
      return t;
    });
    setStorageItem("agrimart_transactions", updated);

    // Also update order status if released/refunded
    const orderToUpdate = txns.find(t => t.id === txnId);
    if (orderToUpdate) {
      const orders = mockApi.getOrders();
      const updatedOrders = orders.map(o => {
        if (o.id === orderToUpdate.order_id) {
          return {
            ...o,
            escrow_status: newStatus,
            status: newStatus === "Released" ? "Completed" : newStatus === "Refunded" ? "Cancelled" : o.status
          };
        }
        return o;
      });
      setStorageItem("agrimart_orders", updatedOrders);
    }

    return updated;
  },

  // TRANSPORTS
  getTransports: () => {
    return getStorageItem("agrimart_transports", INITIAL_TRANSPORTS);
  },

  // USER PROFILES
  getUserProfile: (role = "farmer") => {
    const profiles = {
      farmer: {
        id: "usr_farmer_1",
        full_name: "Abhay",
        role: "farmer",
        district: "Mysuru, Karnataka",
        land_size: "14.5 Acres",
        is_verified: true,
        phone: "+91 98765 43210",
        rating: 4.9,
        total_sales: "₹4,85,000",
        active_listings: 4
      },
      buyer: {
        id: "usr_buyer_1",
        full_name: "Abhay",
        role: "buyer",
        buyer_type: "Wholesaler / Bulk Distributor",
        biz_name: "Apex Organics Pvt Ltd",
        gstin: "29ABCDE1234F1ZH",
        address: "APMC Trade Complex, Gate 4, Bengaluru, KA",
        is_verified: true,
        phone: "+91 98765 43210",
        total_purchases: "₹8,24,000",
        escrow_active: "₹51,600"
      },
      admin: {
        id: "usr_admin_1",
        full_name: "Abhay",
        role: "admin",
        title: "Senior Telemetry & Escrow Auditor",
        department: "Risk Management & Compliance",
        phone: "+91 98765 43210",
        permissions: "Full Administrative Access"
      }
    };
    return profiles[role] || profiles.farmer;
  }
};
