import React from 'react';
import { X } from 'lucide-react';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  subtle?: boolean;
  interactive?: boolean;
}

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ elevated = false, subtle = false, interactive = false, className = '', children, ...rest }, ref) => {
    const baseClass = elevated
      ? 'glass-panel-elevated'
      : subtle
        ? 'glass-panel-subtle'
        : 'glass-panel';
    const hoverClass = interactive ? 'glass-interactive cursor-pointer' : '';
    return (
      <div ref={ref} className={`${baseClass} ${hoverClass} ${className}`.trim()} {...rest}>
        {children}
      </div>
    );
  }
);

GlassCard.displayName = 'GlassCard';

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'subtle' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'subtle',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs rounded-[12px] gap-1.5',
    md: 'px-4 py-2 text-sm rounded-[14px] gap-2',
    lg: 'px-5 py-2.5 text-sm rounded-[16px] gap-2',
  }[size];

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--accent-primary)',
          color: 'var(--accent-primary-ink)',
          border: '1px solid transparent',
          boxShadow: '0 8px 20px -6px var(--accent-ring)',
        }
      : variant === 'danger'
        ? {
            backgroundColor: 'var(--semantic-danger-soft)',
            color: 'var(--semantic-danger)',
            border: '1px solid transparent',
          }
        : variant === 'ghost'
          ? {
              backgroundColor: 'transparent',
              color: 'var(--ink-secondary)',
              border: '1px solid transparent',
            }
          : {
              backgroundColor: 'var(--glass-surface-subtle)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--glass-border)',
            };

  return (
    <button
      style={variantStyle}
      className={`inline-flex items-center justify-center font-medium transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${sizeClasses} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}

export const GlassModal: React.FC<GlassModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}) => {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 14, 12, 0.32)', backdropFilter: 'blur(8px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`glass-panel-elevated w-full ${maxWidth} p-6 max-h-[88vh] overflow-y-auto`}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs mt-1" style={{ color: 'var(--ink-secondary)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-1.5 rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              color: 'var(--ink-secondary)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const SubjectPill: React.FC<{
  name: string;
  color: string;
  shortCode?: string;
  size?: 'xs' | 'sm';
}> = ({ name, color, shortCode, size = 'xs' }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full font-medium ${
      size === 'xs' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
    }`}
    style={{
      backgroundColor: `${color}1F`,
      color,
      border: `1px solid ${color}33`,
    }}
  >
    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
    <span>{shortCode ? `${shortCode} · ${name}` : name}</span>
  </span>
);
