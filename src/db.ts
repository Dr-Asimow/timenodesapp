import { supabase } from "./supabase";
import type { ActivationEntry, ActivationSleep, DailyPlan, Goal, Habit, MusicPlaylist, MusicPlaylistItem, ProgramBlock, ProgramRepeat, Reminder, TimeBall, TodoItem, Topic, TopicMinute, TopicSeries, WeekData } from "./types";
import {
  isoWeekNumber,
  toISODate,
  addDays,
  mondayOf,
  emptyMinutes,
  emptyNotes,
  weeksOfYear,
} from "./storage";

// Çalışma kayıtları (süzgeç verilmezse tüm yıllar). Sunucu tek istekte en çok 1000 satır
// döndürdüğü için sayfa sayfa çekilir; yoksa eski yıllar sessizce eksik kalır.
async function loadAllWork<T>(
  cols: string,
  filter: { habitId?: string; from?: string; to?: string } = {}
): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    let q = supabase.from("topic_minutes").select(cols, { count: "exact" });
    if (filter.habitId) q = q.eq("habit_id", filter.habitId);
    if (filter.from) q = q.gte("day", filter.from);
    if (filter.to) q = q.lte("day", filter.to);
    const { data, error, count } = await q
      .order("id")
      .range(out.length, out.length + 999);
    if (error) throw error;
    const rows = (data ?? []) as unknown as T[];
    out.push(...rows);
    if (rows.length === 0 || out.length >= (count ?? 0)) return out;
  }
}

// Bir yılın hafta numarasına göre gün bazında çalışma dakikaları (Haftalar sayfası ısı haritası)
// Dönüş: { [haftaNo]: [Pzt, Sal, Çar, Per, Cum, Cmt, Paz] } (dakika)
export async function loadYearTotals(
  year: number
): Promise<Record<number, number[]>> {
  // Çalışma dakikaları tek defterden: topic_minutes (kategorili + kategorisiz NULL).
  // Aralık yılın haftalarına göredir: yılbaşına denk gelen hafta bölünmesin.
  const weeks = weeksOfYear(year);
  const rows = await loadAllWork<{ day: string; work_min: number }>("day,work_min", {
    from: weeks[0].startISO,
    to: toISODate(addDays(weeks[weeks.length - 1].startISO, 6)),
  });
  const map: Record<number, number[]> = {};
  for (const r of rows) {
    const d = new Date(r.day + "T00:00:00");
    const wk = isoWeekNumber(d);
    if (!map[wk]) map[wk] = [0, 0, 0, 0, 0, 0, 0];
    const dow = (d.getDay() + 6) % 7; // JS: 0=Paz → Pzt=0..Paz=6
    map[wk][dow] += r.work_min;
  }
  return map;
}

// İstatistik sayfası için yıl bazında özet
// Bir etkinliğin günlük zaman serisi (çizgi grafiği için). Günlük kırılım
// tutulur; haftalık/aylık görünümler client'ta bundan türetilir.
export type HabitSeries = {
  id: string;
  name: string;
  color: string | null;
  daily: Record<string, number>; // gün ISO (YYYY-MM-DD) → çalışma dk (tüm yıllar)
};

export type YearStats = {
  perWeek: Record<number, number>; // hafta no → toplam çalışma dk
  perHabit: { id: string; name: string; min: number; color: string | null }[]; // bu yıl, alışkanlık bazında çalışma dk (azalan)
  allTimePerHabit: { id: string; name: string; min: number; color: string | null }[]; // tüm zamanlar, alışkanlık bazında
  habitSeries: HabitSeries[]; // etkinlik bazında haftalık/aylık seri (çizgi grafiği)
  totalWork: number;
  totalBreak: number;
  activeDays: number; // çalışma>0 olan farklı gün sayısı
  bestDay: { day: string; min: number } | null;
};

export async function loadYearStats(year: number): Promise<YearStats> {
  // Çalışma dakikaları tek defterden (topic_minutes), mola dakikaları entries'ten.
  // Çalışma tüm yıllar için çekilir; yıla ait özetler aşağıda süzülür.
  const [entries, breakRes] = await Promise.all([
    loadAllWork<{ habit_id: string; day: string; work_min: number }>(
      "habit_id,day,work_min"
    ),
    supabase
      .from("entries")
      .select("break_min")
      .gte("day", `${year}-01-01`)
      .lte("day", `${year}-12-31`),
  ]);
  if (breakRes.error) throw breakRes.error;

  const { data: habitRows } = await supabase
    .from("habits")
    .select("id,name,color");
  const names = new Map<string, string>();
  const colors = new Map<string, string | null>();
  for (const h of (habitRows as { id: string; name: string; color: string | null }[]) ?? []) {
    names.set(h.id, h.name);
    colors.set(h.id, h.color);
  }

  const perWeek: Record<number, number> = {};
  const perHabitMin = new Map<string, number>();
  const dayWork = new Map<string, number>();
  // Etkinlik bazında günlük seri (gün ISO → dk)
  const seriesMap = new Map<string, Record<string, number>>();
  let totalWork = 0;
  let totalBreak = 0;

  // Toplam mola: entries'ten (kategorize edilmez)
  for (const b of (breakRes.data as { break_min: number }[]) ?? [])
    totalBreak += b.break_min;

  const allMap = new Map<string, number>();
  for (const e of entries) {
    allMap.set(e.habit_id, (allMap.get(e.habit_id) ?? 0) + e.work_min);
    let s = seriesMap.get(e.habit_id);
    if (!s) {
      s = {};
      seriesMap.set(e.habit_id, s);
    }
    s[e.day] = (s[e.day] ?? 0) + e.work_min;

    if (!e.day.startsWith(`${year}-`)) continue; // buradan sonrası yalnız seçili yıl
    totalWork += e.work_min;
    const d = new Date(e.day + "T00:00:00");
    const wk = isoWeekNumber(d);
    perWeek[wk] = (perWeek[wk] ?? 0) + e.work_min;
    perHabitMin.set(
      e.habit_id,
      (perHabitMin.get(e.habit_id) ?? 0) + e.work_min
    );
    dayWork.set(e.day, (dayWork.get(e.day) ?? 0) + e.work_min);
  }

  const perHabit = [...perHabitMin.entries()]
    .map(([id, min]) => ({ id, name: names.get(id) ?? "—", min, color: colors.get(id) ?? null }))
    .filter((x) => x.min > 0)
    .sort((a, b) => b.min - a.min);

  const habitSeries: HabitSeries[] = [...seriesMap.entries()]
    .map(([id, daily]) => ({
      id,
      name: names.get(id) ?? "—",
      color: colors.get(id) ?? null,
      daily,
    }))
    .filter((h) => Object.values(h.daily).some((v) => v > 0))
    .sort(
      (a, b) =>
        Object.values(b.daily).reduce((x, y) => x + y, 0) -
        Object.values(a.daily).reduce((x, y) => x + y, 0)
    );

  let activeDays = 0;
  let bestDay: { day: string; min: number } | null = null;
  for (const [day, min] of dayWork) {
    if (min > 0) activeDays++;
    if (!bestDay || min > bestDay.min) bestDay = { day, min };
  }

  // Tüm zamanlar dağılımı (yıl filtresi olmadan, alışkanlık bazında toplam)
  const allTimePerHabit = [...allMap.entries()]
    .map(([id, min]) => ({ id, name: names.get(id) ?? "—", min, color: colors.get(id) ?? null }))
    .filter((x) => x.min > 0)
    .sort((a, b) => b.min - a.min);

  return { perWeek, perHabit, allTimePerHabit, habitSeries, totalWork, totalBreak, activeDays, bestDay };
}

// Bir haftanın (Pazartesi ISO) alışkanlık bazında toplam çalışma dk'sı
export async function loadHabitTotalsForWeek(
  startDateISO: string
): Promise<Record<string, number>> {
  const endISO = toISODate(addDays(startDateISO, 6));
  // Çalışma dakikaları tek defterden: topic_minutes (kategorili + kategorisiz NULL).
  const { data, error } = await supabase
    .from("topic_minutes")
    .select("habit_id,work_min")
    .gte("day", startDateISO)
    .lte("day", endISO);
  if (error) throw error;
  const map: Record<string, number> = {};
  for (const r of (data as { habit_id: string; work_min: number }[]) ?? [])
    map[r.habit_id] = (map[r.habit_id] ?? 0) + r.work_min;
  return map;
}

// Yeni kullanıcıya kopyalanan genel varsayılan etkinlikler
const DEFAULT_HABITS = ["Mesai", "Ders", "Egzersiz", "Meditasyon"];

// --- Auth (e-posta ile giriş) ----------------------------------------

// Kayıt: gerçek e-posta + şifre + görünen ad.
// Profil (display_name + benzersiz friend_code) DB trigger'ı ile oluşur.
export async function signUp(
  email: string,
  password: string,
  displayName: string
) {
  const mail = email.trim();
  const name = displayName.trim();
  if (!mail) throw new Error("E-posta boş olamaz.");
  if (!name) throw new Error("Görünen ad boş olamaz.");
  const { data, error } = await supabase.auth.signUp({
    email: mail,
    password,
    options: {
      data: { display_name: name },
      // Onay linkine tıklayınca kullanıcı uygulamaya geri dönsün
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  // Onay e-postası akışında session null döner → onay bekleniyor demektir.
  return { needsConfirm: !data.session };
}

export async function signIn(email: string, password: string) {
  const mail = email.trim();
  if (!mail) throw new Error("E-posta boş olamaz.");
  const { error } = await supabase.auth.signInWithPassword({
    email: mail,
    password,
  });
  if (error) throw error;
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

// Oturum sahibinin benzersiz arkadaş kodu (UID) — profiles'tan
export async function loadMyFriendCode(): Promise<string | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("friend_code")
    .maybeSingle();
  if (error) return null;
  return (data?.friend_code as string) ?? null;
}

// ── Time coin cüzdanı (bkz. 0026_coins.sql) ─────────────────────────
export type CoinWallet = { coins: number; pending: number };

function walletFrom(data: unknown): CoinWallet {
  const r = (Array.isArray(data) ? data[0] : data) as Partial<CoinWallet> | null;
  return { coins: r?.coins ?? 0, pending: r?.pending ?? 0 };
}

export async function loadCoinWallet(): Promise<CoinWallet> {
  const { data, error } = await supabase
    .from("coin_wallets")
    .select("coins,pending")
    .maybeSingle();
  if (error) throw error;
  return walletFrom(data);
}

// Odak dakikası kadar bekleyen coin ekler (sunucu 500 ile sınırlar)
export async function addPendingCoins(amount: number): Promise<CoinWallet> {
  const { data, error } = await supabase.rpc("add_pending_coins", { amount });
  if (error) throw error;
  return walletFrom(data);
}

// Bekleyen coin'i ana bakiyeye aktarır
export async function harvestCoins(): Promise<CoinWallet> {
  const { data, error } = await supabase.rpc("harvest_coins");
  if (error) throw error;
  return walletFrom(data);
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function deleteOwnAccount(email: string, password: string) {
  const { error: authErr } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (authErr) throw new Error("Şifre doğrulanamadı.");

  const { error } = await supabase.rpc("delete_own_account");
  if (error) throw new Error("Hesap silinemedi: " + error.message);
}

// Kullanıcı kendi eklediği ilk alışkanlığı oluşturduğunda tebrik e-postasını tetikler.
// Tek-seferlik garanti Edge Function tarafında (profiles.congrats_email_sent) sağlanır;
// burada hatayı sessizce yutarız ki kayıt akışını ve UI'ı etkilemesin.
export async function sendCongratsEmail() {
  try {
    await supabase.functions.invoke("congrats-email");
  } catch {
    /* sessizce geç */
  }
}

// Görünen adı güncelle: auth metadata (session anında) + profiles (arkadaş listesi)
export async function updateDisplayName(name: string) {
  const v = name.trim();
  const { error } = await supabase.auth.updateUser({
    data: { display_name: v },
  });
  if (error) throw error;
  // profiles.display_name'i de güncelle (ileride arkadaşların görmesi için)
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await supabase
      .from("profiles")
      .update({ display_name: v })
      .eq("id", data.user.id);
  }
}

// Şifre değiştir (oturum açık kullanıcı)
export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

// Avatar/kart görselini Storage'a yükle → public URL'i metadata'ya yaz, URL döndür
export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const path = `${userId}/avatar`; // sabit yol (upsert ile eski görsel ezilir)
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, file, { upsert: true, cacheControl: "3600" });
  if (error) throw error;
  const { data } = supabase.storage.from("avatars").getPublicUrl(path);
  const url = `${data.publicUrl}?t=${Date.now()}`; // önbellek kırıcı
  const { error: e2 } = await supabase.auth.updateUser({
    data: { avatar_url: url },
  });
  if (e2) throw e2;
  return url;
}

// Not görselini Storage'a yükle → public URL döndür (benzersiz dosya adı).
// Not: not silindiğinde Storage'daki görsel yetim kalır; temizlik v1 kapsamı dışı.
export async function uploadNoteImage(userId: string, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("note-images")
    .upload(path, file, {
      upsert: false,
      cacheControl: "31536000",
      contentType: file.type || undefined,
    });
  if (error) throw error;
  const { data } = supabase.storage.from("note-images").getPublicUrl(path);
  return data.publicUrl; // benzersiz ad → önbellek kırıcıya gerek yok
}

export async function currentUsername(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  const u = data.user;
  if (!u) return null;
  return (u.user_metadata?.username as string) ?? u.email?.split("@")[0] ?? "kullanıcı";
}

// --- Veri ------------------------------------------------------------

type HabitRow = {
  id: string;
  name: string;
  position: number;
  color: string | null;
  icon?: string | null;
};
type DayNoteRow = { day: string; note: string | null };

// Belirtilen haftanın (Pazartesi ISO) verisini WeekData olarak yükler.
// Yeni kullanıcıda alışkanlık yoksa varsayılanları tohumlar.
export async function loadWeek(startDateISO: string): Promise<WeekData> {
  let { data: habitRows, error: hErr } = await supabase
    .from("habits")
    .select("id,name,position,color,icon")
    .eq("archived", false)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (hErr) throw hErr;

  if (!habitRows || habitRows.length === 0) {
    await seedDefaultHabits();
    const r = await supabase
      .from("habits")
      .select("id,name,position,color,icon")
      .eq("archived", false)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    habitRows = r.data ?? [];
  }

  const habits: Habit[] = (habitRows as HabitRow[]).map((h) => ({
    id: h.id,
    name: h.name,
    color: h.color ?? null,
    icon: h.icon ?? null,
  }));

  const endISO = toISODate(addDays(startDateISO, 6));
  // Mola + not: entries. Çalışma: tek defterden (topic_minutes; kategorili + kategorisiz NULL).
  const [entryRes, workRes] = await Promise.all([
    supabase
      .from("entries")
      .select("habit_id,day,break_min,note")
      .gte("day", startDateISO)
      .lte("day", endISO),
    supabase
      .from("topic_minutes")
      .select("habit_id,day,work_min")
      .gte("day", startDateISO)
      .lte("day", endISO),
  ]);
  if (entryRes.error) throw entryRes.error;
  if (workRes.error) throw workRes.error;

  const minutes = emptyMinutes(habits);
  const breaks = emptyMinutes(habits);
  const notes = emptyNotes(habits);
  // Mola + not
  for (const e of (entryRes.data as { habit_id: string; day: string; break_min: number; note: string | null }[]) ?? []) {
    const idx = dayIndex(startDateISO, e.day);
    if (idx < 0 || idx > 6) continue;
    if (breaks[e.habit_id]) breaks[e.habit_id][idx] = e.break_min;
    if (notes[e.habit_id]) notes[e.habit_id][idx] = e.note ?? null;
  }
  // Çalışma: hücre = o (etkinlik, gün) topic_minutes satırlarının toplamı
  for (const t of (workRes.data as { habit_id: string; day: string; work_min: number }[]) ?? []) {
    const idx = dayIndex(startDateISO, t.day);
    if (idx < 0 || idx > 6) continue;
    if (minutes[t.habit_id]) minutes[t.habit_id][idx] += t.work_min;
  }

  // Gün notları
  const { data: dayNoteRows, error: dErr } = await supabase
    .from("day_notes")
    .select("day,note")
    .gte("day", startDateISO)
    .lte("day", endISO);
  if (dErr) throw dErr;
  const dayNotes: (string | null)[] = [null, null, null, null, null, null, null];
  for (const d of (dayNoteRows as DayNoteRow[]) ?? []) {
    const idx = dayIndex(startDateISO, d.day);
    if (idx >= 0 && idx <= 6) dayNotes[idx] = d.note ?? null;
  }

  const monday = new Date(startDateISO + "T00:00:00");
  return {
    weekNumber: isoWeekNumber(monday),
    year: monday.getFullYear(),
    startDate: startDateISO,
    habits,
    minutes,
    breaks,
    notes,
    dayNotes,
  };
}

function dayIndex(startISO: string, dayISO: string): number {
  const a = new Date(startISO + "T00:00:00").getTime();
  const b = new Date(dayISO + "T00:00:00").getTime();
  return Math.round((b - a) / 86400000);
}

export async function seedDefaultHabits() {
  const rows = DEFAULT_HABITS.map((name, i) => ({ name, position: i }));
  const { error } = await supabase.from("habits").insert(rows);
  if (error) throw error;
}

export async function insertHabit(
  id: string,
  name: string,
  position: number,
  icon: string | null = null
) {
  const { error } = await supabase
    .from("habits")
    .insert({ id, name, position, icon });
  if (error) throw error;
}

export async function deleteHabit(id: string) {
  const { error } = await supabase.from("habits").delete().eq("id", id);
  if (error) throw error;
}

// Bir etkinliği arşivle: geçmiş kayıtları (entries, konular) silmeden listeden gizle
export async function archiveHabit(id: string) {
  const { error } = await supabase
    .from("habits")
    .update({ archived: true })
    .eq("id", id);
  if (error) throw error;
}

// Arşivlenmiş bir etkinliği geri getir (geçmişiyle birlikte)
export async function unarchiveHabit(id: string) {
  const { error } = await supabase
    .from("habits")
    .update({ archived: false })
    .eq("id", id);
  if (error) throw error;
}

// Arşivlenmiş etkinlikleri listele
export async function loadArchivedHabits(): Promise<Habit[]> {
  const { data, error } = await supabase
    .from("habits")
    .select("id,name,color,icon")
    .eq("archived", true)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data as HabitRow[]) ?? []).map((h) => ({
    id: h.id,
    name: h.name,
    color: h.color ?? null,
    icon: h.icon ?? null,
  }));
}

// Bir alışkanlığın sıralama pozisyonunu güncelle (sürükle-bırak yeniden sıralama)
export async function updateHabitPosition(id: string, position: number) {
  const { error } = await supabase
    .from("habits")
    .update({ position })
    .eq("id", id);
  if (error) throw error;
}

// Bir alışkanlığın rengini güncelle (null = varsayılan accent rengi)
export async function updateHabitColor(id: string, color: string | null) {
  const { error } = await supabase
    .from("habits")
    .update({ color })
    .eq("id", id);
  if (error) throw error;
}

// Bir alışkanlığın ikonunu güncelle (null = ikon yok, renk noktası göster)
export async function updateHabitIcon(id: string, icon: string | null) {
  const { error } = await supabase
    .from("habits")
    .update({ icon })
    .eq("id", id);
  if (error) throw error;
}

// Bir alışkanlığın adını güncelle
export async function updateHabitName(id: string, name: string) {
  const { error } = await supabase
    .from("habits")
    .update({ name })
    .eq("id", id);
  if (error) throw error;
}

// Bir hücrenin (habit + tarih) MOLA ve aktivite notunu yazar.
// Çalışma dakikası ARTIK entries'e yazılmaz (tek defter: topic_minutes); work_min
// sütununa dokunulmaz (eski değer yedek olarak kalır).
export async function upsertEntry(
  habitId: string,
  dayISO: string,
  breakMin: number,
  note: string | null
) {
  const { error } = await supabase.from("entries").upsert(
    {
      habit_id: habitId,
      day: dayISO,
      break_min: breakMin,
      note,
    },
    { onConflict: "habit_id,day" }
  );
  if (error) throw error;
}

// --- Günlük gündem / yapılacaklar (to-do) ----------------------------

type TodoRow = {
  id: string;
  day: string;
  habit_id: string | null;
  title: string;
  done: boolean;
  position: number;
  description?: string | null;
  difficulty?: string | null;
  deadline?: string | null;
};

const toTodo = (r: TodoRow): TodoItem => ({
  id: r.id,
  day: r.day,
  habitId: r.habit_id,
  title: r.title,
  done: r.done,
  position: r.position,
  description: r.description ?? null,
  difficulty: (r.difficulty as TodoItem["difficulty"]) ?? null,
  deadline: r.deadline ?? null,
});

// Bir günün gündem öğelerini yükle (sıralı)
export async function loadDayTodos(dayISO: string): Promise<TodoItem[]> {
  const { data, error } = await supabase
    .from("todos")
    .select("id,day,habit_id,title,done,position,description,difficulty,deadline")
    .eq("day", dayISO)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data as TodoRow[]) ?? []).map(toTodo);
}

// Serbest to-do için ek alanlar (açıklama / zorluk / deadline) — hepsi opsiyonel
export type TodoExtra = {
  description?: string | null;
  difficulty?: TodoItem["difficulty"];
  deadline?: string | null;
};

// Gündem öğesi ekle (alışkanlık bağlı: habitId dolu / serbest todo: title)
export async function addTodo(
  userId: string,
  dayISO: string,
  habitId: string | null,
  title: string,
  position: number,
  extra?: TodoExtra
): Promise<TodoItem> {
  const { data, error } = await supabase
    .from("todos")
    .insert({
      user_id: userId,
      day: dayISO,
      habit_id: habitId,
      title,
      position,
      description: extra?.description ?? null,
      difficulty: extra?.difficulty ?? null,
      deadline: extra?.deadline ?? null,
    })
    .select("id,day,habit_id,title,done,position,description,difficulty,deadline")
    .single();
  if (error) throw error;
  return toTodo(data as TodoRow);
}

export async function setTodoDone(id: string, done: boolean) {
  const { error } = await supabase.from("todos").update({ done }).eq("id", id);
  if (error) throw error;
}

export async function deleteTodo(id: string) {
  const { error } = await supabase.from("todos").delete().eq("id", id);
  if (error) throw error;
}

// Tarih aralığındaki serbest to-do'lar (takvim görünümü için; habit bağlı olanlar hariç)
export async function loadTodosInRange(fromISO: string, toISO: string): Promise<TodoItem[]> {
  const { data, error } = await supabase
    .from("todos")
    .select("id,day,habit_id,title,done,position,description,difficulty,deadline")
    .gte("day", fromISO)
    .lte("day", toISO)
    .is("habit_id", null)
    .order("day", { ascending: true })
    .order("position", { ascending: true });
  if (error) throw error;
  return ((data as TodoRow[]) ?? []).map(toTodo);
}

// Günü geçmiş, yapılmamış serbest to-do'lar ("Geciken" bölümü için)
export async function loadOverdueTodos(beforeISO: string): Promise<TodoItem[]> {
  const { data, error } = await supabase
    .from("todos")
    .select("id,day,habit_id,title,done,position,description,difficulty,deadline")
    .lt("day", beforeISO)
    .eq("done", false)
    .is("habit_id", null)
    .order("day", { ascending: true });
  if (error) throw error;
  return ((data as TodoRow[]) ?? []).map(toTodo);
}

// To-do'yu başka bir güne taşı (geciken → bugüne)
export async function updateTodoDay(id: string, dayISO: string) {
  const { error } = await supabase.from("todos").update({ day: dayISO }).eq("id", id);
  if (error) throw error;
}

// --- Not sayfaları (Notion benzeri, blok-tabanlı / Tiptap JSON) -------

export type PageDoc = Record<string, unknown>;
export type Page = {
  id: string;
  title: string;
  content: PageDoc | null;
  day: string | null;
};

type PageRow = {
  id: string;
  title: string;
  content: PageDoc | null;
  day: string | null;
};

// Bir güne ait not sayfasını yükle (yoksa null)
export async function loadDayPage(dayISO: string): Promise<Page | null> {
  const { data, error } = await supabase
    .from("pages")
    .select("id,title,content,day")
    .eq("day", dayISO)
    .maybeSingle();
  if (error) throw error;
  return (data as PageRow) ?? null;
}

// Bir güne ait not sayfasını kaydet.
// Not: pages tablosundaki tekil indeks "kısmi" (where day is not null) olduğu için
// kolon-bazlı ON CONFLICT (upsert) eşleşmiyor (42P10). Bu yüzden önce var olan satırı
// bulup güncelliyor, yoksa ekliyoruz.
export async function saveDayPage(
  userId: string,
  dayISO: string,
  title: string,
  content: PageDoc
): Promise<void> {
  const { data: existing, error: selErr } = await supabase
    .from("pages")
    .select("id")
    .eq("day", dayISO)
    .is("habit_id", null)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) {
    const { error } = await supabase
      .from("pages")
      .update({ title, content })
      .eq("id", (existing as { id: string }).id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("pages")
      .insert({ user_id: userId, day: dayISO, title, content });
    if (error) throw error;
  }
}

// Bir etkinliğe ait sayfayı yükle (yoksa null) — günden bağımsız, kalıcı
export async function loadHabitPage(habitId: string): Promise<Page | null> {
  const { data, error } = await supabase
    .from("pages")
    .select("id,title,content,day")
    .eq("habit_id", habitId)
    .maybeSingle();
  if (error) throw error;
  return (data as PageRow) ?? null;
}

// Bir etkinliğe ait sayfayı kaydet.
// (Aynı kısmi indeks nedeniyle upsert yerine önce-seç-sonra-güncelle/ekle deseni.)
export async function saveHabitPage(
  userId: string,
  habitId: string,
  title: string,
  content: PageDoc
): Promise<void> {
  const { data: existing, error: selErr } = await supabase
    .from("pages")
    .select("id")
    .eq("habit_id", habitId)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) {
    const { error } = await supabase
      .from("pages")
      .update({ title, content })
      .eq("id", (existing as { id: string }).id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("pages")
      .insert({ user_id: userId, habit_id: habitId, title, content });
    if (error) throw error;
  }
}

// --- Etkinliğe bağlı çoklu not sayfaları (Notlar sayfası) ------------------
export type HabitPageMeta = { id: string; title: string };

// Bir etkinliğin not sayfalarını (id + başlık) sıraya göre listele
export async function listHabitPages(habitId: string): Promise<HabitPageMeta[]> {
  const { data, error } = await supabase
    .from("pages")
    .select("id,title,position,created_at")
    .eq("habit_id", habitId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data as { id: string; title: string }[]) ?? []).map((p) => ({
    id: p.id,
    title: p.title,
  }));
}

// Etkinliğe yeni boş bir not sayfası ekle, oluşan sayfanın id'sini döndür
export async function createHabitPage(
  userId: string,
  habitId: string,
  position: number,
  title: string
): Promise<string> {
  const { data, error } = await supabase
    .from("pages")
    .insert({ user_id: userId, habit_id: habitId, title, content: {}, position })
    .select("id")
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

// Belirli bir not sayfasını id ile yükle
export async function loadPageById(id: string): Promise<Page | null> {
  const { data, error } = await supabase
    .from("pages")
    .select("id,title,content,day")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as PageRow) ?? null;
}

// Belirli bir not sayfasını id ile kaydet
export async function savePageById(
  id: string,
  title: string,
  content: PageDoc
): Promise<void> {
  const { error } = await supabase
    .from("pages")
    .update({ title, content })
    .eq("id", id);
  if (error) throw error;
}

// Bir not sayfasını sil
export async function deletePageById(id: string): Promise<void> {
  const { error } = await supabase.from("pages").delete().eq("id", id);
  if (error) throw error;
}

// Tek bir günün notunu oku (takvim popup'ı için)
export async function loadDayNote(dayISO: string): Promise<string> {
  const { data, error } = await supabase
    .from("day_notes")
    .select("note")
    .eq("day", dayISO)
    .maybeSingle();
  if (error) throw error;
  return (data as { note: string | null } | null)?.note ?? "";
}

// Gün notu (tarih bazında) yaz
export async function setDayNote(
  userId: string,
  dayISO: string,
  note: string
) {
  const { error } = await supabase
    .from("day_notes")
    .upsert(
      { user_id: userId, day: dayISO, note },
      { onConflict: "user_id,day" }
    );
  if (error) throw error;
}

// --- Günlük hedefler (goals) -------------------------------------------

export async function loadGoals(dayISO: string): Promise<Goal[]> {
  const { data, error } = await supabase
    .from("goals")
    .select("id,day,text")
    .eq("day", dayISO)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Goal[];
}

export async function addGoal(
  userId: string,
  dayISO: string,
  text: string
): Promise<Goal> {
  const { data, error } = await supabase
    .from("goals")
    .insert({ user_id: userId, day: dayISO, text })
    .select("id,day,text")
    .single();
  if (error) throw error;
  return data as Goal;
}

export async function deleteGoal(id: string): Promise<void> {
  const { error } = await supabase.from("goals").delete().eq("id", id);
  if (error) throw error;
}

// --- Hatırlatıcılar (reminders) ----------------------------------------

export async function loadReminders(userId: string): Promise<Reminder[]> {
  const { data, error } = await supabase
    .from("reminders")
    .select("*")
    .eq("user_id", userId)
    .order("target_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    title: r.title as string,
    description: (r.description as string) ?? null,
    target_at: r.target_at as string,
  }));
}

export async function addReminder(
  userId: string,
  title: string,
  targetAt: string,
  description?: string
): Promise<Reminder> {
  const row: Record<string, unknown> = { user_id: userId, title, target_at: targetAt };
  if (description) row.description = description;
  const { data, error } = await supabase
    .from("reminders")
    .insert(row)
    .select("*")
    .single();
  if (error) throw error;
  const r = data as Record<string, unknown>;
  return {
    id: r.id as string,
    title: r.title as string,
    description: (r.description as string) ?? null,
    target_at: r.target_at as string,
  };
}

export async function deleteReminder(id: string): Promise<void> {
  const { error } = await supabase.from("reminders").delete().eq("id", id);
  if (error) throw error;
}

// --- Günlük plan (daily_plans) ----------------------------------------

// Bir günün planı; o gün hiç açılmamışsa null
export async function loadDailyPlan(dayISO: string): Promise<DailyPlan | null> {
  const { data, error } = await supabase
    .from("daily_plans")
    .select("day,balls,opened")
    .eq("day", dayISO)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as { day: string; balls: TimeBall[] | null; opened: boolean };
  return { day: r.day, balls: r.balls ?? [], opened: r.opened };
}

// Planı yaz (satır yoksa oluşturur → o gün "açıldı" sayılır)
export async function saveDailyPlan(
  userId: string,
  dayISO: string,
  balls: TimeBall[]
): Promise<void> {
  const { error } = await supabase.from("daily_plans").upsert(
    {
      user_id: userId,
      day: dayISO,
      balls,
      opened: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,day" }
  );
  if (error) throw error;
}

// ── Müzik listeleri (music_playlists + music_playlist_items) ────────

export async function loadMusicPlaylists(userId: string): Promise<MusicPlaylist[]> {
  const { data, error } = await supabase
    .from("music_playlists")
    .select("id,name,position")
    .eq("user_id", userId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as { id: string; name: string; position: number }[]).map(
    (r) => ({ id: r.id, name: r.name, position: r.position })
  );
}

export async function loadMusicPlaylistItems(
  userId: string
): Promise<MusicPlaylistItem[]> {
  const { data, error } = await supabase
    .from("music_playlist_items")
    .select("id,playlist_id,video_id,title,position")
    .eq("user_id", userId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (
    (data ?? []) as {
      id: string;
      playlist_id: string;
      video_id: string;
      title: string;
      position: number;
    }[]
  ).map((r) => ({
    id: r.id,
    playlistId: r.playlist_id,
    videoId: r.video_id,
    title: r.title,
    position: r.position,
  }));
}

export async function createMusicPlaylist(
  userId: string,
  name: string,
  position: number
): Promise<MusicPlaylist> {
  const { data, error } = await supabase
    .from("music_playlists")
    .insert({ user_id: userId, name, position })
    .select("id,name,position")
    .single();
  if (error) throw error;
  const r = data as { id: string; name: string; position: number };
  return { id: r.id, name: r.name, position: r.position };
}

export async function renameMusicPlaylist(id: string, name: string): Promise<void> {
  const { error } = await supabase
    .from("music_playlists")
    .update({ name })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteMusicPlaylist(id: string): Promise<void> {
  // Liste silinince şarkıları da (on delete cascade) silinir
  const { error } = await supabase.from("music_playlists").delete().eq("id", id);
  if (error) throw error;
}

export async function addMusicPlaylistItem(
  userId: string,
  playlistId: string,
  videoId: string,
  title: string,
  position: number
): Promise<MusicPlaylistItem> {
  // Aynı şarkı aynı listeye ikinci kez eklenirse üzerine yazılır
  const { data, error } = await supabase
    .from("music_playlist_items")
    .upsert(
      { playlist_id: playlistId, user_id: userId, video_id: videoId, title, position },
      { onConflict: "playlist_id,video_id" }
    )
    .select("id,playlist_id,video_id,title,position")
    .single();
  if (error) throw error;
  const r = data as {
    id: string;
    playlist_id: string;
    video_id: string;
    title: string;
    position: number;
  };
  return {
    id: r.id,
    playlistId: r.playlist_id,
    videoId: r.video_id,
    title: r.title,
    position: r.position,
  };
}

export async function removeMusicPlaylistItem(id: string): Promise<void> {
  const { error } = await supabase
    .from("music_playlist_items")
    .delete()
    .eq("id", id);
  if (error) throw error;
}

export async function updateMusicItemPosition(
  id: string,
  position: number
): Promise<void> {
  const { error } = await supabase
    .from("music_playlist_items")
    .update({ position })
    .eq("id", id);
  if (error) throw error;
}

// ── Konular (etkinliğe bağlı kalıcı) ───────────────────────────────

export async function loadTopics(habitId: string): Promise<Topic[]> {
  const { data, error } = await supabase
    .from("topics")
    .select("id,habit_id,name")
    .eq("habit_id", habitId)
    .eq("archived", false)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data as { id: string; habit_id: string; name: string }[]) ?? []).map(
    (r) => ({ id: r.id, habitId: r.habit_id, name: r.name })
  );
}

export async function addTopic(
  userId: string,
  habitId: string,
  name: string
): Promise<Topic> {
  // Aynı adla kaldırılmış konu varsa yenisini açma, onu geri getir (geçmişiyle devam etsin)
  const old = await supabase
    .from("topics")
    .select("id")
    .eq("habit_id", habitId)
    .eq("name", name)
    .eq("archived", true)
    .limit(1);
  if (old.error) throw old.error;
  const oldId = (old.data as { id: string }[])[0]?.id;
  if (oldId) {
    const { error } = await supabase
      .from("topics")
      .update({ archived: false })
      .eq("id", oldId);
    if (error) throw error;
    return { id: oldId, habitId, name };
  }
  const { data, error } = await supabase
    .from("topics")
    .insert({ user_id: userId, habit_id: habitId, name })
    .select("id,habit_id,name")
    .single();
  if (error) throw error;
  const r = data as { id: string; habit_id: string; name: string };
  return { id: r.id, habitId: r.habit_id, name: r.name };
}

export async function renameTopic(id: string, name: string): Promise<void> {
  const { error } = await supabase.from("topics").update({ name }).eq("id", id);
  if (error) throw error;
}

// Konuyu ileriye dönük kaldır. Satır SİLİNMEZ: silinirse geçmiş süreleri de gider.
export async function archiveTopic(id: string): Promise<void> {
  const { error } = await supabase
    .from("topics")
    .update({ archived: true })
    .eq("id", id);
  if (error) throw error;
}

// Bir hücrenin (habit + gün) tüm çalışma kayıtlarını siler (kategorili + kategorisiz).
// Ör. ileri tarihe eski bir sayaçtan yanlış yazılmış süreyi sıfırlamak için.
export async function clearCellWork(habitId: string, dayISO: string): Promise<void> {
  const { error } = await supabase
    .from("topic_minutes")
    .delete()
    .eq("habit_id", habitId)
    .eq("day", dayISO);
  if (error) throw error;
}

// Bir hücrenin belirli gündeki çalışma dakikasını ekler/çıkarır (yoksa oluşturur,
// 0'ın altına düşmez). topicId NULL ise "kategorisiz/temel" satırıdır.
export async function addTopicMinutes(
  userId: string,
  habitId: string,
  dayISO: string,
  topicId: string | null,
  deltaMin: number
): Promise<void> {
  if (deltaMin === 0) return;
  // Mevcut satırı bul: kategorili → topic_id'ye göre; kategorisiz → (habit_id, day, topic_id IS NULL)
  let sel = supabase
    .from("topic_minutes")
    .select("id,work_min")
    .eq("habit_id", habitId)
    .eq("day", dayISO);
  sel = topicId ? sel.eq("topic_id", topicId) : sel.is("topic_id", null);
  const { data } = await sel.maybeSingle();
  if (data) {
    const row = data as { id: string; work_min: number };
    await supabase
      .from("topic_minutes")
      .update({ work_min: Math.max(0, row.work_min + deltaMin) })
      .eq("id", row.id);
  } else if (deltaMin > 0) {
    await supabase.from("topic_minutes").insert({
      user_id: userId,
      habit_id: habitId,
      day: dayISO,
      topic_id: topicId,
      work_min: deltaMin,
    });
  }
}

// Bir hücrenin (habit + gün) konu bazında süre kırılımı (azalan)
export async function loadTopicMinutes(
  habitId: string,
  dayISO: string
): Promise<TopicMinute[]> {
  const { data, error } = await supabase
    .from("topic_minutes")
    .select("topic_id,work_min,topics(name)")
    .eq("habit_id", habitId)
    .eq("day", dayISO)
    .not("topic_id", "is", null); // kategorisiz (NULL) satır "Konusuz" olarak ayrı hesaplanır
  if (error) throw error;
  // PostgREST embed'i obje veya tek-elemanlı dizi döndürebilir; ikisini de karşıla
  return (((data ?? []) as any[]))
    .map((r) => ({
      topicId: r.topic_id,
      name: (Array.isArray(r.topics) ? r.topics[0]?.name : r.topics?.name) ?? "—",
      min: r.work_min as number,
    }))
    .filter((t) => t.min > 0)
    .sort((a, b) => b.min - a.min);
}

// Habit bazında konu serileri (istatistik dağılımı için). Konusuz (topic_id NULL)
// satırlar burada YER ALMAZ — Stats onları "habit toplamı − konular" farkından
// hesaplar. Günlük kırılım (tüm yıllar) + tüm-zamanlar toplamı birlikte döner; böylece
// hafta/ay/yıl/tüm aralık filtresi tek veriden hesaplanabilir.
export async function loadTopicStats(): Promise<Record<string, TopicSeries[]>> {
  const rows = await loadAllWork<any>("habit_id,topic_id,day,work_min,topics(name)");

  const byHabit = new Map<string, Map<string, TopicSeries>>();
  const nameOf = (r: any): string =>
    (Array.isArray(r.topics) ? r.topics[0]?.name : r.topics?.name) ?? "—";
  function ensure(habitId: string, topicId: string, name: string): TopicSeries {
    let m = byHabit.get(habitId);
    if (!m) { m = new Map(); byHabit.set(habitId, m); }
    let s = m.get(topicId);
    if (!s) { s = { topicId, name, daily: {}, allMin: 0 }; m.set(topicId, s); }
    return s;
  }

  for (const r of rows) {
    if (r.topic_id == null) continue;
    const s = ensure(r.habit_id, r.topic_id, nameOf(r));
    s.allMin += r.work_min;
    s.daily[r.day] = (s.daily[r.day] ?? 0) + r.work_min;
  }

  const out: Record<string, TopicSeries[]> = {};
  for (const [habitId, m] of byHabit) {
    out[habitId] = [...m.values()];
  }
  return out;
}

// ── Etkinlik detay sayfası (ad, kategoriler, zaman istatistikleri, sağlık) ──

export type HabitTimeStats = {
  allTime: number;
  year: number;
  month: number;
  week: number;
};

export type HabitTopicDetail = Topic &
  HabitTimeStats & { createdAt: string; archived: boolean };

// Etkinlik sağlığı: son (en fazla 7, etkinlik daha yeniyse ömrü kadar) gün
// içinde kaç farklı günde çalışma yapıldığına dayanır. Az da olsa her gün
// çalışılan etkinlikler yüksek, günlerdir dokunulmayanlar düşük skor alır.
export type HabitHealth = {
  score: number; // 0..100
  activeDays: number;
  windowDays: number;
  lastActiveDay: string | null;
  // Uyarı erteleme durumu (habits tablosundan)
  snoozeUntil: string | null; // ISO timestamp; bu ana kadar uyarı gizli
  muted: boolean; // uyarı tamamen kapalı
};

export type HabitDetail = {
  createdAt: string; // YYYY-MM-DD
  stats: HabitTimeStats;
  health: HabitHealth;
  topics: HabitTopicDetail[];
};

function sumTimeStats(
  rows: { day: string; work_min: number }[],
  yearStart: string,
  monthStart: string,
  weekStart: string
): HabitTimeStats {
  let allTime = 0,
    year = 0,
    month = 0,
    week = 0;
  for (const r of rows) {
    allTime += r.work_min;
    if (r.day >= yearStart) year += r.work_min;
    if (r.day >= monthStart) month += r.work_min;
    if (r.day >= weekStart) week += r.work_min;
  }
  return { allTime, year, month, week };
}

export async function loadHabitDetail(habitId: string): Promise<HabitDetail> {
  const today = new Date();
  const todayISO = toISODate(today);
  const yearStart = `${today.getFullYear()}-01-01`;
  const monthStart = toISODate(new Date(today.getFullYear(), today.getMonth(), 1));
  const weekStart = toISODate(mondayOf(today));

  const [habitRes, topicsRes, topicMinRows] = await Promise.all([
    supabase
      .from("habits")
      .select("created_at,health_snooze_until,health_muted")
      .eq("id", habitId)
      .single(),
    supabase
      .from("topics")
      .select("id,habit_id,name,created_at,archived")
      .eq("habit_id", habitId)
      .order("created_at", { ascending: true }),
    loadAllWork<{ topic_id: string | null; day: string; work_min: number }>(
      "topic_id,day,work_min",
      { habitId }
    ),
  ]);
  if (habitRes.error) throw habitRes.error;
  if (topicsRes.error) throw topicsRes.error;

  // Çalışma tek defterden: gün bazında topla (kategorili + kategorisiz NULL).
  const workByDay = new Map<string, number>();
  for (const r of topicMinRows)
    workByDay.set(r.day, (workByDay.get(r.day) ?? 0) + r.work_min);
  const entryRows = [...workByDay.entries()].map(([day, work_min]) => ({ day, work_min }));
  const stats = sumTimeStats(entryRows, yearStart, monthStart, weekStart);

  const habitRow = habitRes.data as {
    created_at: string;
    health_snooze_until: string | null;
    health_muted: boolean;
  } | null;
  const createdAt = (habitRow?.created_at ?? today.toISOString()).slice(0, 10);
  const daysSinceCreated = Math.max(
    0,
    Math.round(
      (new Date(todayISO + "T00:00:00").getTime() -
        new Date(createdAt + "T00:00:00").getTime()) /
        86400000
    )
  );
  const windowDays = Math.min(7, daysSinceCreated + 1);
  const windowStart = toISODate(addDays(todayISO, -(windowDays - 1)));
  const activeDaySet = new Set(
    entryRows
      .filter((r) => r.day >= windowStart && r.day <= todayISO && r.work_min > 0)
      .map((r) => r.day)
  );
  const lastActiveDay =
    entryRows
      .filter((r) => r.work_min > 0)
      .map((r) => r.day)
      .sort()
      .pop() ?? null;
  const score = windowDays > 0 ? Math.round((activeDaySet.size / windowDays) * 100) : 0;

  // Kategori bazında detay (kategorisiz NULL satırları hariç)
  const byTopic = new Map<string, { day: string; work_min: number }[]>();
  for (const r of topicMinRows) {
    if (r.topic_id == null) continue;
    let arr = byTopic.get(r.topic_id);
    if (!arr) {
      arr = [];
      byTopic.set(r.topic_id, arr);
    }
    arr.push(r);
  }

  const topics: HabitTopicDetail[] = (
    (topicsRes.data as {
      id: string;
      habit_id: string;
      name: string;
      created_at: string;
      archived: boolean;
    }[]) ?? []
  ).map((t) => ({
    id: t.id,
    habitId: t.habit_id,
    name: t.name,
    createdAt: t.created_at.slice(0, 10),
    archived: t.archived,
    ...sumTimeStats(byTopic.get(t.id) ?? [], yearStart, monthStart, weekStart),
  }))
    // Kaldırılmış konular yalnız geçmiş kaydı varsa görünür, sonda durur
    .filter((t) => !t.archived || t.allTime > 0)
    .sort((a, b) => Number(a.archived) - Number(b.archived));

  return {
    createdAt,
    stats,
    health: {
      score,
      activeDays: activeDaySet.size,
      windowDays,
      lastActiveDay,
      snoozeUntil: habitRow?.health_snooze_until ?? null,
      muted: habitRow?.health_muted ?? false,
    },
    topics,
  };
}

// Bir etkinliğin sağlık uyarısı erteleme durumunu günceller.
export async function updateHabitHealthSnooze(
  id: string,
  snoozeUntil: string | null,
  muted: boolean
) {
  const { error } = await supabase
    .from("habits")
    .update({ health_snooze_until: snoozeUntil, health_muted: muted })
    .eq("id", id);
  if (error) throw error;
}

// Haftalık tablodaki sağlık noktaları için: tüm etkinliklerin sağlık skorunu
// (son 7 gün pencere mantığı loadHabitDetail ile aynı) + erteleme durumunu
// tek seferde yükler.
export type HabitHealthLite = {
  score: number; // 0..100
  windowDays: number;
  snoozeUntil: string | null;
  muted: boolean;
};

export async function loadHabitsHealth(): Promise<Record<string, HabitHealthLite>> {
  const todayISO = toISODate(new Date());
  const weekAgo = toISODate(addDays(todayISO, -6));
  const [habitsRes, entriesRes] = await Promise.all([
    supabase.from("habits").select("id,created_at,health_snooze_until,health_muted"),
    // Çalışma dakikaları tek defterden: topic_minutes (kategorili + kategorisiz NULL).
    supabase
      .from("topic_minutes")
      .select("habit_id,day,work_min")
      .gte("day", weekAgo)
      .lte("day", todayISO),
  ]);
  if (habitsRes.error) throw habitsRes.error;
  if (entriesRes.error) throw entriesRes.error;

  // Etkinlik başına çalışılan (work_min>0) farklı günler
  const activeByHabit = new Map<string, Set<string>>();
  for (const e of (entriesRes.data as
    | { habit_id: string; day: string; work_min: number }[]
    | null) ?? []) {
    if (e.work_min > 0) {
      let s = activeByHabit.get(e.habit_id);
      if (!s) {
        s = new Set();
        activeByHabit.set(e.habit_id, s);
      }
      s.add(e.day);
    }
  }

  const out: Record<string, HabitHealthLite> = {};
  for (const h of (habitsRes.data as
    | {
        id: string;
        created_at: string;
        health_snooze_until: string | null;
        health_muted: boolean;
      }[]
    | null) ?? []) {
    const createdISO = (h.created_at ?? todayISO).slice(0, 10);
    const daysSinceCreated = Math.max(
      0,
      Math.round(
        (new Date(todayISO + "T00:00:00").getTime() -
          new Date(createdISO + "T00:00:00").getTime()) /
          86400000
      )
    );
    const windowDays = Math.min(7, daysSinceCreated + 1);
    const windowStart = toISODate(addDays(todayISO, -(windowDays - 1)));
    let active = 0;
    const set = activeByHabit.get(h.id);
    if (set) for (const d of set) if (d >= windowStart && d <= todayISO) active++;
    const score = windowDays > 0 ? Math.round((active / windowDays) * 100) : 0;
    out[h.id] = {
      score,
      windowDays,
      snoozeUntil: h.health_snooze_until,
      muted: h.health_muted,
    };
  }
  return out;
}

// ── Aktivasyon çizelgesi (activation_entries) ───────────────────────

type ActivationRow = {
  id: string;
  day: string;
  start_time: string;
  end_time: string;
  name: string;
  wanting: number;
  enjoyment: number;
  achievement: number;
  note: string | null;
};

// Bir tarih aralığındaki (dahil) kayıtlar
export async function loadActivationEntries(
  fromISO: string,
  toISO: string
): Promise<ActivationEntry[]> {
  const { data, error } = await supabase
    .from("activation_entries")
    .select("id,day,start_time,end_time,name,wanting,enjoyment,achievement,note")
    .gte("day", fromISO)
    .lte("day", toISO)
    .order("start_time");
  if (error) throw error;
  return ((data as ActivationRow[]) ?? []).map((r) => ({
    id: r.id,
    day: r.day,
    start: r.start_time,
    end: r.end_time,
    name: r.name,
    wanting: r.wanting,
    enjoyment: r.enjoyment,
    achievement: r.achievement,
    note: r.note ?? "",
  }));
}

// Ekle veya güncelle (id istemcide üretilir)
export async function saveActivationEntry(
  userId: string,
  e: ActivationEntry
): Promise<void> {
  const { error } = await supabase.from("activation_entries").upsert({
    id: e.id,
    user_id: userId,
    day: e.day,
    start_time: e.start,
    end_time: e.end,
    name: e.name,
    wanting: e.wanting,
    enjoyment: e.enjoyment,
    achievement: e.achievement,
    note: e.note,
  });
  if (error) throw error;
}

export async function deleteActivationEntry(id: string): Promise<void> {
  const { error } = await supabase.from("activation_entries").delete().eq("id", id);
  if (error) throw error;
}

// Kalkış/yatış saatleri (activation_sleep) — tarih aralığı (dahil)
export async function loadActivationSleep(
  fromISO: string,
  toISO: string
): Promise<ActivationSleep[]> {
  const { data, error } = await supabase
    .from("activation_sleep")
    .select("day,wake_time,sleep_time")
    .gte("day", fromISO)
    .lte("day", toISO);
  if (error) throw error;
  return ((data as { day: string; wake_time: string; sleep_time: string }[]) ?? []).map((r) => ({
    day: r.day,
    wake: r.wake_time,
    sleep: r.sleep_time,
  }));
}

export async function saveActivationSleep(userId: string, s: ActivationSleep): Promise<void> {
  const { error } = await supabase.from("activation_sleep").upsert(
    {
      user_id: userId,
      day: s.day,
      wake_time: s.wake,
      sleep_time: s.sleep,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,day" }
  );
  if (error) throw error;
}

// --- Haftalık program (program_blocks) ---------------------------------

type ProgramRow = {
  id: string;
  day: string | null;
  until_day: string | null;
  skip_days: string[];
  name: string;
  goal: string;
  category: string;
  duration_min: number | null;
  start_time: string;
  end_time: string;
  repeat_kind: ProgramRepeat;
  color: string | null;
  position: number;
};

// Kaydedilmiş bloklar + aralıktaki tek seferlikler + o aralığa kadar başlamış tekrarlılar
export async function loadProgramBlocks(fromISO: string, toISO: string): Promise<ProgramBlock[]> {
  const { data, error } = await supabase
    .from("program_blocks")
    .select("id,day,until_day,skip_days,name,goal,category,duration_min,start_time,end_time,repeat_kind,color,position")
    .or(
      `day.is.null,and(day.gte.${fromISO},day.lte.${toISO}),and(repeat_kind.neq.none,day.lte.${toISO})`
    );
  if (error) throw error;
  return ((data as ProgramRow[]) ?? []).map((r) => ({
    id: r.id,
    day: r.day,
    until: r.until_day,
    skip: r.skip_days,
    name: r.name,
    goal: r.goal,
    category: r.category,
    duration: r.duration_min,
    start: r.start_time,
    end: r.end_time,
    repeat: r.repeat_kind,
    color: r.color,
    position: r.position,
  }));
}

// Ekle veya güncelle; hepsi tek istekte (ya hep ya hiç)
export async function saveProgramBlocks(userId: string, blocks: ProgramBlock[]): Promise<void> {
  const { error } = await supabase.from("program_blocks").upsert(
    blocks.map((b) => ({
      id: b.id,
      user_id: userId,
      day: b.day,
      until_day: b.until,
      skip_days: b.skip,
      name: b.name,
      goal: b.goal,
      category: b.category,
      duration_min: b.duration,
      start_time: b.start,
      end_time: b.end,
      repeat_kind: b.repeat,
      color: b.color,
      position: b.position,
    }))
  );
  if (error) throw error;
}

export async function deleteProgramBlock(id: string): Promise<void> {
  const { error } = await supabase.from("program_blocks").delete().eq("id", id);
  if (error) throw error;
}

// --- Not kartları (note_cards) -----------------------------------------

export type NoteCard = {
  id: string;
  title: string;
  body: string;
  reminderAt: string | null; // ISO timestamp
  calendarDay: string | null; // YYYY-MM-DD
  folderId: string | null; // null = ana sayfada
  position: number;
  updatedAt: string;
};

function toNoteCard(r: Record<string, unknown>): NoteCard {
  return {
    id: r.id as string,
    title: (r.title as string) ?? "",
    body: (r.body as string) ?? "",
    reminderAt: (r.reminder_at as string) ?? null,
    calendarDay: (r.calendar_day as string) ?? null,
    folderId: (r.folder_id as string) ?? null,
    position: (r.position as number) ?? 0,
    updatedAt: (r.updated_at as string) ?? "",
  };
}

// Kullanıcının tüm notları (sıra: position)
export async function loadNoteCards(): Promise<NoteCard[]> {
  const { data, error } = await supabase
    .from("note_cards")
    .select("*")
    .order("position");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(toNoteCard);
}

// Not ekle (id yoksa) ya da güncelle
export async function saveNoteCard(
  userId: string,
  note: {
    id: string;
    title: string;
    body: string;
    reminderAt: string | null;
    calendarDay: string | null;
    folderId: string | null;
    position: number;
  }
): Promise<NoteCard> {
  const { data, error } = await supabase
    .from("note_cards")
    .upsert({
      id: note.id,
      user_id: userId,
      title: note.title,
      body: note.body,
      reminder_at: note.reminderAt,
      calendar_day: note.calendarDay,
      folder_id: note.folderId,
      position: note.position,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return toNoteCard(data as Record<string, unknown>);
}

export async function deleteNoteCard(id: string): Promise<void> {
  const { error } = await supabase.from("note_cards").delete().eq("id", id);
  if (error) throw error;
}

// Yalnız kartların yeri (sıra + klasör); içerik ve düzenleme tarihi değişmez
export async function saveNotePlacement(
  userId: string,
  notes: Pick<NoteCard, "id" | "folderId" | "position">[]
): Promise<void> {
  const { error } = await supabase.from("note_cards").upsert(
    notes.map((n) => ({
      id: n.id,
      user_id: userId,
      folder_id: n.folderId,
      position: n.position,
    }))
  );
  if (error) throw error;
}

// --- Not klasörleri (note_folders) ---------------------------------------

export type NoteFolder = {
  id: string;
  name: string;
  color: string | null; // null = tema rengi
  position: number;
};

export async function loadNoteFolders(): Promise<NoteFolder[]> {
  const { data, error } = await supabase
    .from("note_folders")
    .select("id,name,color,position")
    .order("position");
  if (error) throw error;
  return (data ?? []) as NoteFolder[];
}

export async function saveNoteFolders(userId: string, folders: NoteFolder[]): Promise<void> {
  const { error } = await supabase
    .from("note_folders")
    .upsert(folders.map((f) => ({ ...f, user_id: userId })));
  if (error) throw error;
}

export async function deleteNoteFolder(id: string): Promise<void> {
  const { error } = await supabase.from("note_folders").delete().eq("id", id);
  if (error) throw error;
}
