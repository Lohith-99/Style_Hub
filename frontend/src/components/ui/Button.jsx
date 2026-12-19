import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/utils/format';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-[#18181B] text-[#FAF8F5] hover:bg-[#27272A] shadow-sm',
        gold: 'bg-[#C5A059] text-[#18181B] hover:bg-[#b58e45] font-semibold shadow-sm',
        outline: 'border border-[#D6D0C4] bg-white text-[#18181B] hover:bg-[#EFECE6]',
        secondary: 'bg-[#EFECE6] text-[#18181B] hover:bg-[#E4DFD5]',
        ghost: 'text-[#18181B] hover:bg-[#EFECE6]',
        destructive: 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]'
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-lg px-6 text-base',
        icon: 'h-9 w-9'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
);

export function Button({ className, variant, size, ...props }) {
  return <button className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}
