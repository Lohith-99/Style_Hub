import React from 'react';
import { cn } from '@/utils/format';

export function Card({ className, ...props }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[#E5E0D5] bg-white text-[#18181B] shadow-[0_1px_3px_rgba(24,24,27,0.04)]',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }) {
  return <div className={cn('flex flex-col space-y-1.5 p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }) {
  return <h3 className={cn('text-lg font-semibold leading-tight tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }) {
  return <p className={cn('text-sm text-[#71717A]', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}
