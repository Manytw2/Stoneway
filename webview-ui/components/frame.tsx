import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { openLink } from "../vscodeApi";

export function Frame({
  children,
  surface,
}: {
  children: ReactNode;
  surface: "sidebar" | "results" | "account";
}) {
  return (
    <main className={`plan-surface plan-${surface}`} onClickCapture={openLink}>
      {children}
    </main>
  );
}


export function ActionMenu({ id, label, icon, disabled, actions }: {
  id: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  actions: Array<{ label: string; run: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      className="plan-toolbar-more"
      ref={wrapper}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      <button
        className="plan-tool-button"
        type="button"
        ref={trigger}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        title={label}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {icon}
      </button>
      <div className="plan-toolbar-menu" id={id} hidden={!open}>
        {actions.map(({ label: actionLabel, run }) => (
          <button key={actionLabel} type="button" disabled={disabled} onClick={() => { close(); run(); }}>{actionLabel}</button>
        ))}
      </div>
    </div>
  );
}
