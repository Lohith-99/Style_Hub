import React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils/format';

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-2xl' }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        className={cn(
          'relative max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-2xl',
          maxWidth
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#EFECE6] pb-3">
          <div>
            <h3 className="text-xl font-semibold text-[#18181B]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-[#71717A]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#71717A] hover:bg-[#EFECE6] hover:text-[#18181B] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-lg bg-[#EFECE6]', className)} />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6D0C4] bg-[#FAF8F5]/70 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 rounded-full bg-[#EFECE6] p-3 text-[#71717A]">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h4 className="text-base font-semibold text-[#18181B]">{title}</h4>
      {description && <p className="mt-1 max-w-md text-sm text-[#71717A]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
