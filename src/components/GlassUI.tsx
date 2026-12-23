import React from 'react';
import gsap from 'gsap';
import { X } from 'lucide-react';

export type GlassRefractPreset = boolean | 'card' | 'bar' | 'dock' | 'pill';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export function usePointerSpecular(enabled: boolean) {
  const rafRef = React.useRef<number | null>(null);
  const posRef = React.useRef<{ x: number; y: number } | null>(null);
  const rectRef = React.useRef<DOMRect | null>(null);

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onPointerEnter = React.useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!enabled || prefersReducedMotion()) return;
    rectRef.current = e.currentTarget.getBoundingClientRect();
  }, [enabled]);

  const onPointerLeave = React.useCallback(() => {
    rectRef.current = null;
    posRef.current = null;
  }, []);

  const onPointerMove = React.useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!enabled || prefersReducedMotion()) return;
    const el = e.currentTarget;
    const rect = rectRef.current ?? el.getBoundingClientRect();
    rectRef.current = rect;
    if (rect.width <= 0 || rect.height <= 0) return;

    posRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const pos = posRef.current;
      if (!pos) return;
      el.style.setProperty('--glass-mx', `${pos.x.toFixed(1)}px`);
      el.style.setProperty('--glass-my', `${pos.y.toFixed(1)}px`);
    });
  }, [enabled]);

  return { onPointerEnter, onPointerMove, onPointerLeave };
}

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  subtle?: boolean;
  interactive?: boolean;
  refract?: GlassRefractPreset;
  specular?: boolean;
}

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  (
    {
      elevated = false,
      subtle = false,
      interactive = false,
      refract = false,
      specular,
      className = '',
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      children,
      ...rest
    },
    ref
  ) => {
    const refractClass =
      refract === 'bar'
        ? 'glass-refract-bar'
        : refract === 'dock'
          ? 'glass-refract-dock'
          : refract === 'pill'
            ? 'glass-refract-pill'
            : refract === true || refract === 'card'
              ? 'glass-refract'
              : elevated
                ? 'glass-panel-elevated'
                : subtle
                  ? 'glass-panel-subtle'
                  : 'glass-panel';

    const hoverClass = interactive ? 'glass-interactive cursor-pointer' : '';
    const trackSpecular = specular ?? Boolean(interactive || elevated || refract);
    const specularClass = trackSpecular && !interactive ? 'glass-specular-track' : '';
    const {
      onPointerEnter: handleSpecularEnter,
      onPointerMove: handleSpecularMove,
      onPointerLeave: handleSpecularLeave,
    } = usePointerSpecular(trackSpecular);

    const mergedPointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
      handleSpecularEnter(e);
      onPointerEnter?.(e);
    };

    const mergedPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      handleSpecularMove(e);
      onPointerMove?.(e);
    };

    const mergedPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
      handleSpecularLeave();
      onPointerLeave?.(e);
    };

    return (
      <div
        ref={ref}
        onPointerEnter={trackSpecular ? mergedPointerEnter : onPointerEnter}
        onPointerMove={trackSpecular ? mergedPointerMove : onPointerMove}
        onPointerLeave={trackSpecular ? mergedPointerLeave : onPointerLeave}
        className={`${refractClass} ${hoverClass} ${specularClass} ${className}`.trim()}
        {...rest}
      >
        {children}
      </div>
    );
  }
);

GlassCard.displayName = 'GlassCard';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'subtle' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  refract?: boolean;
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'subtle',
  size = 'md',
  refract = false,
  className = '',
  children,
  ...rest
}) => {
  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs rounded-[12px] gap-1.5',
    md: 'px-4 py-2 text-sm rounded-[14px] gap-2',
    lg: 'px-5 py-2.5 text-sm rounded-[16px] gap-2',
  }[size];

  const variantClass = {
    primary: 'glass-btn-primary',
    danger: 'glass-btn-danger',
    ghost: 'glass-btn-ghost',
    subtle: 'glass-btn-subtle',
  }[variant];

  const refractClass = refract ? 'glass-refract-pill' : '';

  return (
    <button
      className={`glass-btn ${variantClass} ${refractClass} inline-flex items-center justify-center font-medium disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${sizeClasses} ${className}`.trim()}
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
  const [rendered, setRendered] = React.useState(open);
  const {
    onPointerEnter: handleSpecularEnter,
    onPointerMove: handleSpecularMove,
    onPointerLeave: handleSpecularLeave,
  } = usePointerSpecular(true);

  React.useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    if (!rendered) return;
    if (prefersReducedMotion()) {
      setRendered(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open && !rendered) return null;

  const isClosing = !open && rendered;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isClosing
          ? 'glass-modal-backdrop--closing pointer-events-none'
          : 'glass-modal-backdrop--open'
      }`}
      aria-hidden={isClosing || undefined}
      style={{
        backgroundColor: 'rgba(14, 13, 12, 0.34)',
        backdropFilter: 'blur(12px) saturate(140%)',
        WebkitBackdropFilter: 'blur(12px) saturate(140%)',
      }}
      onMouseDown={(e) => {
        if (!isClosing && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerEnter={handleSpecularEnter}
        onPointerMove={handleSpecularMove}
        onPointerLeave={handleSpecularLeave}
        className={`glass-panel-elevated glass-refract glass-specular-track w-full ${maxWidth} max-h-[88vh] flex flex-col overflow-hidden ${
          isClosing ? 'glass-modal-panel--closing' : 'glass-modal-panel--open'
        }`}
      >
        <div className="relative z-10 flex items-start justify-between gap-4 px-6 pt-6 pb-4 shrink-0">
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
            className="glass-btn p-1.5 rounded-full hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              color: 'var(--ink-secondary)',
              border: '1px solid var(--glass-border-strong)',
              boxShadow: 'var(--glass-specular-subtle)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="relative z-10 px-6 pb-6 overflow-y-auto flex-1 min-h-0">{children}</div>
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
    className={`glass-subject-pill inline-flex items-center gap-1.5 rounded-full font-medium ${
      size === 'xs' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
    }`}
    style={{
      backgroundColor: `${color}22`,
      color,
      border: `1px solid ${color}3D`,
    }}
  >
    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
    <span>{shortCode ? `${shortCode} · ${name}` : name}</span>
  </span>
);

export interface SegmentedTabOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  testId?: string;
}

interface GlassSegmentedTabsProps<T extends string> {
  options: readonly SegmentedTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function GlassSegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: GlassSegmentedTabsProps<T>) {
  const trackRef = React.useRef<HTMLDivElement>(null);
  const pillRef = React.useRef<HTMLDivElement>(null);
  const btnRefs = React.useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
  const prevXRef = React.useRef<number | null>(null);
  const [pillReady, setPillReady] = React.useState(false);

  React.useLayoutEffect(() => {
    const syncPill = (animate: boolean) => {
      const btn = btnRefs.current[value];
      const pill = pillRef.current;
      if (!btn || !pill) return;

      const targetX = btn.offsetLeft;
      const targetWidth = btn.offsetWidth;
      if (targetWidth <= 0) {
        setPillReady(false);
        return;
      }

      setPillReady(true);

      if (!animate || prevXRef.current === null || prefersReducedMotion()) {
        gsap.set(pill, { x: targetX, width: targetWidth, scaleX: 1, scaleY: 1, opacity: 1 });
        prevXRef.current = targetX;
        return;
      }

      const prevX = prevXRef.current;
      prevXRef.current = targetX;
      if (Math.abs(prevX - targetX) < 1) {
        gsap.set(pill, { x: targetX, width: targetWidth, opacity: 1 });
        return;
      }

      gsap.killTweensOf(pill);
      gsap.set(pill, { willChange: 'transform, width' });
      gsap
        .timeline({
          onComplete: () => {
            gsap.set(pill, { clearProps: 'willChange' });
          },
        })
        .to(pill, {
          x: targetX,
          width: targetWidth,
          duration: 0.48,
          ease: 'back.out(1.25)',
          opacity: 1,
        })
        .fromTo(
          pill,
          { scaleX: 1.04, scaleY: 0.96 },
          { scaleX: 1, scaleY: 1, duration: 0.46, ease: 'elastic.out(1, 0.72)' },
          0
        );
    };

    syncPill(true);

    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncPill(false));
    observer.observe(track);
    return () => observer.disconnect();
  }, [value, options]);

  const padClass = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs';

  return (
    <div ref={trackRef} className={`glass-segmented-track ${className}`.trim()}>
      <div
        ref={pillRef}
        aria-hidden="true"
        className="glass-segmented-pill"
        style={{ opacity: pillReady ? 1 : 0 }}
      />
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[opt.id] = el;
            }}
            type="button"
            data-testid={opt.testId}
            data-active={active ? 'true' : 'false'}
            onClick={() => onChange(opt.id)}
            className={`glass-segmented-item inline-flex items-center gap-1.5 rounded-[11px] font-medium cursor-pointer ${padClass}`}
            style={
              active && !pillReady
                ? {
                    backgroundColor: 'var(--glass-surface-strong)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--glass-specular)',
                  }
                : {
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  }
            }
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
