import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const Toast = createContext(() => {});
export const useToast = () => useContext(Toast);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const box = useRef(null);
  const close = (id) => setItems((all) => all.filter((t) => t.id !== id));

  const show = useCallback((text, action) => {
    const id = crypto.randomUUID?.() ?? String(Math.random());
    setItems((all) => [...all.slice(-2), { id, text: text?.message ?? text, action }]);
    setTimeout(() => close(id), action ? 8000 : 5000);
  }, []);

  // A popover sits in the top layer, so messages stay visible above open dialogs.
  useEffect(() => {
    if (!box.current?.showPopover) return;
    if (box.current.matches(':popover-open')) box.current.hidePopover();
    if (items.length) box.current.showPopover();
  }, [items]);

  return (
    <Toast.Provider value={show}>
      {children}
      <div className="toasts" popover="manual" ref={box} role="status">
        {items.map((t) => (
          <div className="toast" key={t.id}>
            <span>{t.text}</span>
            {t.action && (
              <button className="toast-action" onClick={() => { t.action.run(); close(t.id); }}>{t.action.label}</button>
            )}
            <button className="toast-close" onClick={() => close(t.id)} aria-label="Dismiss"><X size={16} /></button>
          </div>
        ))}
      </div>
    </Toast.Provider>
  );
}
