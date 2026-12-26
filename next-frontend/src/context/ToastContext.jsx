"use client";
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import Toast from '@/components/common/Toast';

const ToastContext = createContext();

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  // Consumers use this in loading-effect dependencies. Toast changes must not
  // restart conversation restoration and discard an in-flight draft or error.
  const showToast = useCallback((message, type = 'info', duration = 3000) => {
    // Check if a toast with the same message and type already exists
    setToasts(prev => {
      const existingToast = prev.find(toast => 
        toast.message === message && toast.type === type
      );
      
      // If duplicate exists, don't add a new one
      if (existingToast) {
        return prev;
      }
      
      // Add new toast
      const id = Date.now() + Math.random();
      const newToast = { id, message, type };
      
      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
      
      return [...prev, newToast];
    });
  }, [removeToast]);

  // Global rate limiting error handler
  useEffect(() => {
    const handleRateLimitError = (event) => {
      const { message } = event.detail;
      showToast(message, 'warning', 5000);
    };

    window.addEventListener('rateLimitError', handleRateLimitError);
    
    return () => {
      window.removeEventListener('rateLimitError', handleRateLimitError);
    };
  }, [showToast]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </ToastContext.Provider>
  );
};

const ToastContainer = ({ toasts, removeToast }) => {
  return (
    <div className="pointer-events-none fixed top-4 right-4 z-[2000] space-y-2 max-w-[calc(100vw-2rem)] sm:max-w-none">
      {toasts.map(toast => (
        <Toast 
          key={toast.id}
          message={toast.message}
          type={toast.type}
          duration={0}
          onClose={() => removeToast(toast.id)}
        />
      ))}
    </div>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
};
