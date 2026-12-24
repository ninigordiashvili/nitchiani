"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { BLUR_DATA_URL, distinctImages } from "@/lib/images";
import type { ImageRef } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";
import { ImageLightbox } from "./ImageLightbox";
import { ZoomablePhoto } from "./ZoomablePhoto";
import { useSelection } from "./ProductSelection";

/** One empty array for every caller that passes none — a fresh `[]` per render would make the
 *  memo below recompute every time, and with it the photo this component announces. */
const NO_VARIANT_IMAGES: ImageRef[] = [];

export function ProductGallery({
  images,
  title,
  variantImages = NO_VARIANT_IMAGES,
}: {
  images: ImageRef[];
  title: string;
  /** Photos belonging to individual variants — see `variantPhotos`. */
  variantImages?: ImageRef[];
}) {
  const t = useTranslations("nav");
  const { photo, browse } = useSelection();
  const [lightbox, setLightbox] = useState(false);
  // Same rule as the quick-view sheet: a thumbnail rail is only worth showing when the shots
  // differ. Placeholder galleries pad themselves by repeating one photo, and a column of
  // identical thumbnails is noise that reads as a bug. Keeping both surfaces on one rule means
  // they can't disagree about whether a product "has" multiple images.
  // Variant photos join the strip after the product's own, so every colour is reachable from
  // the rail and picking one never reorders the thumbnails under the shopper's finger.
  const shots = useMemo(
    () => distinctImages([...images, ...variantImages]),
    [images, variantImages],
  );
  const active = Math.max(0, shots.findIndex((shot) => shot.url === photo));
  const current = shots[active];
  const setActive = (index: number) => browse(shots[index].url);

  return (
    <div className="lg:sticky lg:top-24 lg:flex lg:gap-4 lg:self-start">
      {shots.length > 1 ? (
        <ul className="no-scrollbar order-2 mt-3 flex gap-2 overflow-x-auto lg:order-1 lg:mt-0 lg:flex-col">
          {shots.map((img, i) => (
            // Keyed by position, not URL: a gallery may legitimately repeat the same shot,
            // and duplicate keys would make React reuse the wrong thumbnail on re-render.
            <li key={`${img.url}-${i}`}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-pressed={i === active}
                aria-label={t("showImage", { n: i + 1 })}
                className={cn(
                  "relative h-16 w-16 flex-shrink-0 overflow-hidden border bg-white transition-all",
                  i === active
                    ? "border-[var(--color-brand-ink)]"
                    // Matches the quick-view strip: a hairline edge and near-full opacity, so
                    // an unselected shot still reads as a thumbnail you can tap.
                    : "border-[var(--border-soft)] opacity-90 hover:border-[var(--color-brand-ink)] hover:opacity-100",
                )}
              >
                <Image
                  src={img.url}
                  alt={img.altText}
                  fill
                  sizes="64px"
                  placeholder="blur"
                  blurDataURL={BLUR_DATA_URL}
                  className="object-contain"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <ZoomablePhoto
        image={current}
        alt={current.altText || title}
        sizes="(min-width: 1024px) 50vw, 100vw"
        priority
        onOpen={() => setLightbox(true)}
        onNavigate={
          shots.length > 1
            ? (d) => setActive((active + d + shots.length) % shots.length)
            : undefined
        }
        className="order-1 aspect-square w-full self-start sm:aspect-[4/5] lg:order-2 lg:flex-1"
      />

      {lightbox ? (
        <ImageLightbox
          images={shots}
          index={active}
          title={title}
          onIndexChange={setActive}
          onClose={() => setLightbox(false)}
        />
      ) : null}
    </div>
  );
}
