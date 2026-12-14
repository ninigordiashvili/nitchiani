import Image from "next/image";
import { cn } from "@/lib/utils";

const LOGOS = {
  bog: { src: "/brand/bog.png", alt: "Bank of Georgia" },
  tbc: { src: "/brand/tbc.png", alt: "TBC Bank" },
} as const;

export type Bank = keyof typeof LOGOS;

/** The bank's own mark, in place of its name. `size` is the square side in px. */
export function BankLogo({ bank, size = 24, className }: { bank: Bank; size?: number; className?: string }) {
  const { src, alt } = LOGOS[bank];
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={cn("flex-shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}
