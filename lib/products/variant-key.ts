import { parseEchoDeskGid } from "@/lib/echodesk/adapt";
import type { ProductVariant } from "@/lib/shopify/types";

/**
 * The short id a colour goes by in an address (`?variant=112`, `/c/112`). Its own module, not
 * the client component that uses it: the server builds page metadata from the same key.
 */
export const variantKey = (v: ProductVariant) => String(parseEchoDeskGid(v.id)?.id ?? v.id);
