/* Toasts, dialogs and context menus: small global stores so any code can call them. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { Icon } from "./Icon";

// ------------------------------------------------------------------ toasts

interface Toast { id: number; text: string; tone: "info" | "error"; action?: { label: string; run: () => void } }
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let toastId = 0;

export function toast(text: string, tone: Toast["tone"] = "info", action?: Toast["action"]): void {
  const id = ++toastId;
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), { id, text, tone, action }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), action ? 6000 : 3200);
}

window.addEventListener("chill:toast", (e) => {
  const { text, tone } = (e as CustomEvent).detail;
  toast(text, tone);
});

export function Toasts() {
  const items = useToasts((s) => s.items);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone === "error" ? "error" : ""}`}>
          <span>{t.text}</span>
          {t.action && <button type="button" onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ dialogs

type DialogSpec =
  | { kind: "prompt"; title: string; label: string; value: string; ok: string; extra?: string; resolve: (v: { value: string; extra: string } | null) => void }
  | { kind: "confirm"; title: string; body: string; ok: string; danger: boolean; resolve: (v: boolean) => void };

const useDialog = create<{ spec: DialogSpec | null }>(() => ({ spec: null }));

export function prompt(opts: { title: string; label?: string; value?: string; ok?: string; extra?: string }) {
  return new Promise<{ value: string; extra: string } | null>((resolve) =>
    useDialog.setState({ spec: { kind: "prompt", label: "Name", value: "", ok: "Create", ...opts, resolve } }));
}

export function confirm(opts: { title: string; body: string; ok?: string; danger?: boolean }) {
  return new Promise<boolean>((resolve) =>
    useDialog.setState({ spec: { kind: "confirm", ok: "Delete", danger: true, ...opts, resolve } }));
}

export function Dialogs() {
  const spec = useDialog((s) => s.spec);
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  const [extra, setExtra] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (spec && !dialog.open) {
      if (spec.kind === "prompt") {
        setValue(spec.value);
        setExtra(spec.extra ?? "");
      }
      dialog.showModal();
    } else if (!spec && dialog.open) dialog.close();
  }, [spec]);

  const finish = (ok: boolean) => {
    if (!spec) return;
    if (spec.kind === "prompt") spec.resolve(ok && value.trim() ? { value: value.trim(), extra: extra.trim() } : null);
    else spec.resolve(ok);
    useDialog.setState({ spec: null });
  };

  return (
    <dialog className="dialog" ref={ref} onClose={() => spec && finish(false)}>
      {spec && (
        <form method="dialog" onSubmit={(e) => { e.preventDefault(); finish(true); }}>
          <h2>{spec.title}</h2>
          {spec.kind === "prompt" ? (
            <>
              <label className="field">
                <span>{spec.label}</span>
                <input autoFocus value={value} maxLength={120} required onChange={(e) => setValue(e.target.value)} />
              </label>
              {spec.extra !== undefined && (
                <label className="field">
                  <span>Description</span>
                  <input value={extra} maxLength={300} placeholder="Optional" onChange={(e) => setExtra(e.target.value)} />
                </label>
              )}
            </>
          ) : (
            <p>{spec.body}</p>
          )}
          <div className="dialogActions">
            <button className="btn ghost" type="button" onClick={() => finish(false)}>Cancel</button>
            <button className={`btn ${spec.kind === "confirm" && spec.danger ? "danger" : "primary"}`} type="submit">
              {spec.ok}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

// ------------------------------------------------------------------ context menus

export interface MenuItem {
  label: string;
  icon?: string;
  hint?: string;
  danger?: boolean;
  onSelect?: () => void;
  items?: MenuItem[]; // submenu
  separator?: boolean;
  heading?: boolean;
}

interface MenuState { items: MenuItem[]; x: number; y: number; anchor: HTMLElement | null }
const useMenu = create<{ menu: MenuState | null }>(() => ({ menu: null }));

export function openMenu(items: MenuItem[], at: { x: number; y: number } | HTMLElement): void {
  if (at instanceof HTMLElement) {
    const r = at.getBoundingClientRect();
    useMenu.setState({ menu: { items, x: r.right, y: r.bottom + 4, anchor: at } });
  } else {
    useMenu.setState({ menu: { items, x: at.x, y: at.y, anchor: null } });
  }
}

export const closeMenu = () => useMenu.setState({ menu: null });

export function Menu() {
  const menu = useMenu((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  const [stack, setStack] = useState<MenuItem[][]>([]);
  const [pos, setPos] = useState({ left: 0, top: 0, origin: "top left" });

  useEffect(() => setStack(menu ? [menu.items] : []), [menu]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!menu || !el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = menu.anchor ? menu.x - w : menu.x;
    let top = menu.y;
    let origin = menu.anchor ? "top right" : "top left";
    if (left + w > innerWidth - 8) { left = innerWidth - w - 8; }
    if (left < 8) left = 8;
    if (top + h > innerHeight - 8) { top = Math.max(8, (menu.anchor ? menu.anchor.getBoundingClientRect().top - 4 : menu.y) - h); origin = origin.replace("top", "bottom"); }
    setPos({ left, top, origin });
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [menu, stack]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) closeMenu(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); stack.length > 1 ? setStack(stack.slice(0, -1)) : closeMenu(); menu.anchor?.focus(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const onScroll = () => closeMenu();
    addEventListener("pointerdown", onDown, true);
    addEventListener("keydown", onKey);
    addEventListener("resize", onScroll);
    return () => { removeEventListener("pointerdown", onDown, true); removeEventListener("keydown", onKey); removeEventListener("resize", onScroll); };
  }, [menu, stack]);

  if (!menu || !stack.length) return null;
  const items = stack[stack.length - 1];
  return (
    <div className="menu" role="menu" ref={ref} style={{ left: pos.left, top: pos.top, ["--origin" as string]: pos.origin }}
      onContextMenu={(e) => e.preventDefault()}>
      {stack.length > 1 && (
        <button className="menuItem" role="menuitem" type="button" onClick={() => setStack(stack.slice(0, -1))}>
          <Icon name="chev-left" />Back
        </button>
      )}
      {items.map((item, i) =>
        item.separator ? <div key={i} className="menuSep" /> :
        item.heading ? <div key={i} className="menuLabel">{item.label}</div> : (
          <button key={i} type="button" role="menuitem" className={`menuItem ${item.danger ? "danger" : ""}`}
            onClick={() => {
              if (item.items) return setStack([...stack, item.items]);
              closeMenu();
              item.onSelect?.();
            }}>
            {item.icon && <Icon name={item.icon} />}
            <span>{item.label}</span>
            {item.items ? <Icon name="chev-right" className="icon menuHint" /> : item.hint && <span className="menuHint">{item.hint}</span>}
          </button>
        ))}
    </div>
  );
}

// ------------------------------------------------------------------ small pieces

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <div className="loading" role="status"><span className="spinner" />{label}</div>;
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="notice" role="alert"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}
