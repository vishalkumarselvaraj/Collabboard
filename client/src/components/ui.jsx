import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Avatar({ user, size = 28, active }) {
  return (
    <span className={`avatar c-${user.color}${active ? ' is-here' : ''}`} style={{ width: size, height: size, fontSize: size * 0.4 }} title={user.name} role="img" aria-label={user.name}>
      {initials(user.name)}
    </span>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 22 20" width="24" height="22" aria-hidden="true">
        <rect width="9" height="20" rx="2.5" fill="var(--marigold)" />
        <rect x="12" width="9" height="11" rx="2.5" fill="var(--coral)" />
      </svg>
      CollabBoard
    </span>
  );
}

export function Modal({ title, onClose, children, className = '' }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={id}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** A button that opens a small panel. Closes on Escape, on a click outside, and after picking a menu item. */
export function Menu({ label, trigger, children, className = '', align = 'right', panelClass = '', onOpen }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => !ref.current.contains(e.target) && setOpen(false);
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      ref.current.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={className} aria-label={label} title={label} aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>
        {trigger}
      </button>
      {open && (
        <div className={`menu-panel ${align} ${panelClass}`} onClick={(e) => e.target.closest('[data-close]') && setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

export function Swatches({ name, colors, value, onChange }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={name}>
      {colors.map((c) => (
        <button type="button" key={c} role="radio" aria-checked={c === value} aria-label={c} title={c} className={`swatch c-${c}`} onClick={() => onChange(c)} />
      ))}
    </div>
  );
}
