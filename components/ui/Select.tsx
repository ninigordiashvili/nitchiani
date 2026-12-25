"use client";

import { ArrowUpDown, Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Branded single-choice dropdown.
 *
 * A native `<select>` renders its option list through the OS, so none of the brand
 * surface/typography reaches it — on macOS it draws a system-blue checkmark panel in the
 * system font, which is what this replaces. This is a real listbox (button + popup) so the
 * whole control sits on `--surface-elevated` with the same hairline + shadow as
 * `LocaleSwitcher` and the `PhoneInput` country picker.
 *
 * Keyboard model follows the ARIA listbox pattern:
 *   ↑/↓        move the active option (opens the popup first if closed)
 *   Home/End   jump to first/last
 *   Enter/Space commit the active option
 *   Escape     close without changing the value, focus returns to the trigger
 *   Tab / outside pointer press closes it
 */
export type SelectOption<T extends string> = { value: T; label: string; disabled?: boolean; };

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  align = "end",
  appearance = "default",
  disabled = false,
  busy = false,
}: {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name for the trigger — rendered by the caller as a visible label. */
  label: string;
  className?: string;
  /** Which edge of the trigger the popup lines up with. */
  align?: "start" | "end";
  /** The cart popup floats over the content below (flipping above when short of room). */
  appearance?: "default" | "cart" | "sort";
  disabled?: boolean;
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // The cart popup floats over what is below instead of pushing it down, and flips above the
  // trigger when there is not room under it.
  const [flip, setFlip] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  const close = useCallback((focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  const commit = useCallback(
    (index: number) => {
      const opt = options[index];
      if (!opt || opt.disabled) return;
      onChange(opt.value);
      close();
    },
    [options, onChange, close],
  );

  // Re-sync the active row whenever the popup opens, so ↑/↓ starts from the current value
  // rather than from wherever the previous session left off.
  useEffect(() => {
    if (!open) return;
    const selectedIndex = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : Math.max(0, options.findIndex((o) => !o.disabled)));
  }, [open, options, value]);

  // Close on outside press. `pointerdown` (not `click`) so the popup is gone before the
  // page reacts to the press — matches LocaleSwitcher.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open && appearance === "cart") listRef.current?.focus({ preventScroll: true });
  }, [open, appearance]);

  useEffect(() => {
    if (!open || appearance !== "cart" || !triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const need = Math.min(options.length * 40 + 8, 192) + 12;
    setFlip(window.innerHeight - r.bottom < need && r.top > window.innerHeight - r.bottom);
  }, [open, appearance, options.length]);

  // Keep the active option scrolled into view for long lists.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const node = list?.children[activeIndex] as HTMLElement | undefined;
    if (!node || !list) return;
    if (appearance === "cart") {
      // The drawer has its own scroll region: don't let scrollIntoView move the
      // whole drawer or the product header when the list expands.
      const top = node.offsetTop;
      const bottom = top + node.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    } else node.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, appearance]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!open) {
          setOpen(true);
          return;
        }
        const dir = e.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((i) => {
          for (let step = 1; step <= options.length; step++) {
            const next = (i + dir * step + options.length) % options.length;
            if (!options[next].disabled) return next;
          }
          return i;
        });
        return;
      }
      case "Home":
        if (open) {
          e.preventDefault();
          const first = options.findIndex((o) => !o.disabled);
          if (first >= 0) setActiveIndex(first);
        }
        return;
      case "End":
        if (open) {
          e.preventDefault();
          const last = options.map((o) => !o.disabled).lastIndexOf(true);
          if (last >= 0) setActiveIndex(last);
        }
        return;
      case "Enter":
      case " ":
        e.preventDefault();
        if (open) commit(activeIndex);
        else setOpen(true);
        return;
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
        return;
      case "Tab":
        if (open) setOpen(false);
        return;
      default:
    }
  };

  return (
    <div ref={wrapperRef} className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-busy={busy || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${selected?.label ?? ""}`}
        // Filled and pill-shaped, like the Filters button beside it: a hairline outline on
        // cream read as a label rather than a control, and shoppers were not finding the sort.
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-white/80 px-3.5 py-1.5 text-[13px] font-medium text-[var(--color-brand-ink)] shadow-sm transition-colors",
          "border-black/25 hover:border-black/45 hover:bg-white",
          open && "border-[var(--text-primary)] bg-white",
          // Dark and filled, the same as the Filters button beside it: this is a control the shopper
          // should see from across the page, not a label that happens to be clickable.
          appearance === "sort" && "min-h-11 gap-1.5 border-[var(--color-brand-ink)] bg-[var(--color-brand-ink)] px-3 text-[14px] max-[359px]:gap-1 max-[359px]:px-2 max-[359px]:text-[13px] max-[329px]:text-[12px] sm:gap-2 sm:px-4 sm:text-[15px] text-[var(--color-brand-cream)] shadow-md hover:border-black hover:bg-black",
          appearance === "sort" && open && "border-black bg-black",
          appearance === "cart" && "flex min-h-9 w-full min-w-0 justify-between gap-2 rounded-full px-3.5 py-1.5 text-left text-[13px] font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/15 disabled:cursor-wait disabled:opacity-70",
        )}
      >
        {appearance === "sort" ? <ArrowUpDown size={17} aria-hidden className="shrink-0 max-[399px]:hidden" /> : null}
        <span className={cn((appearance === "cart" || appearance === "sort") && "min-w-0 truncate", appearance === "cart" && "flex-1")}>{selected?.label}</span>
        <ChevronDown
          size={appearance === "sort" ? 18 : 14}
          className={cn(
            "shrink-0 opacity-70 transition-transform duration-200",
            appearance === "sort" && "max-[399px]:hidden",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          aria-activedescendant={`${listId}-${activeIndex}`}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className={cn(
            "mt-1.5 overflow-y-auto rounded-xl py-1",
            appearance === "cart"
              ? cn(
                  "absolute left-0 z-50 max-h-48 w-max min-w-full max-w-[18rem] border border-black/10 outline-none",
                  flip ? "bottom-full mb-1.5 mt-0" : "top-full",
                )
              : cn(
                  "absolute top-full z-50 mt-2 max-h-72 min-w-full rounded-lg whitespace-nowrap",
                  // The sort list: roomy rows and a firm edge, so it stands off the products behind it.
                  appearance === "sort" && "min-w-[15rem] rounded-2xl border border-black/20 py-1.5 shadow-xl",
                ),
            appearance !== "cart" && (align === "end" ? "right-0" : "left-0"),
          )}
          style={{
            background: "var(--surface-elevated)",
            boxShadow: appearance === "cart" ? "0 3px 12px var(--border-soft)" : "0 4px 24px var(--border-soft), 0 0 0 1px var(--border-soft)",
          }}
        >
          {options.map((opt, i) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="none">
                <button
                  type="button"
                  role="option"
                  id={`${listId}-${i}`}
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  disabled={opt.disabled}
                  tabIndex={appearance === "cart" ? -1 : undefined}
                  onClick={() => commit(i)}
                  onPointerMove={() => { if (!opt.disabled) setActiveIndex(i); }}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs transition-colors",
                    i === activeIndex && "bg-black/5",
                    appearance === "sort" && "min-h-12 gap-3 px-4 text-[15px]",
                    appearance === "sort" && isSelected && "bg-[var(--color-brand-maroon)]/10",
                    appearance === "cart" && "min-h-9 gap-2.5 px-3 text-[13px] leading-snug whitespace-normal text-[var(--color-brand-ink)] disabled:cursor-not-allowed disabled:opacity-40",
                    appearance === "cart" && isSelected && "bg-[var(--color-brand-cream)]",
                  )}
                >
                  <Check
                    size={appearance === "sort" ? 18 : 12}
                    strokeWidth={appearance === "sort" ? 3 : 2}
                    className={cn(
                      "flex-shrink-0",
                      isSelected ? (appearance === "sort" ? "text-[var(--color-brand-maroon)]" : "opacity-70") : "opacity-0",
                    )}
                  />
                  <span className={cn("flex-1", appearance === "cart" && "min-w-0 break-words", isSelected && (appearance === "sort" ? "font-semibold" : "font-medium"))}>
                    {opt.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
