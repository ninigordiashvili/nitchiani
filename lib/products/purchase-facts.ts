import type { Product, ProductVariant } from "@/lib/shopify/types";

export type PurchaseFact = { key: string; label: string; value: string };

const groups = [
  { key: "length", re: /^(length|სიგრძე)$/i },
  { key: "weight", re: /^(weight|წონა)$/i },
  { key: "pack-count", re: /^(pack[-_ ]?(count|quantity|size)|pieces[-_ ]?per[-_ ]?pack|pieces[-_ ]?in[-_ ]?pack|შეფუთვაში რაოდენობა|კონების რაოდენობა)$/i },
  { key: "texture", re: /^(texture|ტექსტურა)$/i },
];

/** Summarise known catalog data only; selected length/weight wins over product-wide values. */
export function purchaseFacts(
  product: Pick<Product, "attributes">,
  variant?: Pick<ProductVariant, "selectedOptions">,
): PurchaseFact[] {
  return groups.flatMap(({ key, re }) => {
    const attribute = product.attributes?.find((a) => re.test(a.key) || re.test(a.name));
    const option = variant?.selectedOptions.find((o) => re.test(o.name) && o.value.trim());
    if (option) {
      const value = attribute?.unit && /^\d+(?:[.,]\d+)?$/.test(option.value.trim())
        ? `${option.value.trim()} ${attribute.unit}`
        : option.value.trim();
      return [{ key, label: attribute?.name ?? option.name, value }];
    }
    const values = (attribute?.values ?? []).map((v) => v.trim()).filter(Boolean);
    return attribute && values.length ? [{ key, label: attribute.name, value: values.join(" / ") }] : [];
  });
}
