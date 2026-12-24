export function courierTime(speed: string | null, locale: string) {
  if (!speed || locale !== "ka") return speed;
  return speed
    .replace(/deliver(?:y)? tomorrow/gi, "ხვალ")
    .replace(/(\d+(?:\s*[-–]\s*\d+)?)\s*working days?(?: delivery)?/gi, "$1 სამუშაო დღე")
    .replace(/(\d+)\s*min(?:utes?)?\.?(?: delivery)?/gi, "$1 წუთი")
    .replace(/same day(?: delivery)?/gi, "დღეს")
    .replace(/[-–](?=\d)/g, "–")
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, "")
    .trim();
}
