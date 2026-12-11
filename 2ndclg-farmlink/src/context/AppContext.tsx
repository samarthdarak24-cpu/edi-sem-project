import React, { createContext, useContext, useState } from 'react';
import { CropProduct, CROP_PRODUCTS } from '../data/mockData';

export type UserRole = 'Farmer' | 'Buyer' | 'FPO' | 'Guest';

interface AppContextType {
  role: UserRole;
  setRole: (role: UserRole) => void;
  selectedProduct: CropProduct | null;
  setSelectedProduct: (product: CropProduct | null) => void;
  quoteModalProduct: CropProduct | null;
  setQuoteModalProduct: (product: CropProduct | null) => void;
  savedProducts: string[];
  toggleSaveProduct: (id: string) => void;
  notifications: string[];
  addNotification: (message: string) => void;
  cursorLabel: string;
  setCursorLabel: (label: string) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [role, setRole] = useState<UserRole>('Farmer');
  const [selectedProduct, setSelectedProduct] = useState<CropProduct | null>(null);
  const [quoteModalProduct, setQuoteModalProduct] = useState<CropProduct | null>(null);
  const [savedProducts, setSavedProducts] = useState<string[]>(['crop-001', 'crop-004']);
  const [notifications, setNotifications] = useState<string[]>([
    'Tomato market price increased by +8.2% in Nashik mandi.',
    'New bulk requirement: 100 quintals Basmati Rice for Delhi NCR.',
  ]);
  const [cursorLabel, setCursorLabel] = useState<string>('');

  const toggleSaveProduct = (id: string) => {
    setSavedProducts(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const addNotification = (message: string) => {
    setNotifications(prev => [message, ...prev.slice(0, 9)]);
  };

  return (
    <AppContext.Provider
      value={{
        role,
        setRole,
        selectedProduct,
        setSelectedProduct,
        quoteModalProduct,
        setQuoteModalProduct,
        savedProducts,
        toggleSaveProduct,
        notifications,
        addNotification,
        cursorLabel,
        setCursorLabel,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
