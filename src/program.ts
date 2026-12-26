import type { ProgramBlock } from "./types";
import { addDays, newId, toISODate } from "./storage";

// Haftalık program: saf hesaplar (I/O yok)

const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

// Ayın kaçıncı haftagünü (1–4); 5 = "son" sayılır
const nthOfMonth = (iso: string) => Math.ceil(Number(iso.slice(8)) / 7);
const isLastOfMonth = (iso: string) =>
  toISODate(addDays(iso, 7)).slice(0, 7) !== iso.slice(0, 7);

// Blok verilen günde görünür mü?
// Aylık tekrar haftagününü korur: "ayın 2. salısı"; 5. hafta ise ayın sonuncusu.
export function occursOn(b: ProgramBlock, iso: string): boolean {
  if (!b.day || iso < b.day || b.skip.includes(iso)) return false;
  if (iso === b.day) return true;
  if (b.repeat === "none" || (b.until && iso > b.until)) return false;
  const diff = dayDiff(b.day, iso);
  if (diff % 7 !== 0) return false;
  if (b.repeat === "weekly") return true;
  if (b.repeat === "biweekly") return diff % 14 === 0;
  const nth = nthOfMonth(b.day);
  return nth === 5 ? isLastOfMonth(iso) : nthOfMonth(iso) === nth;
}

export function dayBlocks(blocks: ProgramBlock[], iso: string): ProgramBlock[] {
  return blocks
    .filter((b) => occursOn(b, iso))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

// Tekrarlı bir bloğun ilk olmayan günü mü? (değişiklik yalnız ileriye uygulanır)
export const isLaterOccurrence = (b: ProgramBlock, occDay: string) =>
  b.repeat !== "none" && b.day !== null && occDay > b.day;

const endedBefore = (b: ProgramBlock, occDay: string): ProgramBlock => ({
  ...b,
  until: toISODate(addDays(occDay, -1)),
});

// Bloğu bir günün index'inci sırasına koy; değişen satırları döndür.
// `from` = mevcut bloğun sürüklenen/düzenlenen günü. Tekrarlı blok sonraki bir
// haftada değişirse seri o günden bölünür: geçmiş haftalar olduğu gibi kalır.
export function placeBlock(
  blocks: ProgramBlock[],
  next: ProgramBlock,
  from: string | null,
  day: string,
  index?: number
): ProgramBlock[] {
  const old = blocks.find((b) => b.id === next.id);
  const changed: ProgramBlock[] = [];
  const list = dayBlocks(blocks, day).filter((b) => b.id !== next.id);

  let placed: ProgramBlock;
  if (old && from && isLaterOccurrence(old, from)) {
    changed.push(endedBefore(old, from));
    placed = { ...next, id: newId(), day };
  } else {
    placed = { ...next, day };
  }
  if (placed.repeat === "none") {
    placed.until = null;
    placed.skip = [];
  } else if (from) {
    // Kaldırılmış günler seriyle birlikte kayar
    const shift = dayDiff(from, day);
    placed.skip = next.skip.filter((s) => s >= from).map((s) => toISODate(addDays(s, shift)));
  }

  // Sıra verilmemişse: saatliyse kendinden geç başlayanın önüne, değilse sona
  let at = index ?? -1;
  if (at < 0 && placed.start) at = list.findIndex((b) => b.start > placed.start);
  if (at < 0) at = list.length;
  list.splice(at, 0, placed);

  list.forEach((b, i) => {
    if (b === placed || b.position !== i + 1) changed.push({ ...b, position: i + 1 });
  });
  return changed;
}

// Yalnız gün içi sıra değişimi (seri bölünmez)
export function reorderBlock(
  blocks: ProgramBlock[],
  id: string,
  day: string,
  index: number
): ProgramBlock[] {
  const list = dayBlocks(blocks, day);
  const i = list.findIndex((b) => b.id === id);
  if (i < 0) return [];
  const [b] = list.splice(i, 1);
  list.splice(index, 0, b);
  return list
    .map((x, k) => ({ ...x, position: k + 1 }))
    .filter((x) => blocks.find((o) => o.id === x.id)?.position !== x.position);
}

// Silme: ilk gündeyse satır silinir, sonraki haftadaysa seri orada biter
export function endSeries(b: ProgramBlock, occDay: string): ProgramBlock | null {
  return isLaterOccurrence(b, occDay) ? endedBefore(b, occDay) : null;
}

// --- Süre / saat aralığı ---
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

// Gece yarısını aşan aralık da desteklenir (23:00 – 01:00 = 120 dk)
export const rangeMinutes = (start: string, end: string) =>
  (toMin(end) - toMin(start) + 1440) % 1440;

export function addMinutes(start: string, min: number): string {
  const t = (toMin(start) + min) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
