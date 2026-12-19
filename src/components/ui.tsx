import React from 'react';
import { X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  };
  const variants = {
    primary: 'bg-black text-white hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200',
    secondary: 'bg-neutral-100 text-black hover:bg-neutral-200 dark:bg-neutral-800 dark:text-white dark:hover:bg-neutral-700',
    outline: 'border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 text-black dark:text-white hover:bg-neutral-50 dark:hover:bg-neutral-900',
    ghost: 'text-[#555555] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900',
    danger: 'bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-700',
  };

  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
};

interface FieldProps {
  label: string;
  children: React.ReactNode;
  hint?: string;
  className?: string;
}

export const Field: React.FC<FieldProps> = ({ label, children, hint, className = '' }) => (
  <label className={`block space-y-1.5 ${className}`}>
    <span className="block text-xs font-medium text-[#555555] dark:text-neutral-400">{label}</span>
    {children}
    {hint ? <span className="block text-[11px] text-[#777777] dark:text-neutral-500">{hint}</span> : null}
  </label>
);

export const inputClass =
  'w-full rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-black dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-black dark:focus:border-white transition-colors';

interface StatusLabelProps {
  status: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({ status }) => {
  const s = status.toLowerCase();
  let color = 'text-[#555555] dark:text-neutral-400';
  if (s === 'paid' || s === 'active' || s === 'received' || s === 'converted' || s === 'accepted' || s === 'applied') {
    color = 'text-emerald-700 dark:text-emerald-400';
  } else if (s === 'partially paid' || s === 'ordered' || s === 'low stock' || s === 'open' || s === 'invited') {
    color = 'text-amber-700 dark:text-amber-400';
  } else if (s === 'overdue' || s === 'unpaid' || s === 'out of stock' || s === 'cancelled' || s === 'declined' || s === 'returned') {
    color = 'text-red-700 dark:text-red-400';
  }
  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{status}</span>;
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
}) => {
  if (!open) return null;
  const maxW = {
    md: 'max-w-md',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    '2xl': 'max-w-6xl',
  }[size];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`relative w-full ${maxW} max-h-[92vh] flex flex-col rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] text-black dark:text-white`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 px-5 py-4 shrink-0">
          <div>
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-[#777777] dark:text-neutral-400">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded-md p-1.5 text-[#777777] hover:bg-neutral-100 hover:text-black dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D4D4D4] dark:border-neutral-800 px-6 py-14 text-center">
    <h3 className="text-sm font-semibold text-black dark:text-white">{title}</h3>
    <p className="mt-1 max-w-md text-xs text-[#777777] dark:text-neutral-400">{description}</p>
    {actionLabel && onAction ? (
      <div className="mt-4">
        <Button onClick={onAction} size="sm">
          {actionLabel}
        </Button>
      </div>
    ) : null}
  </div>
);

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}) => (
  <Modal open={open} onClose={onCancel} title={title} size="md">
    <p className="text-sm text-[#555555] dark:text-neutral-300">{message}</p>
    <div className="mt-6 flex items-center justify-end gap-2">
      <Button variant="outline" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="danger" onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);
