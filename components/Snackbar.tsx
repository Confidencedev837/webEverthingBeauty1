import React, { createContext, useContext, useState, useCallback, useRef, useEffect, ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { humanizeError } from '../services/errorFormatter';

export type SnackbarType = 'success' | 'error' | 'info' | 'warning';

export interface SnackbarOptions {
    /** Keep the snackbar on screen until it is dismissed or replaced (no auto-dismiss timer). */
    persistent?: boolean;
    /** Stable key: showing a snackbar with the same key replaces the previous one instead of stacking. */
    key?: string;
}

interface SnackbarMessage {
    id: string;
    key?: string;
    message: string;
    type: SnackbarType;
    persistent: boolean;
}

interface SnackbarContextType {
    showSnackbar: (message: string, type: SnackbarType, options?: SnackbarOptions) => void;
    dismissSnackbar: (key: string) => void;
}

const SnackbarContext = createContext<SnackbarContextType | undefined>(undefined);

export const useSnackbar = () => {
    const context = useContext(SnackbarContext);
    if (!context) {
        throw new Error('useSnackbar must be used within a SnackbarProvider');
    }
    return context;
};

interface SnackbarProviderProps {
    children: ReactNode;
}

const AUTO_DISMISS_MS = 4000;

export const SnackbarProvider: React.FC<SnackbarProviderProps> = ({ children }) => {
    const [snackbars, setSnackbars] = useState<SnackbarMessage[]>([]);
    const counterRef = useRef(0);
    const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

    const clearTimer = useCallback((id: string) => {
        const timer = timersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
        }
    }, []);

    const removeSnackbar = useCallback((id: string) => {
        clearTimer(id);
        setSnackbars((prev) => prev.filter((snackbar) => snackbar.id !== id));
    }, [clearTimer]);

    const dismissSnackbar = useCallback((key: string) => {
        setSnackbars((prev) => {
            prev.filter((s) => s.key === key).forEach((s) => clearTimer(s.id));
            return prev.filter((s) => s.key !== key);
        });
    }, [clearTimer]);

    const showSnackbar = useCallback((rawMessage: string, type: SnackbarType, options?: SnackbarOptions) => {
        // Automatically humanize error messages (and scrub accidental technical strings on any severity)
        const message =
            type === 'error'
                ? humanizeError(rawMessage)
                : /(cannot read propert|typeerror|referenceerror|syntaxerror|pgrst\d*|postgrest|supabase|stack trace)/i.test(rawMessage || '')
                    ? humanizeError(rawMessage)
                    : rawMessage;
        // Counter-based ids so two snackbars fired in the same millisecond never collide
        counterRef.current += 1;
        const id = `snackbar-${Date.now()}-${counterRef.current}`;
        const persistent = Boolean(options?.persistent);
        const key = options?.key;

        setSnackbars((prev) => {
            const kept = key
                ? prev.filter((s) => {
                    if (s.key === key) {
                        clearTimer(s.id);
                        return false;
                    }
                    return true;
                })
                : prev;
            return [...kept, { id, key, message, type, persistent }];
        });

        if (!persistent) {
            const timer = setTimeout(() => {
                timersRef.current.delete(id);
                setSnackbars((prev) => prev.filter((snackbar) => snackbar.id !== id));
            }, AUTO_DISMISS_MS);
            timersRef.current.set(id, timer);
        }
    }, [clearTimer]);

    useEffect(() => {
        const timers = timersRef.current;
        return () => {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, []);

    return (
        <SnackbarContext.Provider value={{ showSnackbar, dismissSnackbar }}>
            {children}
            {/* Full-width on phones (never clipped off-screen), always above all modals/sheets/drawers */}
            <div
                className="fixed left-4 right-4 sm:left-auto sm:right-6 bottom-24 sm:bottom-6 z-[9999] flex flex-col gap-3 pointer-events-none sm:max-w-md"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            >
                <AnimatePresence>
                    {snackbars.map((snackbar) => (
                        <SnackbarItem key={snackbar.id} snackbar={snackbar} onClose={() => removeSnackbar(snackbar.id)} />
                    ))}
                </AnimatePresence>
            </div>
        </SnackbarContext.Provider>
    );
};

const SnackbarItem: React.FC<{ snackbar: SnackbarMessage; onClose: () => void }> = ({ snackbar, onClose }) => {
    const getStyles = (type: SnackbarType) => {
        switch (type) {
            case 'success':
                return 'bg-[#2ECC71] text-white shadow-[#2ECC71]/30'; // Bright Green
            case 'error':
                return 'bg-[#FF3B30] text-white shadow-[#FF3B30]/30'; // Bright Red
            case 'info':
                // Info: brand violet to green
                return 'bg-gradient-to-r from-brand-interactive to-[#2ECC71] text-white shadow-brand-interactive/30';
            case 'warning':
                return 'bg-[#FFCC00] text-black shadow-[#FFCC00]/30';
            default:
                return 'bg-[#1A1A1A] text-white';
        }
    };

    const getIcon = (type: SnackbarType) => {
        switch (type) {
            case 'success': return <CheckCircle className="w-5 h-5 shrink-0" />;
            case 'error': return <AlertCircle className="w-5 h-5 shrink-0" />;
            case 'info': return <Info className="w-5 h-5 shrink-0" />;
            case 'warning': return <AlertTriangle className="w-5 h-5 shrink-0" />;
        }
    };

    return (
        <motion.div
            role={snackbar.type === 'error' ? 'alert' : 'status'}
            aria-live={snackbar.type === 'error' ? 'assertive' : 'polite'}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className={`pointer-events-auto w-full p-4 rounded-2xl shadow-xl backdrop-blur-md flex items-start justify-between gap-3 ${getStyles(snackbar.type)}`}
        >
            <div className="flex items-start gap-3 min-w-0">
                {getIcon(snackbar.type)}
                <span className="font-bold text-sm leading-snug break-words">{snackbar.message}</span>
            </div>
            <button
                type="button"
                onClick={onClose}
                aria-label="Dismiss message"
                className="p-1 hover:bg-black/10 rounded-xl transition-colors shrink-0 cursor-pointer"
            >
                <X className="w-4 h-4" />
            </button>
        </motion.div>
    );
};

export default SnackbarProvider;
