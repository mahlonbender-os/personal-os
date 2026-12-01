'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  headerRight?: ReactNode;
  align?: 'center' | 'sheet';
};

type ViewportBox = { height: number; offsetTop: number };

export default function Modal({
  title,
  onClose,
  children,
  footer,
  headerRight,
  align = 'center',
}: ModalProps) {
  const [viewport, setViewport] = useState<ViewportBox | null>(null);

  useEffect(() => {
    const scrollY = window.scrollY;
    const body = document.body;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    };
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      body.style.overflow = previous.overflow;
      window.scrollTo(0, scrollY);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setViewport((prev) => {
        if (prev && prev.height === vv.height && prev.offsetTop === vv.offsetTop) return prev;
        return { height: vv.height, offsetTop: vv.offsetTop };
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  const keyboardOpen =
    viewport != null && typeof window !== 'undefined' && window.innerHeight - viewport.height > 120;

  // The footer owns the home-indicator inset. The overlay only keeps a small
  // gap so safe-area is not applied twice. While the keyboard is up, the
  // visual viewport already ends above it, so the footer drops the inset.
  const overlayPadBottom = footer || keyboardOpen ? '0.75rem' : 'max(0.75rem, env(safe-area-inset-bottom))';
  const footerPadBottom = keyboardOpen ? '0.75rem' : 'max(0.75rem, env(safe-area-inset-bottom))';
  const dialogMaxHeight = viewport
    ? `calc(${viewport.height}px - max(0.75rem, env(safe-area-inset-top)) - ${overlayPadBottom})`
    : '90dvh';

  const dialog = (
    <div
      className={`fixed inset-x-0 z-[80] flex justify-center overflow-hidden bg-black/70 px-4 ${align === 'sheet' ? 'items-end' : 'items-center'}`}
      style={{
        top: viewport ? viewport.offsetTop : 0,
        height: viewport ? viewport.height : undefined,
        bottom: viewport ? 'auto' : 0,
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: overlayPadBottom,
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-lg min-h-0 flex-col overflow-hidden rounded-2xl border border-[#1a1a1a] bg-[#1c1c1e]"
        style={{ maxHeight: dialogMaxHeight, maxWidth: 'min(32rem, 100%)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#1c1c1e] px-5 py-4">
          <button type="button" onClick={onClose} className="shrink-0 text-base text-[#f0a050]">
            Cancel
          </button>
          <h2 className="min-w-0 flex-1 truncate text-center text-base font-semibold text-white">{title}</h2>
          <div className="flex min-w-[4.5rem] shrink-0 justify-end">{headerRight}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [&_input]:!text-base [&_select]:!text-base [&_textarea]:!text-base">
          {children}
        </div>
        {footer ? (
          <div
            className="shrink-0 border-t border-[#1a1a1a] bg-[#1c1c1e] px-4 pt-3"
            style={{ paddingBottom: footerPadBottom }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(dialog, document.body);
}
