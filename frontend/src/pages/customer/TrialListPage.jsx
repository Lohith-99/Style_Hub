import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Shirt, Trash2, Sparkles, Clock, CheckCircle2, DoorOpen } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTrials } from '@/context/TrialContext';
import { useToast } from '@/context/ToastContext';
import { getApiErrorMessage } from '@/services/api';
import { formatCurrency, formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/FormControls';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/Modal';

export function TrialListPage() {
  const { user } = useAuth();
  const { trialList, bookings, removeFromTrialList, submitTrialRequest } = useTrials();
  const toast = useToast();

  const [customerName, setCustomerName] = useState(user?.customer?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(user?.customer?.phone || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const items = trialList?.items || [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await submitTrialRequest({
        customerName: customerName || user?.customer?.fullName,
        customerPhone: customerPhone || user?.customer?.phone,
        notes
      });
      setNotes('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not submit trial request'));
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = (status) => {
    if (status === 'REQUESTED') return <Badge variant="warning">Requested — Waiting for Stylist</Badge>;
    if (status === 'ASSIGNED') return <Badge variant="gold">Trial Room Allocated</Badge>;
    if (status === 'IN_TRIAL') return <Badge variant="success">In Fitting Suite</Badge>;
    if (status === 'COMPLETED') return <Badge variant="secondary">Completed</Badge>;
    return <Badge variant="danger">{status}</Badge>;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      <div className="border-b border-[#E5E0D5] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8A6824]">
          Bespoke Fitting Experience
        </p>
        <h1 className="mt-1 font-display text-4xl font-semibold">In-Store Trial List &amp; Queue</h1>
        <p className="mt-1 text-sm text-[#71717A]">
          Queue outfits to try in our boutique suites. Trial requests notify our stylists in real time without deducting sellable inventory.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Active Trial List */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-2xl font-semibold">Selected Outfits ({items.length})</h2>
          {items.length === 0 ? (
            <EmptyState
              icon={Shirt}
              title="Your trial list is empty"
              description="Browse the boutique catalog, select your size & colour, and tap Add to Trial List."
              action={
                <Link to="/catalog">
                  <Button variant="gold">Browse Garments</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex items-center gap-4 p-4">
                    <img
                      src={item.product?.images?.[0]?.url || 'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=300&q=80'}
                      alt={item.product?.name}
                      className="h-20 w-16 rounded-lg object-cover bg-[#EFECE6]"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-[#71717A]">{item.product?.brand?.name}</p>
                      <h4 className="truncate font-semibold">{item.product?.name}</h4>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">Size: {item.variant?.size}</Badge>
                        <Badge variant="outline">Colour: {item.variant?.color}</Badge>
                        <span className="font-semibold tabular-nums">{formatCurrency(item.variant?.price)}</span>
                      </div>
                      {item.notes && <p className="mt-1 text-xs italic text-[#71717A]">&ldquo;{item.notes}&rdquo;</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromTrialList(item.id)}
                      className="rounded-lg p-2 text-[#71717A] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      title="Remove from trial list"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Submit Trial Request Form */}
        <div className="lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Request a Trial Room</CardTitle>
              <CardDescription>
                A StyleHub stylist will prepare your garments and assign an open trial suite.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                {!user?.customer && (
                  <>
                    <div>
                      <Label>Your Name</Label>
                      <Input
                        required
                        placeholder="e.g. Aarav Mehta"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>Mobile Number</Label>
                      <Input
                        required
                        placeholder="+91 9876543210"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                  </>
                )}

                <div>
                  <Label>Stylist Notes</Label>
                  <Textarea
                    placeholder="Preferred arrival time or fitting preferences..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1"
                  />
                </div>

                <Button
                  type="submit"
                  variant="gold"
                  className="w-full"
                  disabled={items.length === 0 || submitting}
                >
                  <Sparkles className="h-4 w-4" />
                  {submitting ? 'Sending Request...' : 'Submit Trial Room Request'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Live Trial Bookings Status */}
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-semibold">Your Trial Status Tracker</h2>
        {bookings.length === 0 ? (
          <p className="text-sm text-[#71717A]">No submitted trial requests yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {bookings.map((b) => (
              <Card key={b.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold">{b.bookingCode}</span>
                    {statusBadge(b.status)}
                  </div>

                  {b.trialRoom && (
                    <div className="flex items-center gap-2 rounded-lg bg-[#C5A059]/15 px-3 py-2 text-sm font-medium text-[#18181B]">
                      <DoorOpen className="h-4 w-4 text-[#8A6824]" />
                      <span>
                        Assigned: <strong>{b.trialRoom.name}</strong> ({b.trialRoom.floorSection})
                      </span>
                    </div>
                  )}

                  {b.assignedStaff && (
                    <p className="text-xs text-[#52525B]">
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
                      Stylist: {b.assignedStaff.fullName}
                    </p>
                  )}

                  <div className="space-y-1 border-t border-[#EFECE6] pt-2 text-xs text-[#52525B]">
                    {(b.trialList?.items || []).map((ti) => (
                      <div key={ti.id} className="flex justify-between">
                        <span>{ti.product?.name}</span>
                        <span>{ti.variant?.size} / {ti.variant?.color}</span>
                      </div>
                    ))}
                  </div>

                  <p className="flex items-center gap-1 text-[11px] text-[#71717A]">
                    <Clock className="h-3 w-3" /> Requested {formatDateTime(b.requestedAt)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
