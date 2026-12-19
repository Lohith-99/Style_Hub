import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QrCode, CheckCircle2, ArrowRight, AlertCircle } from 'lucide-react';
import api, { getApiErrorMessage, setStoreSessionToken } from '@/services/api';
import { getSocket } from '@/services/socket';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';

export function StoreVisitPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState('verifying');
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setError('No store QR token found in URL.');
      return;
    }

    api
      .post('/trials/store-session', { storeQrToken: token })
      .then((res) => {
        const sess = res.data.data;
        setStoreSessionToken(sess.sessionToken);
        getSocket().emit('join-store-session', sess.sessionToken);
        setSession(sess);
        setStatus('ready');
      })
      .catch((err) => {
        setStatus('error');
        setError(getApiErrorMessage(err, 'Store QR code could not be verified'));
      });
  }, [token]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center">
      <Card className="w-full">
        <CardContent className="p-8 space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#C5A059]/20 text-[#8A6824]">
            <QrCode className="h-7 w-7" />
          </div>

          {status === 'verifying' && (
            <>
              <h1 className="font-display text-3xl font-semibold">Connecting to Boutique...</h1>
              <p className="text-sm text-[#71717A]">Starting your live in-store StyleHub browsing session.</p>
            </>
          )}

          {status === 'ready' && (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> In-Store QR Session Active
              </div>
              <h1 className="font-display text-3xl font-semibold">Welcome Inside StyleHub</h1>
              <p className="text-sm text-[#52525B]">
                Your browsing session is active for 6 hours. Check live shelf stock, build your Trial List, and request a fitting suite directly from your phone.
              </p>
              <p className="font-mono text-xs text-[#71717A]">
                Session Ref: {session?.sessionToken?.slice(0, 14)}...
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link to="/catalog">
                  <Button variant="gold">
                    Browse Store Racks <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/trial-list">
                  <Button variant="outline">View Trial List</Button>
                </Link>
              </div>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                <AlertCircle className="h-4 w-4" /> Invalid QR Code
              </div>
              <h1 className="font-display text-2xl font-semibold">Unable to Verify Store QR</h1>
              <p className="text-sm text-[#71717A]">{error}</p>
              <Link to="/catalog">
                <Button>Continue to Catalog</Button>
              </Link>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
