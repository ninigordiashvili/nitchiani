import { CreditCard, Facebook, Instagram, RotateCcw, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { getWhatsAppNumber, WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { BUSINESS } from "@/lib/business";

/**
 * Combined "we got you" block for the PDP right column. Replaces the older pair of
 * `<TrustStrip layout="column">` + `<ProductHelpCard>` that sat next to each other doing
 * adjacent jobs — three passive trust pillars on top, the active help affordance at the
 * bottom, all inside a single bordered card.
 *
 * The last row points to WhatsApp, Instagram and Facebook for real photos and videos. The
 * WhatsApp link is prefilled with the product title.
 *
 * Reuses the existing translations from `home.trust.*` and `product.realMediaCta`.
 *
 * Server component.
 */
export function PdpAssurance({ productTitle }: { productTitle: string }) {
  const tTrust = useTranslations("home.trust");
  const tProduct = useTranslations("product");
  const tWa = useTranslations("whatsapp");
  const number = getWhatsAppNumber();
  // Locale-aware prefilled message — Georgian customers shouldn't open a chat with a
  // pre-typed English greeting.
  const message = encodeURIComponent(tWa("productMessage", { title: productTitle }));
  const whatsappHref = `https://wa.me/${number}?text=${message}`;

  const items = [
    {
      icon: <Truck size={18} />,
      title: tTrust("shipping"),
      desc: tTrust("shippingDesc"),
    },
    {
      icon: <RotateCcw size={18} />,
      title: tTrust("returns"),
      desc: tTrust("returnsDesc"),
    },
    {
      icon: <CreditCard size={18} />,
      title: tTrust("payment"),
      desc: tTrust("paymentDesc"),
    },
  ];

  return (
    <div className="mt-6 overflow-hidden rounded-md border border-black/10">
      <ul className="divide-y divide-black/5">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-3 p-4">
            <span
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full"
              style={{ background: "var(--surface-elevated)" }}
            >
              {item.icon}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium leading-tight">{item.title}</p>
              <p className="text-xs opacity-60">{item.desc}</p>
            </div>
          </li>
        ))}
      </ul>

      {/* Last row: where to ask for real photos and videos. Three labelled buttons the size of
          the site's other controls rather than bare icons, so it is obvious what each opens.
          It replaced the "Got a question?" chat row — these are the same people, one tap away
          on the channels they already use. */}
      <div
        className="border-t border-black/10 p-4"
        style={{ background: "color-mix(in oklab, var(--color-brand-maroon) 6%, transparent)" }}
      >
        <p className="text-sm font-medium leading-snug">{tProduct("realMediaCta")}</p>
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {[
            { key: "whatsapp", href: whatsappHref, label: "WhatsApp", icon: <WhatsAppIcon size={16} /> },
            { key: "instagram", href: `https://instagram.com/${process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE ?? "Nitchiani.shop"}`, label: "Instagram", icon: <Instagram size={16} /> },
            { key: "facebook", href: BUSINESS.facebookUrl, label: "Facebook", icon: <Facebook size={16} /> },
          ].map((c) => (
            <li key={c.key}>
              <a
                href={c.href}
                target="_blank"
                rel="noreferrer noopener"
                className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-1 text-[12px] font-medium transition-colors hover:border-black/40"
              >
                <span className="flex-shrink-0 text-[var(--color-brand-maroon)]">{c.icon}</span>
                <span className="truncate">{c.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
