import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Sparkles, Lock, Mail } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { getApiErrorMessage } from '@/services/api';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/FormControls';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

export function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname;

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    try {
      const loggedUser = await login(values);
      toast.success(`Welcome back, ${loggedUser.customer?.fullName || loggedUser.employee?.fullName || loggedUser.email}`);
      if (from) {
        navigate(from, { replace: true });
      } else if (loggedUser.role === 'ADMIN' || loggedUser.role === 'STAFF') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid credentials'));
    }
  };

  const fillDemo = (email, password) => {
    setValue('email', email);
    setValue('password', password);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-[#C5A059]" />
            <span className="font-display text-3xl font-bold text-[#18181B]">StyleHub</span>
          </Link>
          <p className="mt-1 text-sm text-[#71717A]">Sign in to your boutique account or staff console</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Sign In</CardTitle>
            <CardDescription>Access your trial lists, loyalty rewards, or retail POS workspace.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="email">Email Address</Label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-[#A1A1AA]" />
                  <Input id="email" type="email" placeholder="you@stylehub.store" className="pl-9" {...register('email')} />
                </div>
                {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-[#A1A1AA]" />
                  <Input id="password" type="password" placeholder="••••••••" className="pl-9" {...register('password')} />
                </div>
                {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
              </div>

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>

            {import.meta.env.DEV && (
              <div className="mt-6 rounded-xl border border-[#E5E0D5] bg-[#FAF8F5] p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Development Seed Credentials
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fillDemo('admin@stylehub.store', 'Admin@123456')}
                  >
                    Admin
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fillDemo('staff@stylehub.store', 'Staff@123456')}
                  >
                    Staff / POS
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fillDemo('customer@stylehub.store', 'Customer@123456')}
                  >
                    Customer
                  </Button>
                </div>
              </div>
            )}

            <p className="mt-5 text-center text-sm text-[#71717A]">
              New to StyleHub?{' '}
              <Link to="/register" className="font-semibold text-[#18181B] underline decoration-[#C5A059] underline-offset-4">
                Join StyleHub Membership
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
