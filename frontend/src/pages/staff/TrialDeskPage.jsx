import React, { useCallback, useEffect, useState } from 'react';
import { DoorOpen, Sparkles, CheckCircle2, Play, XCircle } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { getSocket } from '@/services/socket';
import { useToast } from '@/context/ToastContext';
import { formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/FormControls';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

export function TrialDeskPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedRoomByBooking, setSelectedRoomByBooking] = useState({});

  const loadData = useCallback(async () => {
    const [rRes, bRes] = await Promise.all([api.get('/trials/rooms'), api.get('/trials/bookings')]);
    setRooms(rRes.data.data || []);
    setBookings(bRes.data.data || []);
  }, []);

  useEffect(() => {
    loadData();
    const socket = getSocket();
    const refresh = () => loadData();
    socket.on('trial:new-request', refresh);
    socket.on('trial:updated', refresh);
    return () => {
      socket.off('trial:new-request', refresh);
      socket.off('trial:updated', refresh);
    };
  }, [loadData]);

  const handleAssignRoom = async (bookingId) => {
    const trialRoomId = selectedRoomByBooking[bookingId] || rooms.find((r) => r.status === 'AVAILABLE')?.id;
    if (!trialRoomId) {
      toast.error('Select an available trial room');
      return;
    }
    try {
      await api.post(`/trials/bookings/${bookingId}/assign`, { trialRoomId });
      toast.success('Trial room allocated & customer notified!');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleStatusChange = async (bookingId, status) => {
    try {
      await api.patch(`/trials/bookings/${bookingId}/status`, { status });
      toast.success(`Trial marked ${status}`);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Trial Room &amp; Fitting Desk</h1>
        <p className="text-sm text-[#71717A]">
          Real-time customer trial queue — allocating trial rooms never deducts sellable inventory
        </p>
      </div>

      {/* Fitting Rooms */}
      <div className="grid gap-4 sm:grid-cols-3">
        {rooms.map((room) => (
          <Card key={room.id}>
            <CardContent className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-[#FAF8F5] p-2.5 text-[#C5A059]">
                  <DoorOpen className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-semibold">{room.name}</p>
                  <p className="text-xs text-[#71717A]">{room.roomNumber} • {room.floorSection}</p>
                </div>
              </div>
              <Badge variant={room.status === 'AVAILABLE' ? 'success' : 'warning'}>{room.status}</Badge>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Active Queue */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#C5A059]" /> Live Customer Trial Requests
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {bookings.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#71717A]">No trial bookings yet.</p>
          ) : (
            bookings.map((b) => (
              <div key={b.id} className="rounded-xl border border-[#E5E0D5] bg-[#FAF8F5]/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold">{b.bookingCode}</span>
                      <span className="font-semibold">{b.customerName}</span>
                      <span className="text-xs text-[#71717A]">({b.customerPhone})</span>
                    </div>
                    <p className="text-xs text-[#71717A]">Requested: {formatDateTime(b.requestedAt)}</p>
                  </div>
                  <Badge
                    variant={
                      b.status === 'REQUESTED'
                        ? 'warning'
                        : b.status === 'ASSIGNED'
                        ? 'gold'
                        : b.status === 'IN_TRIAL'
                        ? 'success'
                        : 'secondary'
                    }
                  >
                    {b.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(b.trialList?.items || []).map((item) => (
                    <span
                      key={item.id}
                      className="rounded-lg border border-[#E5E0D5] bg-white px-2.5 py-1 text-xs"
                    >
                      {item.product?.name} — <strong>{item.variant?.size}/{item.variant?.color}</strong>
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E0D5]">
                  {b.trialRoom ? (
                    <span className="text-xs font-semibold text-[#18181B]">
                      Suite: {b.trialRoom.name}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Select
                        value={selectedRoomByBooking[b.id] || ''}
                        onChange={(e) =>
                          setSelectedRoomByBooking((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        className="h-8 w-52 text-xs"
                      >
                        <option value="">Choose Trial Room...</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.status})
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" variant="gold" onClick={() => handleAssignRoom(b.id)}>
                        Allocate Suite
                      </Button>
                    </div>
                  )}

                  <div className="flex gap-2">
                    {b.status === 'ASSIGNED' && (
                      <Button size="sm" onClick={() => handleStatusChange(b.id, 'IN_TRIAL')}>
                        <Play className="h-3.5 w-3.5" /> Start Trial
                      </Button>
                    )}
                    {['ASSIGNED', 'IN_TRIAL'].includes(b.status) && (
                      <Button size="sm" variant="outline" onClick={() => handleStatusChange(b.id, 'COMPLETED')}>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Complete
                      </Button>
                    )}
                    {['REQUESTED', 'ASSIGNED'].includes(b.status) && (
                      <Button size="sm" variant="ghost" onClick={() => handleStatusChange(b.id, 'CANCELLED')}>
                        <XCircle className="h-3.5 w-3.5 text-red-600" /> Cancel
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
