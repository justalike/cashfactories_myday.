import { useEffect, type ReactNode } from "react";

export function Loading({ label }: { label: string }) {
  return <div className="loading" role="status"><span className="spinner" /><span>{label}</span></div>;
}

export function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-state" role="alert"><strong>Could not load this tile</strong><p>{message}</p><button onClick={retry}>Try again</button></div>;
}

export function Drawer({
  title,
  eyebrow,
  onClose,
  children,
}: {
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return <div className="drawer-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
      <div className="drawer-header">
        <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h2>{title}</h2></div>
        <button className="drawer-close" onClick={onClose} aria-label="Close drawer" autoFocus>×</button>
      </div>
      <div className="drawer-body">{children}</div>
    </aside>
  </div>;
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="toast" role="status"><span className="toast-dot" />{message}<button onClick={onClose} aria-label="Dismiss message">×</button></div>;
}
