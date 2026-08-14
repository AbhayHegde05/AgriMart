import React, { createContext, useContext, useState, useEffect } from 'react';
import { mockApi } from '../services/mockApi';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return localStorage.getItem('agrimart_is_auth') === 'true';
  });

  const [role, setRole] = useState(() => {
    return localStorage.getItem('agrimart_role') || null;
  });

  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('agrimart_user');
      if (saved) return JSON.parse(saved);
    } catch {}
    return role ? mockApi.getUserProfile(role) : null;
  });

  const login = ({ role: selectedRole, phone = '+91 98765 43210', name = 'Abhay' }) => {
    const userProfile = {
      ...mockApi.getUserProfile(selectedRole),
      full_name: name,
      phone: phone
    };

    setIsAuthenticated(true);
    setRole(selectedRole);
    setUser(userProfile);

    localStorage.setItem('agrimart_is_auth', 'true');
    localStorage.setItem('agrimart_role', selectedRole);
    localStorage.setItem('agrimart_user', JSON.stringify(userProfile));

    return userProfile;
  };

  const logout = () => {
    setIsAuthenticated(false);
    setRole(null);
    setUser(null);

    localStorage.removeItem('agrimart_is_auth');
    localStorage.removeItem('agrimart_role');
    localStorage.removeItem('agrimart_user');
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, role, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
