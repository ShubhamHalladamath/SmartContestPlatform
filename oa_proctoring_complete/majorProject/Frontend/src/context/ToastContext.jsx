import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X, ShieldAlert, HelpCircle } from 'lucide-react';

const ToastContext = createContext(null);

// Global event bus for calling toast outside React component trees if needed
const toastListeners = new Set();
const confirmListeners = new Set();

export const toast = {
  success: (message, options = {}) => {
    toastListeners.forEach(listener => listener({ type: 'success', message, ...options }));
  },
  error: (message, options = {}) => {
    toastListeners.forEach(listener => listener({ type: 'error', message, ...options }));
  },
  warning: (message, options = {}) => {
    toastListeners.forEach(listener => listener({ type: 'warning', message, ...options }));
  },
  info: (message, options = {}) => {
    toastListeners.forEach(listener => listener({ type: 'info', message, ...options }));
  },
  confirm: (messageOrOptions) => {
    const options = typeof messageOrOptions === 'string' 
      ? { message: messageOrOptions } 
      : messageOrOptions;
    return new Promise((resolve) => {
      confirmListeners.forEach(listener => listener({ ...options, resolve }));
    });
  }
};

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  danger: ShieldAlert
};

const TOAST_THEMES = {
  success: {
    border: 'rgba(16, 185, 129, 0.35)',
    glow: '0 8px 25px rgba(16, 185, 129, 0.25)',
    iconColor: '#34d399',
    barColor: 'linear-gradient(90deg, #10b981, #34d399)',
    badgeBg: 'rgba(16, 185, 129, 0.15)'
  },
  error: {
    border: 'rgba(239, 68, 68, 0.35)',
    glow: '0 8px 25px rgba(239, 68, 68, 0.25)',
    iconColor: '#f87171',
    barColor: 'linear-gradient(90deg, #ef4444, #f87171)',
    badgeBg: 'rgba(239, 68, 68, 0.15)'
  },
  warning: {
    border: 'rgba(245, 158, 11, 0.35)',
    glow: '0 8px 25px rgba(245, 158, 11, 0.25)',
    iconColor: '#fbbf24',
    barColor: 'linear-gradient(90deg, #f59e0b, #fbbf24)',
    badgeBg: 'rgba(245, 158, 11, 0.15)'
  },
  info: {
    border: 'rgba(6, 182, 212, 0.35)',
    glow: '0 8px 25px rgba(6, 182, 212, 0.25)',
    iconColor: '#38bdf8',
    barColor: 'linear-gradient(90deg, #06b6d4, #38bdf8)',
    badgeBg: 'rgba(6, 182, 212, 0.15)'
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmModal, setConfirmModal] = useState(null);

  const addToast = useCallback((toastData) => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 6);
    const duration = toastData.duration || 4500;
    const newToast = { id, ...toastData, duration };

    setToasts(prev => [newToast, ...prev].slice(0, 5)); // Keep max 5 visible

    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, []);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const triggerConfirm = useCallback((options) => {
    setConfirmModal({
      title: options.title || 'Confirmation Required',
      message: options.message || 'Are you sure you want to proceed?',
      confirmText: options.confirmText || 'Confirm',
      cancelText: options.cancelText || 'Cancel',
      isDestructive: options.isDestructive !== false,
      resolve: options.resolve
    });
  }, []);

  // Subscribe global toast listeners
  React.useEffect(() => {
    toastListeners.add(addToast);
    confirmListeners.add(triggerConfirm);
    return () => {
      toastListeners.delete(addToast);
      confirmListeners.delete(triggerConfirm);
    };
  }, [addToast, triggerConfirm]);

  const handleConfirmClose = (result) => {
    if (confirmModal?.resolve) {
      confirmModal.resolve(result);
    }
    setConfirmModal(null);
  };

  return (
    <ToastContext.Provider value={{ toast, removeToast }}>
      {children}

      {/* Floating Toast Notification Stack */}
      <div 
        style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          pointerEvents: 'none',
          maxWidth: '420px',
          width: 'calc(100vw - 40px)'
        }}
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const theme = TOAST_THEMES[t.type] || TOAST_THEMES.info;
            const Icon = TOAST_ICONS[t.type] || Info;

            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: -25, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -15, scale: 0.9, transition: { duration: 0.2 } }}
                transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                style={{
                  pointerEvents: 'auto',
                  background: 'rgba(15, 23, 42, 0.94)',
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)',
                  border: `1px solid ${theme.border}`,
                  borderRadius: '12px',
                  boxShadow: `${theme.glow}, 0 20px 25px -5px rgba(0, 0, 0, 0.5)`,
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {/* Status Indicator Icon */}
                <div 
                  style={{
                    background: theme.badgeBg,
                    color: theme.iconColor,
                    padding: '8px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Icon size={18} />
                </div>

                {/* Content */}
                <div style={{ flex: 1, minWidth: 0, paddingTop: '1px' }}>
                  {t.title && (
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'white', marginBottom: '2px' }}>
                      {t.title}
                    </div>
                  )}
                  <div style={{ fontSize: '0.84rem', color: '#e2e8f0', lineHeight: '1.45', wordBreak: 'break-word' }}>
                    {t.message}
                  </div>
                </div>

                {/* Close Button */}
                <button
                  onClick={() => removeToast(t.id)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'rgba(255, 255, 255, 0.4)',
                    cursor: 'pointer',
                    padding: '4px',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'color 0.15s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = 'white'}
                  onMouseLeave={(e) => e.currentTarget.style.color = 'rgba(255, 255, 255, 0.4)'}
                >
                  <X size={15} />
                </button>

                {/* Shrinking Progress Bar */}
                {t.duration > 0 && (
                  <motion.div
                    initial={{ width: '100%' }}
                    animate={{ width: '0%' }}
                    transition={{ duration: t.duration / 1000, ease: 'linear' }}
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      height: '3px',
                      background: theme.barColor
                    }}
                  />
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Glassmorphic Confirmation Modal */}
      <AnimatePresence>
        {confirmModal && (
          <div 
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 999999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.5rem',
              background: 'rgba(0, 0, 0, 0.7)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)'
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
              style={{
                background: 'rgba(15, 23, 42, 0.95)',
                border: confirmModal.isDestructive 
                  ? '1px solid rgba(239, 68, 68, 0.3)' 
                  : '1px solid rgba(99, 102, 241, 0.3)',
                borderRadius: '16px',
                padding: '1.75rem',
                maxWidth: '440px',
                width: '100%',
                boxShadow: confirmModal.isDestructive
                  ? '0 25px 50px -12px rgba(239, 68, 68, 0.25)'
                  : '0 25px 50px -12px rgba(99, 102, 241, 0.25)',
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '1.25rem' }}>
                <div 
                  style={{
                    background: confirmModal.isDestructive 
                      ? 'rgba(239, 68, 68, 0.15)' 
                      : 'rgba(99, 102, 241, 0.15)',
                    color: confirmModal.isDestructive ? '#f87171' : '#818cf8',
                    padding: '10px',
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  {confirmModal.isDestructive ? <AlertTriangle size={24} /> : <HelpCircle size={24} />}
                </div>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0, color: 'white' }}>
                    {confirmModal.title}
                  </h3>
                  <p style={{ color: '#94a3b8', fontSize: '0.9rem', lineHeight: '1.5', margin: '0.4rem 0 0 0' }}>
                    {confirmModal.message}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1.75rem' }}>
                <button
                  className="btn btn-secondary"
                  onClick={() => handleConfirmClose(false)}
                  style={{
                    padding: '0.55rem 1.15rem',
                    fontSize: '0.88rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.1)'
                  }}
                >
                  {confirmModal.cancelText}
                </button>
                <button
                  className="btn"
                  onClick={() => handleConfirmClose(true)}
                  style={{
                    padding: '0.55rem 1.25rem',
                    fontSize: '0.88rem',
                    borderRadius: '8px',
                    fontWeight: 700,
                    background: confirmModal.isDestructive 
                      ? 'linear-gradient(135deg, #ef4444, #dc2626)' 
                      : 'linear-gradient(135deg, #06b6d4, #3b82f6)',
                    color: 'white',
                    border: 'none',
                    boxShadow: confirmModal.isDestructive
                      ? '0 4px 15px rgba(239, 68, 68, 0.4)'
                      : '0 4px 15px rgba(6, 182, 212, 0.4)'
                  }}
                >
                  {confirmModal.confirmText}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    return { toast };
  }
  return context;
}
