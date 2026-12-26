import { useEffect, useRef, useState } from "react";
import type { ProgramBlock } from "./types";
import { deleteProgramBlock, loadProgramBlocks, saveProgramBlocks } from "./db";
import { addDays, newId, toISODate } from "./storage";
import { endSeries, placeBlock, reorderBlock } from "./program";

// Pop-up hedefi: day dolu = takvimdeki gün, boş = kaydedilmiş blok (şablon)
export type ProgramTarget = { day: string | null; block: ProgramBlock | null };
// Sürüklenen kart: from boş = sağ paneldeki kaydedilmiş blok
export type ProgramDrag = { block: ProgramBlock; from: string | null };

// Program görünümünün durumu; tablo ve sağ panel aynı veriyi paylaşır.
// monday = null → program kapalı, veri yüklenmez.
export function useProgram(userId: string | null, monday: string | null) {
  const [blocks, setBlocks] = useState<ProgramBlock[]>([]);
  const [target, setTarget] = useState<ProgramTarget | null>(null);
  const [drag, setDrag] = useState<ProgramDrag | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Yazmalar sırayla gider; yükleme bekleyen yazmaların bitmesini bekler
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const edits = useRef(0);

  useEffect(() => {
    setBlocks([]);
    setTarget(null);
  }, [userId]);

  useEffect(() => {
    if (!userId || !monday) return;
    let alive = true;
    const load = async () => {
      await chain.current;
      const seen = edits.current;
      const list = await loadProgramBlocks(monday, toISODate(addDays(monday, 6)));
      if (!alive) return;
      // Yüklerken düzenleme yapıldıysa eski veriyle ezme, yeniden oku
      if (seen !== edits.current) return load();
      setBlocks(list);
      setErr(null);
    };
    load().catch((e) => alive && setErr("Program yüklenemedi: " + String(e?.message ?? e)));
    return () => {
      alive = false;
    };
  }, [userId, monday]);

  function write(job: () => Promise<void>) {
    edits.current++;
    chain.current = chain.current.then(job).then(
      () => setErr(null),
      (e) => setErr("Program kaydedilemedi: " + String(e?.message ?? e))
    );
  }

  function save(changed: ProgramBlock[]) {
    if (!userId || changed.length === 0) return;
    const ids = new Set(changed.map((b) => b.id));
    setBlocks((cur) => [...cur.filter((b) => !ids.has(b.id)), ...changed]);
    write(() => saveProgramBlocks(userId, changed));
  }

  const asTemplate = (b: ProgramBlock): ProgramBlock => ({ ...b, day: null, until: null, skip: [] });

  return {
    blocks,
    templates: blocks.filter((b) => b.day === null).sort((a, b) => a.name.localeCompare(b.name, "tr")),
    target,
    setTarget,
    drag,
    setDrag,
    err,
    // Takvime ekle / takvimdeki bloğu düzenle (düzenlemede sırası korunur)
    place(b: ProgramBlock, day: string, from: string | null, index?: number) {
      save(placeBlock(blocks, b, from, day, index));
    },
    // Kaydedilmiş bloğu düzenle
    saveTemplate: (b: ProgramBlock) => save([asTemplate(b)]),
    // Bloğun kopyasını sağ panele kaydet
    addTemplate: (b: ProgramBlock) => save([asTemplate({ ...b, id: newId() })]),
    // Sürükleneni günün index'inci sırasına bırak
    drop(day: string, index: number) {
      if (!drag) return;
      const { block, from } = drag;
      setDrag(null);
      if (from === null) save(placeBlock(blocks, { ...block, id: newId() }, null, day, index));
      else if (from === day) save(reorderBlock(blocks, block.id, day, index));
      else save(placeBlock(blocks, block, from, day, index));
    },
    // Tekrarlı bloğu yalnız bu günden kaldır; diğer haftalar kalır
    skipDay: (b: ProgramBlock, day: string) => save([{ ...b, skip: [...b.skip, day] }]),
    remove(b: ProgramBlock, day: string | null) {
      const ended = day ? endSeries(b, day) : null;
      if (ended) return save([ended]);
      setBlocks((cur) => cur.filter((x) => x.id !== b.id));
      write(() => deleteProgramBlock(b.id));
    },
  };
}
export type ProgramApi = ReturnType<typeof useProgram>;
