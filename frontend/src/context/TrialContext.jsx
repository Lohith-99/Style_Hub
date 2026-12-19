import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { getApiErrorMessage, setStoreSessionToken } from '@/services/api';
import { getSocket } from '@/services/socket';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const TrialContext = createContext(null);

export function TrialProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [trialList, setTrialList] = useState({ items: [] });
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchMyTrials = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/trials/my-list');
      setTrialList(res.data.data?.activeList || { items: [] });
      setBookings(res.data.data?.bookings || []);
    } catch (_err) {
      // Silent for unauthenticated anonymous browsing before session starts
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMyTrials();
  }, [fetchMyTrials, user?.id]);

  useEffect(() => {
    const socket = getSocket();
    const handleUpdate = (updatedBooking) => {
      setBookings((prev) => {
        const idx = prev.findIndex((b) => b.id === updatedBooking.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updatedBooking };
          return copy;
        }
        return [updatedBooking, ...prev];
      });
      toast.info(
        `Trial update: ${updatedBooking.bookingCode} is now ${updatedBooking.status}${
          updatedBooking.trialRoom ? ` (${updatedBooking.trialRoom.name})` : ''
        }`
      );
    };

    socket.on('trial:updated', handleUpdate);
    return () => {
      socket.off('trial:updated', handleUpdate);
    };
  }, [toast]);

  const addToTrialList = async ({ productId, variantId, notes }) => {
    try {
      const res = await api.post('/trials/list/items', { productId, variantId, notes });
      if (res.data.data?.sessionToken) {
        setStoreSessionToken(res.data.data.sessionToken);
        getSocket().emit('join-store-session', res.data.data.sessionToken);
      }
      setTrialList(res.data.data?.trialList || { items: [] });
      toast.success('Added to your in-store trial list!');
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add item to trial list'));
      return false;
    }
  };

  const removeFromTrialList = async (itemId) => {
    try {
      const res = await api.delete(`/trials/list/items/${itemId}`);
      setTrialList(res.data.data || { items: [] });
      toast.info('Removed from trial list');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to remove item'));
    }
  };

  const submitTrialRequest = async ({ customerName, customerPhone, notes }) => {
    const res = await api.post('/trials/submit', { customerName, customerPhone, notes });
    const booking = res.data.data;
    getSocket().emit('join-trial-booking', booking.id);
    setTrialList({ items: [] });
    setBookings((prev) => [booking, ...prev]);
    toast.success('Trial room request sent to our stylists!');
    return booking;
  };

  return (
    <TrialContext.Provider
      value={{
        trialList,
        bookings,
        loading,
        itemCount: trialList?.items?.length || 0,
        fetchMyTrials,
        addToTrialList,
        removeFromTrialList,
        submitTrialRequest
      }}
    >
      {children}
    </TrialContext.Provider>
  );
}

export function useTrials() {
  const ctx = useContext(TrialContext);
  if (!ctx) throw new Error('useTrials must be used within TrialProvider');
  return ctx;
}
