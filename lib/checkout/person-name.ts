/**
 * The shop's contact name comes from EchoDesk as one string, in whichever script it was typed
 * ("Nini"), so on the Georgian site it read as English and the other way round. This writes a
 * name in the script of the page's language. Names only: a letter-by-letter mapping, no
 * attempt at the spelling a person might prefer.
 */
const LATIN_TO_KA: Record<string, string> = {
  a: "ა", b: "ბ", g: "გ", d: "დ", e: "ე", v: "ვ", z: "ზ", t: "თ", i: "ი", k: "კ", l: "ლ",
  m: "მ", n: "ნ", o: "ო", p: "პ", r: "რ", s: "ს", u: "უ", f: "ფ", q: "ქ", y: "ყ", c: "ც",
  j: "ჯ", h: "ჰ", w: "ვ", x: "ხ",
};
const DIGRAPHS_KA: Record<string, string> = {
  sh: "შ", ch: "ჩ", zh: "ჟ", kh: "ხ", gh: "ღ", ts: "ც", dz: "ძ", th: "თ", ph: "ფ",
};
const KA_TO_LATIN: Record<string, string> = {
  ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l",
  მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k",
  ღ: "gh", ყ: "q", შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h",
};

export function nameInScript(name: string, locale: string): string {
  if (locale === "ka") {
    if (!/[A-Za-z]/.test(name)) return name;
    return name.replace(/[A-Za-z]+/g, (word) => {
      const w = word.toLowerCase();
      let out = "";
      for (let i = 0; i < w.length; ) {
        const pair = DIGRAPHS_KA[w.slice(i, i + 2)];
        if (pair) { out += pair; i += 2; continue; }
        out += LATIN_TO_KA[w[i]] ?? w[i];
        i += 1;
      }
      return out;
    });
  }
  if (!/[Ⴀ-ჿ]/.test(name)) return name;
  return name.replace(/[Ⴀ-ჿ]+/g, (word) => {
    const latin = [...word].map((c) => KA_TO_LATIN[c] ?? c).join("");
    return latin.charAt(0).toUpperCase() + latin.slice(1);
  });
}
