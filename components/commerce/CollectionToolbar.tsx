"use client";

import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { shadeColor } from "@/lib/shade-color";
import { useSetUrlQuery } from "@/lib/ui/use-url-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AttributeFacet,
  type ProductFilters,
  type SortKey,
  isSortKey,
  serializeAttributeParam,
} from "@/lib/products/filter";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";

/**
 * The shade names, tidied. The catalogue holds the same colour under several spellings
 * ("წითელი" and "წითური") and with the shade code tacked on ("ომბრე ქერა · T4/56A"); both
 * read as duplicates in a list. Merged here for display only — a merged entry selects every
 * raw value behind it, so no product drops out of the filter.
 */
const SHADE_SYNONYMS: Record<string, string> = { წითური: "წითელი", წითელი: "წითელი" };
const canonicalShade = (v: string) => {
  const base = v.replace(/\s*·.*$/, "").trim();
  return SHADE_SYNONYMS[base] ?? base;
};

function shadeEntries(facet: AttributeFacet | null) {
  const byLabel = new Map<string, { label: string; values: string[]; count: number }>();
  for (const v of facet?.values ?? []) {
    const label = canonicalShade(v);
    const e = byLabel.get(label) ?? { label, values: [], count: 0 };
    e.values.push(v);
    e.count += facet?.counts?.[v] ?? 1;
    byLabel.set(label, e);
  }
  // The shades most products come in lead; ties keep the catalogue's own order.
  return [...byLabel.values()].sort((a, b) => b.count - a.count);
}

/**
 * Toolbar for /shop and /shop/[collection] — sort dropdown on the right, filter chips on the left.
 * State lives in the URL (`?sort=price-asc&color=Noir,Cream&onSale=1`) so filters are shareable
 * and survive a refresh. Sort uses the branded <Select> listbox — a native <select> draws its
 * option list through the OS, which ignores the brand surface and typography entirely.
 */
export function CollectionToolbar({
  totalCount,
  visibleCount,
  colorFacet,
  priceTiers,
  showOnSale,
  showAvailable,
  attributeFacets,
  filters,
  sort,
}: {
  totalCount: number;
  visibleCount: number;
  /**
   * Every colour on offer, from the product attribute and the variant options alike, or null
   * when there aren't two to choose between. Its own row rather than a member of
   * `attributeFacets`: it filters through `?color=`, not `?attr=`.
   */
  colorFacet: AttributeFacet | null;
  /** Price chips that actually split this set of products — see `priceTiers`. */
  priceTiers: number[];
  /** Only shown when something here is discounted; otherwise the chip leads to no results. */
  showOnSale: boolean;
  /** Only shown when something here is sold out; otherwise it filters nothing. */
  showAvailable: boolean;
  /** Attribute groups worth filtering by, derived from the products on screen. */
  attributeFacets: AttributeFacet[];
  filters: ProductFilters;
  sort: SortKey;
}) {
  const t = useTranslations("shop");
  // The whole filter panel is folded away until asked for, on every screen size: with a dozen
  // rows of chips it pushed every product below the fold. The button carries a count, so
  // filters that are on are never hidden without a sign.
  const [openOnMobile, setOpenOnMobile] = useState(false);

  const tNav = useTranslations("nav");

  // On a phone the panel is a sheet over the page: the page behind it must not scroll, and
  // Escape closes it, as it does any sheet.
  useEffect(() => {
    if (!openOnMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOnMobile(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [openOnMobile]);

  // Updates the address bar in place — no server round trip, and the page can stay cached.
  const updateParam = useSetUrlQuery();

  // One tap can stand for several raw values ("76 სმ" and "76.2 სმ" are shown as one), so
  // the whole set is switched in a single URL update.
  const toggleAttribute = useCallback(
    (key: string, values: string[]) => {
      const current = filters.attributes[key] ?? [];
      const on = values.some((v) => current.includes(v));
      const nextValues = on
        ? current.filter((v) => !values.includes(v))
        : Array.from(new Set([...current, ...values]));
      const next = { ...filters.attributes, [key]: nextValues };
      updateParam({ attr: serializeAttributeParam(next) });
    },
    [filters.attributes, updateParam],
  );


  const clearAll = useCallback(
    () =>
      updateParam({ color: null, onSale: null, available: null, maxPrice: null, attr: null }),
    [updateParam],
  );

  // One accordion group per question the shopper asks. The three that matter most — colour,
  // price, length — come first; every other attribute is gathered under "More filters".
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  type Option = { key: string; label: string; active: boolean; onClick: () => void; swatch?: string };
  const facetOptions = (facet: AttributeFacet): Option[] => {
    // Measurements that round to the same figure are one choice: 76 and 76.2 cm are not
    // something a shopper can tell apart, and listing both reads as a mistake.
    const groups = new Map<string, string[]>();
    for (const value of facet.values) {
      const m = /^(\d+(?:[.,]\d+)?)\s*(\D.*)$/.exec(value.trim());
      const label = m ? `${Math.round(Number.parseFloat(m[1].replace(",", ".")))} ${m[2]}` : value;
      groups.set(label, [...(groups.get(label) ?? []), value]);
    }
    return [...groups.entries()].map(([label, values]) => ({
      key: label,
      label,
      active: values.some((v) => (filters.attributes[facet.key] ?? []).includes(v)),
      onClick: () => toggleAttribute(facet.key, values),
    }));
  };
  const isLength = (f: AttributeFacet) => /სიგრძე|length/i.test(f.name) || /length/i.test(f.key);
  const lengthFacet = attributeFacets.find(isLength);
  const isWeight = (f: AttributeFacet) => /წონა|weight/i.test(f.name) || /weight/i.test(f.key);
  const weightFacet = attributeFacets.find(isWeight);
  const restFacets = attributeFacets.filter((f) => f !== lengthFacet && f !== weightFacet);
  const priceOptions: Option[] = priceTiers.map((tier) => ({
    key: String(tier),
    label: t("filterUnderPrice", { amount: `₾${tier}` }),
    active: filters.maxPrice === tier,
    onClick: () => updateParam({ maxPrice: filters.maxPrice === tier ? null : String(tier) }),
  }));
  const offerOptions: Option[] = [
    ...(showOnSale || filters.onSale
      ? [{ key: "sale", label: t("filterOnSale"), active: filters.onSale, onClick: () => updateParam({ onSale: filters.onSale ? null : "1" }) }]
      : []),
    ...(showAvailable || filters.availableOnly
      ? [{ key: "stock", label: t("filterAvailable"), active: filters.availableOnly, onClick: () => updateParam({ available: filters.availableOnly ? null : "1" }) }]
      : []),
  ];
  const colorOptions: Option[] = shadeEntries(colorFacet).map((e) => {
    const active = e.values.some((v) => filters.colors.includes(v));
    return {
      key: e.label,
      label: e.label,
      active,
      swatch: shadeColor(e.values[0]),
      onClick: () => {
        const next = active
          ? filters.colors.filter((c) => !e.values.includes(c))
          : Array.from(new Set([...filters.colors, ...e.values]));
        updateParam({ color: next.length ? next.join(",") : null });
      },
    };
  });
  // Everything that is switched on, shown above the products so it is never hidden inside a
  // closed panel. Each can be removed from here without opening it.
  const selectedChips: { key: string; label: string; remove: () => void }[] = [
    ...(filters.maxPrice !== null
      ? [{
          key: "price",
          label: t("filterUnderPrice", { amount: `₾${filters.maxPrice}` }),
          remove: () => updateParam({ maxPrice: null }),
        }]
      : []),
    ...offerOptions.filter((o) => o.active).map((o) => ({ key: `o-${o.key}`, label: o.label, remove: o.onClick })),
    ...colorOptions.filter((o) => o.active).map((o) => ({ key: `c-${o.key}`, label: o.label, remove: o.onClick })),
    ...attributeFacets.flatMap((f) =>
      facetOptions(f).filter((o) => o.active).map((o) => ({ key: `${f.key}-${o.key}`, label: o.label, remove: o.onClick })),
    ),
  ];
  // Counted by what the shopper sees as one choice, not by raw values: "76 სმ" is one even
  // when two catalogue values stand behind it.
  const activeFilterCount =
    colorOptions.filter((o) => o.active).length +
    attributeFacets.reduce((n, f) => n + facetOptions(f).filter((o) => o.active).length, 0) +
    (filters.onSale ? 1 : 0) +
    (filters.availableOnly ? 1 : 0) +
    (filters.maxPrice !== null ? 1 : 0);
  const sizeActive = [lengthFacet, weightFacet].reduce(
    (n, f) => n + (f ? facetOptions(f).filter((o) => o.active).length : 0),
    0,
  );

  const sortOptions: { value: SortKey; label: string }[] = useMemo(
    () => [
      { value: "featured", label: t("sortFeatured") },
      { value: "price-asc", label: t("sortPriceAsc") },
      { value: "price-desc", label: t("sortPriceDesc") },
    ],
    [t],
  );

  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-black/10 pb-4">
      <p className="text-sm opacity-75">
        {visibleCount === totalCount
          ? t("countAll", { count: totalCount })
          : t("countFiltered", { visible: visibleCount, total: totalCount })}
      </p>

      {/* Two equal, full-width buttons on a phone: both are things to press, and a lone
          sort control under the filter button read as an afterthought. */}
      <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] items-center gap-2 sm:flex sm:justify-between">
        <button
          type="button"
          onClick={() => setOpenOnMobile((v) => !v)}
          aria-expanded={openOnMobile}
          className="inline-flex min-h-12 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--color-brand-ink)] bg-[var(--color-brand-ink)] px-3 py-1.5 text-[15px] whitespace-nowrap font-medium max-[359px]:gap-1 max-[359px]:px-2.5 max-[359px]:text-sm text-[var(--color-brand-cream)] shadow-md outline-none hover:bg-black focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)] sm:min-h-10 sm:text-sm"
        >
          <SlidersHorizontal size={16} aria-hidden className="flex-shrink-0 max-[329px]:hidden" />
          <span className="min-w-0 truncate">{t("filters")}</span>
          {activeFilterCount > 0 ? (
            <span
              className="rounded-full px-2 text-xs tabular-nums"
              style={{ background: "var(--color-brand-maroon)", color: "var(--color-brand-cream)" }}
            >
              {activeFilterCount}
            </span>
          ) : null}
          <ChevronDown
            size={16}
            aria-hidden
            className={cn("flex-shrink-0 transition-transform max-[359px]:hidden", openOnMobile && "rotate-180")}
          />
        </button>

        <div className="inline-flex min-w-0 items-center gap-2 text-xs sm:text-sm max-sm:[&>div]:w-full max-sm:[&>div]:min-w-0 max-sm:[&_button]:w-full max-sm:[&_button]:min-h-12 max-sm:[&_button]:justify-center">
          <span className="hidden opacity-75 sm:inline">{t("sortLabel")}</span>
          <Select
            value={sort}
            options={sortOptions}
            onChange={(v) =>
              updateParam({ sort: isSortKey(v) && v !== "featured" ? v : null })
            }
            label={t("sortLabel")}
            appearance="sort"
            align="end"
          />
        </div>
      </div>

      {selectedChips.length > 0 && !openOnMobile ? (
        <ul className="flex flex-wrap items-center gap-2">
          <li className="text-sm opacity-70">{t("selectedFilters")}:</li>
          {selectedChips.map((c) => (
            <li key={c.key}>
              <button
                type="button"
                onClick={c.remove}
                aria-label={`${t("removeFilter")}: ${c.label}`}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--color-brand-maroon)] px-3.5 text-sm font-medium text-[var(--color-brand-maroon)] hover:bg-[var(--color-brand-maroon)] hover:text-[var(--color-brand-cream)]"
              >
                {c.label}
                <X size={15} strokeWidth={2.5} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}


      {/* Backdrop. The panel is a sheet from the bottom on a phone and a drawer from the right on a
          computer: either way it floats over the page, so opening it never moves the products. */}
      {openOnMobile ? (
        <div
          aria-hidden
          className="fixed inset-0 z-[70] bg-[rgba(10,31,31,0.45)]"
          onClick={() => setOpenOnMobile(false)}
        />
      ) : null}
      <div
        role={openOnMobile ? "dialog" : undefined}
        aria-modal={openOnMobile ? true : undefined}
        aria-label={t("filters")}
        className={cn(
          "flex-col gap-0",
          openOnMobile ? "flex" : "hidden",
          "fixed z-[71] overflow-y-auto bg-[var(--surface)] shadow-2xl",
          // Phone: a sheet from the bottom.
          "inset-x-0 bottom-0 h-[80dvh] rounded-t-3xl px-5 pt-0 pb-28",
          // Computer: a drawer from the right, full height, like the cart.
          "sm:inset-y-0 sm:right-0 sm:left-auto sm:h-auto sm:w-[28rem] sm:max-w-full sm:rounded-t-none sm:rounded-l-3xl sm:px-7",
        )}
      >
        <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between bg-[var(--surface)] px-5 pt-4 pb-2 sm:-mx-7 sm:px-7 sm:pt-6">
          <span className="font-display text-xl">{t("filters")}</span>
          <button
            type="button"
            onClick={() => setOpenOnMobile(false)}
            aria-label={tNav("close")}
            className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-black/5"
          >
            <X size={22} />
          </button>
        </div>
      {/* Stock and sale are yes/no questions, not groups of choices, so they sit at the top as
          plain tick rows — no accordion to open and no extra heading to read. */}
      {offerOptions.length > 0 ? (
        <div className="border-b border-black/10 py-1">
          {offerOptions.map((o) => (
            <button
              key={o.key}
              type="button"
              role="switch"
              aria-checked={o.active}
              onClick={o.onClick}
              className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 text-left text-base font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)]"
            >
              {o.label}
              <span
                aria-hidden
                className={cn(
                  "relative h-7 w-12 flex-shrink-0 rounded-full transition-colors",
                  o.active ? "bg-[var(--color-brand-maroon)]" : "bg-black/25",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform",
                    o.active && "translate-x-5",
                  )}
                />
              </span>
            </button>
          ))}
        </div>
      ) : null}
      {colorFacet ? (
        <Group id="color" name={colorFacet.name} options={colorOptions} shades open={openGroup} setOpen={setOpenGroup} />
      ) : null}
      {priceOptions.length > 0 ? (
        <Group id="price" name={t("filterPrice")} options={priceOptions} open={openGroup} setOpen={setOpenGroup} />
      ) : null}
      {/* Length and weight answer the same question — how big is it — so one group, with the
          two lists under their own small headings. */}
      {lengthFacet || weightFacet ? (
        <Group
          id="size"
          name={
            lengthFacet && weightFacet
              ? t("facetAnd", { a: lengthFacet.name, b: weightFacet.name })
              : (lengthFacet ?? weightFacet)!.name
          }
          count={sizeActive}
          open={openGroup}
          setOpen={setOpenGroup}
        >
          {[lengthFacet, weightFacet].filter((f): f is AttributeFacet => Boolean(f)).map((f, i) => (
            <div key={f.key} className={i > 0 ? "mt-3 border-t border-black/10 pt-3" : undefined}>
              {lengthFacet && weightFacet ? <p className="mb-1 text-[15px] font-semibold">{f.name}</p> : null}
              <OptionList options={facetOptions(f)} compact />
            </div>
          ))}
        </Group>
      ) : null}
      {/* Whatever else the catalogue offers to filter by (today: texture) gets its own row,
          named for what it is, rather than hiding under a catch-all "more filters". */}
      {restFacets.map((f) => (
        <Group key={f.key} id={`facet-${f.key}`} name={f.name} options={facetOptions(f)} open={openGroup} setOpen={setOpenGroup} />
      ))}

      {/* Footer of the sheet/drawer: the result count is the button, so each choice shows what it
          does without closing anything, and one tap returns to the products. */}
      <div className="fixed inset-x-0 bottom-0 z-[72] flex gap-2 border-t border-black/10 bg-[var(--surface)] px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:left-auto sm:w-[28rem] sm:max-w-full sm:rounded-bl-3xl sm:px-7">
        {activeFilterCount > 0 ? (
          <button
            type="button"
            onClick={clearAll}
            className="min-h-12 cursor-pointer rounded-full border border-black/25 px-5 text-sm font-medium"
          >
            {t("clearAll")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setOpenOnMobile(false)}
          className="btn-primary min-h-12 flex-1"
        >
          {t("showResults", { count: visibleCount })}
        </button>
      </div>
      </div>
    </div>
  );
}

/** Checkable rows: a tick box says "pick any of these". */
function OptionList({
  options,
  compact = false,
}: {
  /** Short labels (lengths, prices) sit two to a row on a phone instead of one. */
  compact?: boolean;
  options: { key: string; label: string; active: boolean; onClick: () => void }[];
}) {
  return (
    <ul className={cn("grid gap-x-4", compact ? "grid-cols-2" : undefined)}>
      {options.map((o) => (
        <li key={o.key}>
          <button
            type="button"
            role="checkbox"
            aria-checked={o.active}
            onClick={o.onClick}
            className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left text-base outline-none hover:bg-black/[0.04] focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)]"
          >
            <span
              aria-hidden
              className={cn(
                "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border-2",
                o.active
                  ? "border-[var(--color-brand-ink)] bg-[var(--color-brand-ink)] text-[var(--color-brand-cream)]"
                  : "border-black/35 bg-transparent",
              )}
            >
              {o.active ? <Check size={16} strokeWidth={3} /> : null}
            </span>
            <span className={cn(o.active && "font-semibold")}>{o.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Shades as flat colour circles: the eight most common, then "+N more". A plain fill says
 * "this colour" where a product photo, with its shape and background, never did.
 */
function ShadeGrid({
  options,
}: {
  options: { key: string; label: string; active: boolean; onClick: () => void; swatch?: string }[];
}) {
  const t = useTranslations("shop");
  const FIRST = 8;
  const [all, setAll] = useState(false);
  // A selected shade is never left behind the fold.
  const hiddenActive = options.slice(FIRST).some((o) => o.active);
  const shown = all || hiddenActive ? options : options.slice(0, FIRST);
  const more = options.length - shown.length;
  return (
    <div>
      <ul className="grid grid-cols-3 gap-x-1 gap-y-5">
        {shown.map((o) => (
          <li key={o.key} className="min-w-0">
            <button
              type="button"
              aria-pressed={o.active}
              onClick={o.onClick}
              className="group flex w-full min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl px-0 py-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)]"
            >
              <span
                className={cn(
                  "flex h-12 w-12 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/20 transition-shadow",
                  o.active
                    ? "shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--color-brand-ink)]"
                    : "group-hover:shadow-[0_0_0_2px_var(--surface),0_0_0_3px_rgba(0,0,0,0.3)]",
                )}
                style={{ background: o.swatch }}
              >
                {o.active ? (
                  <Check
                    size={22}
                    strokeWidth={3}
                    className="rounded-full bg-[var(--color-brand-ink)] p-1 text-[var(--color-brand-cream)]"
                  />
                ) : null}
              </span>
              <span className={cn("w-full text-[13px] leading-snug [overflow-wrap:break-word]", o.active && "font-semibold")}>
                {o.label.replace(/\s*&\s*/g, " & ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-1 text-[15px] font-medium text-[var(--color-brand-maroon)]"
        >
          {t("facetMore", { count: more })}
          <ChevronDown size={16} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/**
 * One accordion row: the group's name, what is chosen in it right now, and a chevron. Only
 * one group is open at a time, so the panel never grows into a wall of options.
 */
function Group({
  id,
  name,
  options,
  shades = false,
  count,
  open,
  setOpen,
  children,
}: {
  id: string;
  name: string;
  options?: { key: string; label: string; active: boolean; onClick: () => void; }[];
  /** Render the options as hair-texture circles rather than tick rows. */
  shades?: boolean;
  /** Selected count when the group's content is custom (the "more" group). */
  count?: number;
  open: string | null;
  setOpen: (id: string | null) => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("shop");
  const isOpen = open === id;
  const chosen = options?.filter((o) => o.active) ?? [];
  const summary = options
    ? chosen.length
      ? chosen.map((o) => o.label).join(", ")
      : t("filterAll")
    : count
      ? String(count)
      : "";
  const active = options ? chosen.length > 0 : Boolean(count);
  return (
    <div className="border-b border-black/10 last:border-b-0">
      <button
        type="button"
        onClick={(e) => {
          const row = e.currentTarget;
          setOpen(isOpen ? null : id);
          // Opening one group closes another above it, which can leave this one scrolled off.
          if (!isOpen) setTimeout(() => row.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50);
        }}
        aria-expanded={isOpen}
        aria-controls={`filter-${id}`}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)]"
      >
        <span className="flex-shrink-0 text-base font-semibold">{name}</span>
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-right text-sm",
            active ? "font-medium text-[var(--color-brand-maroon)]" : "opacity-60",
          )}
        >
          {summary}
        </span>
        <ChevronDown size={20} aria-hidden className={cn("flex-shrink-0 transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen ? (
        <div id={`filter-${id}`} className="pb-3">
          {options ? shades ? <ShadeGrid options={options} /> : <OptionList options={options} compact /> : children}
        </div>
      ) : null}
    </div>
  );
}
