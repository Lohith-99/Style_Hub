import React from 'react';
import { cn } from '@/utils/format';

const VARIANT_CLASSES = {
  default: 'bg-[#18181B] text-[#FAF8F5]',
  gold: 'bg-[#C5A059]/20 text-[#8A6824] border border-[#C5A059]/40',
  secondary: 'bg-[#EFECE6] text-[#3F3F46]',
  success: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border border-amber-200',
  danger: 'bg-red-50 text-red-800 border border-red-200',
  outline: 'border border-[#D6D0C4] text-[#52525B]'
};

export function Badge({ variant = 'default', className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.default,
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
