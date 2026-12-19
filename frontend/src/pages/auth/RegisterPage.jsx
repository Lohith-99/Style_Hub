import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { getApiErrorMessage } from '@/services/api';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email required'),
  phone: z.string().min(10, 'Valid 10-digit phone number required'),
  password: z.string().min(8, 'Minimum 8 characters'),
  gender: z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']).optional(),
  marketingOptIn: z.boolean().default(false)
});

export function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { gender: 'UNISEX', marketingOptIn: false }
  });

  const onSubmit = async (values) => {
    try {
      await registerAccount(values);
      toast.success('Welcome to StyleHub! Your Silver Membership card is ready.');
      navigate('/loyalty', { replace: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Registration failed'));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-[#C5A059]" />
            <span className="font-display text-3xl font-bold text-[#18181B]">StyleHub</span>
          </Link>
          <p className="mt-1 text-sm text-[#71717A]">Create your free membership &amp; in-store trial profile</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create Customer Account</CardTitle>
            <CardDescription>Auto-enrolls you into Silver Membership with instant digital QR card.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="fullName">Full Name</Label>
                <Input id="fullName" placeholder="Aarav Mehta" className="mt-1" {...register('fullName')} />
                {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="phone">Phone (WhatsApp)</Label>
                  <Input id="phone" placeholder="+91 9876543210" className="mt-1" {...register('phone')} />
                  {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>}
                </div>
                <div>
                  <Label htmlFor="gender">Style Preference</Label>
                  <Select id="gender" className="mt-1" {...register('gender')}>
                    <option value="UNISEX">All Styles</option>
                    <option value="MEN">Men&apos;s Wear</option>
                    <option value="WOMEN">Women&apos;s Wear</option>
                    <option value="KIDS">Kids&apos; Wear</option>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input id="email" type="email" placeholder="aarav@example.com" className="mt-1" {...register('email')} />
                {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" placeholder="Minimum 8 characters" className="mt-1" {...register('password')} />
                {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-[#E5E0D5] bg-[#FAF8F5] p-3 text-xs text-[#52525B] cursor-pointer">
                <input type="checkbox" className="mt-0.5 rounded" {...register('marketingOptIn')} />
                <span>
                  I consent to receive StyleHub new collection previews, birthday rewards, and in-store offers via WhatsApp. (You can opt out anytime by replying STOP.)
                </span>
              </label>

              <Button type="submit" variant="gold" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Creating Membership...' : 'Create Free Membership'}
              </Button>
            </form>

            <p className="mt-5 text-center text-sm text-[#71717A]">
              Already a member?{' '}
              <Link to="/login" className="font-semibold text-[#18181B] underline decoration-[#C5A059] underline-offset-4">
                Sign In
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
