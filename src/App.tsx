import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { ActiveTimer, Goal, Habit, Reminder, TimeBall, TimerConfig, TimerSettings, TopicSeries, WeekData } from "./types";
import { supabase } from "./supabase";
import {
  loadWeek,
  insertHabit,
  sendCongratsEmail,
  deleteHabit,
  archiveHabit,
  unarchiveHabit,
  loadArchivedHabits,
  updateHabitPosition,
  updateHabitColor,
  updateHabitIcon,
  updateHabitName,
  upsertEntry,
  setDayNote,
  loadDayTodos,
  loadOverdueTodos,
  addTodo,
  type TodoExtra,
  updateTodoDay,
  setTodoDone,
  deleteTodo,
  loadDayPage,
  saveDayPage,
  loadGoals,
  addGoal,
  deleteGoal,
  loadReminders,
  addReminder,
  deleteReminder,
  loadDailyPlan,
  loadTopics,
  addTopic,
  addTopicMinutes,
} from "./db";
import {
  mondayOf,
  toISODate,
  addDays,
  loadTimers,
  saveTimers,
  loadFiredReminders,
  saveFiredReminders,
  weeksOfYear,
  newId,
} from "./storage";
import {
  loadYearTotals,
  loadYearStats,
  loadTopicStats,
  loadHabitTotalsForWeek,
  loadMyFriendCode,
  loadCoinWallet,
  addPendingCoins,
  harvestCoins,
  type CoinWallet,
  loadHabitsHealth,
  updateHabitHealthSnooze,
  type YearStats,
  type HabitHealthLite,
} from "./db";
import {
  isRunning,
  settle,
  workMinutes,
  workTotalMs,
  breakTotalMs,
  targetReached,
  phaseAcked,
} from "./timer";
import { playAlarm, playChime } from "./alarm";
import { Login } from "./components/Login";
import { CoinHud } from "./components/CoinHud";
import { WeekGrid } from "./components/WeekGrid";
import { Brand, LoadingScreen } from "./components/Brand";
import { type View, initials } from "./components/Home";
import { Profile } from "./components/Profile";
import { FriendsPage } from "./components/FriendsPage";
import { WeeksPage } from "./components/WeeksPage";
import { Stats } from "./components/Stats";
import { TimerPanel } from "./components/TimerPanel";
import { RightPanel } from "./components/RightPanel";
import { DailyPlanModal, PlanSummary } from "./components/DailyPlanModal";
import { ShopPage } from "./components/ShopPage";
import { ActivationPage } from "./components/ActivationPage";
import { ProgramModal, ProgramTools, ProgramView } from "./components/ProgramView";
import { useProgram } from "./useProgram";
import { NotePage } from "./components/note/NotePage";
import { HabitDetailPage } from "./components/HabitDetailPage";
import { NotesPage } from "./components/NotesPage";
import { MusicFloating } from "./components/AmbientPlayer";
import { useMusicPlaylists } from "./useMusicPlaylists";
import Dock from "./components/Dock";
import { IconWarning, IconBell } from "./components/Icons";
import type { DockItemData } from "./components/Dock";
import {
  playAmbient,
  stopAmbient,
  setAmbientVolume,
  getAmbientVolume,
  type AmbientId,
} from "./ambient";
import { useYouTube } from "./useYouTube";
import { FlyParticles, type Burst } from "./components/Particles";

/* ── Sidebar ikon bileşenleri ────────────────────────────── */
function WeekIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1.5" y="1.5" width="6" height="6" rx="1"/>
      <rect x="10.5" y="1.5" width="6" height="6" rx="1"/>
      <rect x="1.5" y="10.5" width="6" height="6" rx="1"/>
      <rect x="10.5" y="10.5" width="6" height="6" rx="1"/>
    </svg>
  );
}
function WeeksIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="14" height="13" rx="1.5"/>
      <path d="M2 7h14"/>
      <path d="M6 1v4M12 1v4"/>
    </svg>
  );
}
function StatsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
      <rect x="2"  y="10" width="4" height="7" rx="1" opacity="0.75"/>
      <rect x="7"  y="6"  width="4" height="11" rx="1"/>
      <rect x="12" y="2"  width="4" height="15" rx="1" opacity="0.85"/>
    </svg>
  );
}
function ActivationIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1.5" y="2" width="15" height="14" rx="1.5"/>
      <path d="M1.5 6h15M6 6v10"/>
      <path d="M8.5 11.5l1.5 1.5 3-3.5"/>
    </svg>
  );
}
function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="9" r="2.5"/>
      <path d="M9 1.5v2M9 14.5v2M16.5 9h-2M3.5 9h-2M14.2 3.8l-1.4 1.4M5.2 12.8l-1.4 1.4M14.2 14.2l-1.4-1.4M5.2 5.2 3.8 3.8"/>
    </svg>
  );
}
function FriendsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6.5" cy="6" r="2.5"/>
      <path d="M2 15.5c0-2.6 2-4.2 4.5-4.2s4.5 1.6 4.5 4.2"/>
      <path d="M12.3 4a2.3 2.3 0 0 1 0 4.4"/>
      <path d="M13.4 11.5c1.6.4 2.6 1.7 2.6 4"/>
    </svg>
  );
}
function ShopIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 2h2l2.5 8h7l1.5-5H5.5"/>
      <circle cx="7.5" cy="14.5" r="1"/>
      <circle cx="13.5" cy="14.5" r="1"/>
    </svg>
  );
}
function NotesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="1.5" width="12" height="15" rx="1.5"/>
      <path d="M6 5h6M6 8h6M6 11h4"/>
    </svg>
  );
}
import type { TodoItem } from "./types";

const TR_MONTHS = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];
const TR_DAYS = [
  "PAZAR", "PAZARTESİ", "SALI", "ÇARŞAMBA", "PERŞEMBE", "CUMA", "CUMARTESİ",
];

const sameCell = (t: ActiveTimer, habitId: string, day: number) =>
  t.habitId === habitId && t.day === day;

function newTimer(
  habitId: string,
  day: number,
  config: TimerConfig,
  weekStart: string
): ActiveTimer {
  return {
    habitId,
    day,
    weekStart,
    phase: "work",
    startedAt: Date.now(),
    workMs: 0,
    breakMs: 0,
    workTargetMs: config.workTargetMs,
    breakTargetMs: null,
    plannedBreakMs: config.plannedBreakMs,
    workAlarmAck: false,
    breakAlarmAck: false,
    cyclesTotal: Math.max(1, config.cycles),
    cyclesDone: 0,
    topicId: config.topicId,
    topicName: config.topicName,
  };
}


export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [week, setWeek] = useState<WeekData | null>(null);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<View>("week");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [firedReminder, setFiredReminder] = useState<Reminder | null>(null);
  // Bugünün planı (zaman topları) + planlama modalı açık mı
  const [planBalls, setPlanBalls] = useState<TimeBall[]>([]);
  const [planOpen, setPlanOpen] = useState(false);
  const firedIdsRef = useRef<Set<string>>(new Set());
  const [timerSettings, setTimerSettings] = useState<TimerSettings>(() => {
    try {
      const s = localStorage.getItem("tn.timer-settings");
      return s ? JSON.parse(s) : { alarmEnabled: true, autoBreak: true };
    } catch { return { alarmEnabled: true, autoBreak: true }; }
  });
  // Ambient ses oynatıcısı durumu (motor src/ambient.ts'te, ses kesilmez)
  const [ambient, setAmbient] = useState<{ id: AmbientId | null; playing: boolean }>(
    { id: null, playing: false }
  );
  const [ambientVol, setAmbientVol] = useState(() => getAmbientVolume());
  const [ambientCollapsed, setAmbientCollapsed] = useState(true);
  // YouTube müzik motoru (iframe App kökünde sabit → sayfa değişince kesilmez)
  const yt = useYouTube();
  // Güncel hafta dışında bir hafta görüntülenirken o haftanın verisi (null=güncel)
  const [viewedWeek, setViewedWeek] = useState<WeekData | null>(null);
  const [yearTotals, setYearTotals] = useState<Record<number, number[]> | null>(
    null
  );
  const [yearStats, setYearStats] = useState<YearStats | null>(null);
  const [yearTopics, setYearTopics] = useState<Record<string, TopicSeries[]>>({});
  // Gösterilen haftanın bir öncesinin alışkanlık-bazlı toplamları
  const [prevTotals, setPrevTotals] = useState<Record<string, number> | null>(
    null
  );
  // Etkinlik sağlık durumu (tablodaki uyarı noktaları için)
  const [healthMap, setHealthMap] = useState<Record<
    string,
    HabitHealthLite
  > | null>(null);
  // Arşivlenmiş etkinlikler (geri getirme listesi için)
  const [archivedHabits, setArchivedHabits] = useState<Habit[]>([]);
  // Bugünün gündemi (to-do + seçilen alışkanlıklar)
  const [todos, setTodos] = useState<TodoItem[]>([]);
  // Günü geçmiş, yapılmamış to-do'lar (sağ panel "Geciken" bölümü)
  const [overdueTodos, setOverdueTodos] = useState<TodoItem[]>([]);
  // Kullanıcının benzersiz UID'i (arkadaş kodu) — profiles'tan
  const [friendCode, setFriendCode] = useState<string | null>(null);
  const [wallet, setWallet] = useState<CoinWallet>({ coins: 0, pending: 0 });
  // Günlük (Not Defteri, tam ekran) — açık gün + etiket
  const [noteTarget, setNoteTarget] = useState<{
    day: string;
    label: string;
  } | null>(null);
  // Etkinlik sayfası (tam ekran) — açık etkinlik id + adı
  const [habitPageTarget, setHabitPageTarget] = useState<{
    habitId: string;
    name: string;
  } | null>(null);
  // Seçili hücre (popover) — hem ızgaradan hem gündemden açılabilsin diye App'te
  const [cellSel, setCellSel] = useState<{ habitId: string; day: number } | null>(
    null
  );
  // "Bitir & kaydet" partikül efekti
  const [bursts, setBursts] = useState<Burst[]>([]);
  // Popup'tan bitirildiğinde: popup kapanınca patlat (kaynak = modal konumu)
  const pendingBurstRef = useRef<{ fromRect: DOMRect; habitId: string; day: number } | null>(null);

  // DB yazımlarını sıraya dizen zincir (yarış/FK sorunlarını önler)
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // Gündeme otomatik eklenmekte olan alışkanlıklar (çift ekleme önler)
  const autoAddingRef = useRef<Set<string>>(new Set());
  // Veri yüklendiği takvim günü (gün dönünce otomatik yenileme için)
  const dayRef = useRef<string>(toISODate(new Date()));
  // Interval içinden güncel değerlere erişim için ref'ler
  const timersRef = useRef<ActiveTimer[]>([]);
  // Güncel haftanın taze kopyası: ardışık (aynı render'daki) commit'lerin bayat
  // closure yerine birbirinin sonucunu taban almasını sağlar (dakika kaybını önler).
  const weekRef = useRef<WeekData | null>(null);
  const finishTimerRef = useRef<(t: ActiveTimer) => void>(() => {});
  const autoAdvanceRef = useRef<(t: ActiveTimer) => void>(() => {});
  const timerSettingsRef = useRef<TimerSettings>(timerSettings);
  const lastAlarmRef = useRef<number>(0);
  // Günlük/modal açıkken otomatik yenilemeyi ertele (kullanıcıyı kesmesin)
  const reloadBlockedRef = useRef(false);
  // Oturum içinde tebrik mailini en çok bir kez tetiklemek için (asıl tek-seferlik
  // garanti Edge Function'daki profiles.congrats_email_sent bayrağında)
  const congratsSentRef = useRef(false);

  const userId = session?.user?.id ?? null;
  // Haftalık program: gösterilen haftanın pazartesisi; null = haftalık tablo açık
  const [programWeek, setProgramWeek] = useState<string | null>(null);
  const program = useProgram(userId, programWeek);
  // Favori müzik kütüphanesi (Supabase'e kaydedilir)
  const musicFavs = useMusicPlaylists(userId);
  const username =
    (session?.user?.user_metadata?.username as string) ??
    session?.user?.email?.split("@")[0] ??
    "";

  // Oturum takibi
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) =>
      setSession(s)
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  // Oturum varken bu haftanın verisini DB'den + sayaçları yerelden yükle
  useEffect(() => {
    if (!userId) {
      setWeek(null);
      setTimers([]);
      return;
    }
    const loaded = loadTimers(userId);
    setTimers(loaded);
    let cancel = false;
    setErr(null);
    (async () => {
      try {
        const w = await loadWeek(toISODate(mondayOf(new Date())));
        if (!cancel) {
          setWeek(w);
          // Bir sonraki güne/haftaya taşınmış duraklatılmış sayaçları
          // "tamamla" gibi sonuca yaz, hayaletleri temizle.
          flushStaleTimers(loaded, w);
        }
      } catch (e) {
        if (!cancel) {
          const msg =
            e instanceof Error
              ? e.message
              : e && typeof e === "object" && "message" in e
              ? String((e as { message: unknown }).message)
              : "Yükleme hatası";
          setErr(msg);
        }
      }
    })();
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Haftalar sayfasına girince yıl toplamlarını çek
  useEffect(() => {
    if (view === "weeks" && week) {
      loadYearTotals(week.year)
        .then(setYearTotals)
        .catch(() => {});
    }
  }, [view, week?.year]);

  // İstatistik/Haftalar sayfasına girince yıl istatistiklerini çek (Haftalar'daki
  // ısı haritası gün popup'ı da habitSeries'ten beslenir). Konu dağılımı yalnız stats.
  useEffect(() => {
    if ((view === "stats" || view === "weeks") && week) {
      setYearStats(null);
      // Takvim yılı: haftanın yılı 1 Ocak'ta hâlâ eski yıl olabilir
      loadYearStats(new Date().getFullYear())
        .then(setYearStats)
        .catch(() => {});
    }
    if (view === "stats" && week) {
      loadTopicStats()
        .then(setYearTopics)
        .catch(() => {});
    }
  }, [view, week?.year]);

  // Gösterilen haftanın bir öncesinin (geçen hafta) alışkanlık toplamları
  useEffect(() => {
    const start = (viewedWeek ?? week)?.startDate;
    if (!userId || !start) {
      setPrevTotals(null);
      return;
    }
    let cancel = false;
    setPrevTotals(null);
    loadHabitTotalsForWeek(toISODate(addDays(start, -7)))
      .then((t) => {
        if (!cancel) setPrevTotals(t);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId, viewedWeek?.startDate, week?.startDate]);

  // Etkinlik sağlık skorlarını yükle (tablodaki uyarı noktaları)
  useEffect(() => {
    if (!userId) {
      setHealthMap(null);
      return;
    }
    let cancel = false;
    loadHabitsHealth()
      .then((m) => {
        if (!cancel) setHealthMap(m);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId, week?.startDate]);

  // Arşivlenmiş etkinlikleri yükle (geri getirme listesi)
  useEffect(() => {
    if (!userId) {
      setArchivedHabits([]);
      return;
    }
    let cancel = false;
    loadArchivedHabits()
      .then((list) => {
        if (!cancel) setArchivedHabits(list);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Bugünün gündemini (to-do'lar) + geciken to-do'ları yükle
  useEffect(() => {
    if (!userId) {
      setTodos([]);
      setOverdueTodos([]);
      return;
    }
    let cancel = false;
    loadDayTodos(toISODate(new Date()))
      .then((t) => {
        if (!cancel) setTodos(t);
      })
      .catch(() => {});
    loadOverdueTodos(toISODate(new Date()))
      .then((t) => {
        if (!cancel) setOverdueTodos(t);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Kullanıcının benzersiz UID'ini (arkadaş kodu) yükle
  useEffect(() => {
    if (!userId) {
      setFriendCode(null);
      return;
    }
    let cancel = false;
    loadMyFriendCode()
      .then((c) => {
        if (!cancel) setFriendCode(c);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Time coin cüzdanını yükle (bakiye + bekleyen)
  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    loadCoinWallet()
      .then((w) => {
        if (!cancel) setWallet(w);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Sayaçları (cihaz-yerel) değiştikçe localStorage'a yaz
  useEffect(() => {
    if (userId) saveTimers(userId, timers);
  }, [timers, userId]);

  // Gün dönümü + süre sınırı (tek interval, ref'lerle güncel değerler):
  // - Çalışan sayaç sınırı aşarsa (serbest 4 sa, pomodoro 8 sa) otomatik bitir.
  // - Serbest sayaç çalışırken her 30 dakikada bir hafif hatırlatma sesi çal.
  // - Yeni güne geçildiyse: çalışan sayaç VARSA ertele (başladığı güne yazsın),
  //   çalışan sayaç YOKSA sayfayı yenile → sonraki sayaçlar yeni günde başlar.
  useEffect(() => {
    if (!userId) return;
    const H = 3600 * 1000;
    const capOf = (t: ActiveTimer) => (t.workTargetMs == null ? 4 * H : 8 * H);
    const CHIME_MS = 30 * 60 * 1000;
    // Sayaç başına en son ses çalınan 30 dk dilimi ("habitId:day" → dilim no)
    const chimeSlots = new Map<string, number>();
    const id = setInterval(() => {
      const ts = timersRef.current;
      const total = (t: ActiveTimer) => workTotalMs(t) + breakTotalMs(t);
      const capped = ts.find((t) => isRunning(t) && total(t) >= capOf(t));
      if (capped) {
        // Sekme uyuyup sınır çok aşıldıysa fazlasını kırp → en fazla sınır kadar yazılsın
        const s = settle(capped);
        const over = Math.max(0, s.workMs + s.breakMs - capOf(capped));
        finishTimerRef.current(
          s.phase === "work"
            ? { ...s, workMs: Math.max(0, s.workMs - over) }
            : { ...s, breakMs: Math.max(0, s.breakMs - over) }
        );
        return;
      }
      for (const t of ts) {
        if (!isRunning(t) || t.workTargetMs != null) continue;
        const key = `${t.habitId}:${t.day}`;
        const slot = Math.floor(total(t) / CHIME_MS);
        const prev = chimeSlots.get(key);
        chimeSlots.set(key, slot);
        // İlk görüşte (ör. sayfa yenilendi) sessizce kaydet; yeni dilime geçince çal
        if (prev != null && slot > prev && timerSettingsRef.current.alarmEnabled) {
          playChime();
        }
      }
      if (
        toISODate(new Date()) !== dayRef.current &&
        !ts.some((t) => isRunning(t)) &&
        !reloadBlockedRef.current
      ) {
        location.reload();
      }
    }, 20000);
    return () => clearInterval(id);
  }, [userId]);

  // Pomodoro: hedef dolunca alarm çal + (autoBreak açıksa) otomatik faz geçişi.
  // Saniyede bir kontrol; ref'lerle güncel timers/ayarlara erişir.
  useEffect(() => {
    if (!userId) return;
    const id = setInterval(() => {
      const ts = timersRef.current;
      const st = timerSettingsRef.current;
      const ringing = ts.find(
        (t) => isRunning(t) && targetReached(t) && !phaseAcked(t)
      );
      if (!ringing) return;
      if (st.alarmEnabled && Date.now() - lastAlarmRef.current >= 2400) {
        playAlarm();
        lastAlarmRef.current = Date.now();
      }
      if (st.autoBreak) {
        autoAdvanceRef.current(ringing);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [userId]);

  // Popup kapandığında (cellSel→null) bekleyen "bitir" partikülünü patlat
  useEffect(() => {
    if (cellSel === null && pendingBurstRef.current) {
      const pb = pendingBurstRef.current;
      pendingBurstRef.current = null;
      // Popup kapanma animasyonu bitsin, hücre görünür olsun diye küçük gecikme
      const t = setTimeout(
        () => fireBurst(pb.fromRect, pb.habitId, pb.day),
        60
      );
      return () => clearTimeout(t);
    }
  }, [cellSel]);

  // Bugüne ait bir sayaç (haftalıktan vb.) başlatıldıysa ve o alışkanlık
  // gündemde yoksa otomatik gündeme ekle.
  useEffect(() => {
    if (!userId || !week) return;
    const tISO = toISODate(new Date());
    const tIdx = Math.round(
      (Date.parse(tISO) - Date.parse(week.startDate)) / 86400000
    );
    if (tIdx < 0 || tIdx > 6) return;
    const inAgenda = new Set(
      todos.filter((t) => t.habitId).map((t) => t.habitId)
    );
    const seen = new Set<string>();
    for (const tm of timers) {
      if (tm.day !== tIdx || inAgenda.has(tm.habitId)) continue;
      if (autoAddingRef.current.has(tm.habitId) || seen.has(tm.habitId)) continue;
      const habit = week.habits.find((h) => h.id === tm.habitId);
      if (!habit) continue;
      seen.add(tm.habitId);
      autoAddingRef.current.add(tm.habitId);
      addTodo(userId, tISO, tm.habitId, habit.name, todos.length)
        .then((item) =>
          setTodos((cur) =>
            cur.some((x) => x.habitId === item.habitId) ? cur : [...cur, item]
          )
        )
        .catch(() => {})
        .finally(() => autoAddingRef.current.delete(tm.habitId));
    }
  }, [timers, todos, userId, week]);

  // Bugünkü hedefleri ve hatırlatıcıları yükle
  useEffect(() => {
    if (!userId) { setGoals([]); setReminders([]); return; }
    const todayISO = toISODate(new Date());
    loadGoals(todayISO).then(setGoals).catch(() => {});
    loadReminders(userId).then(setReminders).catch(() => {});
  }, [userId]);

  // Bugünün planını yükle; satır yoksa (bugün hiç açılmamış) modalı otomatik aç
  useEffect(() => {
    if (!userId) { setPlanBalls([]); setPlanOpen(false); return; }
    let cancel = false;
    loadDailyPlan(toISODate(new Date()))
      .then((p) => {
        if (cancel) return;
        if (p) setPlanBalls(p.balls);
        else setPlanOpen(true);
      })
      .catch((e) => console.warn("Günlük plan okunamadı:", e));
    return () => {
      cancel = true;
    };
  }, [userId]);

  // Hatırlatıcı alarm kontrolü — her 15 saniyede zamanı gelen hatırlatıcıyı tetikle
  useEffect(() => {
    if (!userId) return;
    const check = () => {
      const now = Date.now();
      // Her hatırlatıcı bu cihazda bir kez çalar (yeniden açılışta tekrarlanmaz)
      for (const id of loadFiredReminders(userId)) firedIdsRef.current.add(id);
      for (const r of reminders) {
        if (firedIdsRef.current.has(r.id)) continue;
        if (new Date(r.target_at).getTime() <= now) {
          firedIdsRef.current.add(r.id);
          // Silinmiş hatırlatıcıların id'leri burada ayıklanır, liste şişmez
          saveFiredReminders(
            userId,
            reminders.filter((x) => firedIdsRef.current.has(x.id)).map((x) => x.id)
          );
          setFiredReminder(r);
          playAlarm();
          // Sekme arka plandaysa da görünsün: izin verildiyse tarayıcı bildirimi
          if ("Notification" in window && Notification.permission === "granted") {
            try {
              new Notification("⏰ " + r.title, { body: r.description ?? "" });
            } catch {
              /* bazı tarayıcılar sayfa içinden bildirimi engeller */
            }
          }
          break;
        }
      }
    };
    check();
    const id = setInterval(check, 15_000);
    return () => clearInterval(id);
  }, [userId, reminders]);

  // --- DB kalıcılığı: eski vs yeni haftayı diff'leyip yaz ---
  function persist(oldW: WeekData, newW: WeekData) {
    const job = async () => {
      const oldIds = new Set(oldW.habits.map((h) => h.id));
      const newIds = new Set(newW.habits.map((h) => h.id));
      // eklenen alışkanlıklar
      for (let i = 0; i < newW.habits.length; i++) {
        const h = newW.habits[i];
        if (!oldIds.has(h.id)) {
          await insertHabit(h.id, h.name, i, h.icon ?? null);
          // Kullanıcının manuel eklediği ilk alışkanlık → tebrik maili (fire-and-forget)
          if (!congratsSentRef.current) {
            congratsSentRef.current = true;
            void sendCongratsEmail();
          }
        }
      }
      // silinen alışkanlıklar
      for (const h of oldW.habits) {
        if (!newIds.has(h.id)) await deleteHabit(h.id);
      }
      // yeniden sıralama: sıra değiştiyse mevcut alışkanlıkların pozisyonunu güncelle
      const oldOrder = oldW.habits.map((h) => h.id).join(",");
      const newOrder = newW.habits.map((h) => h.id).join(",");
      if (oldOrder !== newOrder) {
        for (let i = 0; i < newW.habits.length; i++) {
          const h = newW.habits[i];
          if (oldIds.has(h.id)) await updateHabitPosition(h.id, i);
        }
      }
      // değişen hücreler (mola / aktivite notu).
      // ÇALIŞMA dakikası burada YAZILMAZ; tek defter olarak topic_minutes'e yazılır
      // (addTopicMinutes). Böylece bayat kopyayla üstüne yazma sorunu olmaz.
      for (const h of newW.habits) {
        for (let d = 0; d < 7; d++) {
          const nb = newW.breaks[h.id]?.[d] ?? 0;
          const nn = newW.notes[h.id]?.[d] ?? null;
          const ob = oldW.breaks[h.id]?.[d] ?? 0;
          const on = oldW.notes[h.id]?.[d] ?? null;
          if (nb !== ob || (nn ?? "") !== (on ?? "")) {
            await upsertEntry(
              h.id,
              toISODate(addDays(newW.startDate, d)),
              nb,
              nn
            );
          }
        }
      }
      // değişen gün notları
      for (let d = 0; d < 7; d++) {
        const nn = newW.dayNotes[d] ?? "";
        const on = oldW.dayNotes[d] ?? "";
        if (nn !== on && userId) {
          await setDayNote(userId, toISODate(addDays(newW.startDate, d)), nn);
        }
      }
    };
    chain.current = chain.current
      .then(job)
      .catch((e) => setErr(e instanceof Error ? e.message : "Kayıt hatası"));
  }

  // Bir etkinliğin rengini güncelle: yerel state (güncel + görüntülenen hafta) + DB
  function setHabitColor(habitId: string, color: string | null) {
    const update = (w: WeekData): WeekData => ({
      ...w,
      habits: w.habits.map((h) => (h.id === habitId ? { ...h, color } : h)),
    });
    setWeek((w) => (w ? update(w) : w));
    setViewedWeek((w) => (w ? update(w) : w));
    chain.current = chain.current
      .then(() => updateHabitColor(habitId, color))
      .catch((e) => setErr(e instanceof Error ? e.message : "Renk kaydedilemedi"));
  }

  // Bir etkinliğin ikonunu güncelle: yerel state (güncel + görüntülenen hafta) + DB
  function setHabitIcon(habitId: string, icon: string | null) {
    const update = (w: WeekData): WeekData => ({
      ...w,
      habits: w.habits.map((h) => (h.id === habitId ? { ...h, icon } : h)),
    });
    setWeek((w) => (w ? update(w) : w));
    setViewedWeek((w) => (w ? update(w) : w));
    chain.current = chain.current
      .then(() => updateHabitIcon(habitId, icon))
      .catch((e) => setErr(e instanceof Error ? e.message : "İkon kaydedilemedi"));
  }

  // Bir etkinliğin adını güncelle: yerel state (güncel + görüntülenen hafta) + DB
  function setHabitName(habitId: string, name: string) {
    const n = name.trim();
    if (!n) return;
    const update = (w: WeekData): WeekData => ({
      ...w,
      habits: w.habits.map((h) => (h.id === habitId ? { ...h, name: n } : h)),
    });
    setWeek((w) => (w ? update(w) : w));
    setViewedWeek((w) => (w ? update(w) : w));
    chain.current = chain.current
      .then(() => updateHabitName(habitId, n))
      .catch((e) => setErr(e instanceof Error ? e.message : "Ad kaydedilemedi"));
  }

  // Bir etkinliği arşivle: geçmişi silmeden görünümden kaldır (persist diff'ine girmeden)
  function handleArchiveHabit(habitId: string) {
    const archived = (week ?? viewedWeek)?.habits.find((h) => h.id === habitId);
    const update = (w: WeekData): WeekData => {
      const minutes = { ...w.minutes };
      const breaks = { ...w.breaks };
      const notes = { ...w.notes };
      delete minutes[habitId];
      delete breaks[habitId];
      delete notes[habitId];
      return {
        ...w,
        habits: w.habits.filter((h) => h.id !== habitId),
        minutes,
        breaks,
        notes,
      };
    };
    setWeek((w) => (w ? update(w) : w));
    setViewedWeek((w) => (w ? update(w) : w));
    if (archived) setArchivedHabits((list) => [...list, archived]);
    chain.current = chain.current
      .then(() => archiveHabit(habitId))
      .then(() => loadArchivedHabits())
      .then((list) => setArchivedHabits(list))
      .catch((e) => setErr(e instanceof Error ? e.message : "Arşivlenemedi"));
  }

  // Notlar sayfasından yeni etkinlik ekle (güncel haftaya) — WeekGrid.addHabit ile aynı
  function addHabitByName(name: string) {
    const n = name.trim();
    if (!n || !week) return;
    const h: Habit = { id: newId(), name: n, color: null };
    applyWeek({
      ...week,
      habits: [...week.habits, h],
      minutes: { ...week.minutes, [h.id]: [0, 0, 0, 0, 0, 0, 0] },
      breaks: { ...week.breaks, [h.id]: [0, 0, 0, 0, 0, 0, 0] },
      notes: {
        ...week.notes,
        [h.id]: [null, null, null, null, null, null, null],
      },
    });
  }

  // Arşivlenmiş bir etkinliği geri getir: geçmişiyle birlikte tekrar görünür yap
  function handleRestoreHabit(habitId: string) {
    setArchivedHabits((list) => list.filter((h) => h.id !== habitId));
    chain.current = chain.current
      .then(() => unarchiveHabit(habitId))
      .then(async () => {
        // Geçmişiyle birlikte gösterilen haftaya geri koymak için haftayı yeniden yükle
        const startISO = (viewedWeek ?? week)?.startDate;
        if (!startISO) return;
        const w = await loadWeek(startISO);
        if (viewedWeek) setViewedWeek(w);
        else setWeek(w);
      })
      .then(() => loadArchivedHabits())
      .then((list) => setArchivedHabits(list))
      .catch((e) => setErr(e instanceof Error ? e.message : "Geri getirilemedi"));
  }

  // Bir etkinliğin sağlık uyarısı ertelemesini uygula: yerel harita + DB
  function setHabitHealthSnooze(
    habitId: string,
    snoozeUntil: string | null,
    muted: boolean
  ) {
    setHealthMap((m) =>
      m && m[habitId]
        ? { ...m, [habitId]: { ...m[habitId], snoozeUntil, muted } }
        : m
    );
    chain.current = chain.current
      .then(() => updateHabitHealthSnooze(habitId, snoozeUntil, muted))
      .catch((e) =>
        setErr(e instanceof Error ? e.message : "Uyarı ayarı kaydedilemedi")
      );
  }

  // Hafta değişimini uygula: doğru haftayı (güncel ya da görüntülenen) güncelle + DB'ye yaz
  function applyWeek(newWeek: WeekData) {
    if (week && newWeek.startDate === week.startDate) {
      const old = weekRef.current ?? week;
      weekRef.current = newWeek;
      setWeek(newWeek);
      persist(old, newWeek);
    } else {
      const old = viewedWeek;
      setViewedWeek(newWeek);
      if (old) persist(old, newWeek);
    }
  }

  // Haftalar sayfasından bir haftayı aç
  async function openWeek(startISO: string) {
    setCellSel(null);
    setProgramWeek(null);
    if (week && startISO === week.startDate) {
      setViewedWeek(null); // güncel hafta
      setView("week");
      return;
    }
    try {
      const w = await loadWeek(startISO);
      setViewedWeek(w);
      setView("week");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Hafta yüklenemedi");
    }
  }

  // Menü gezinmesi: "week"e gidince hep güncel haftayı göster
  function navigate(v: View) {
    if (v === "week") setViewedWeek(null);
    setCellSel(null);
    setView(v);
  }

  // --- Sayaç işlemleri (cihaz-yerel) ---
  const updateTimer = (next: ActiveTimer) =>
    setTimers(timers.map((t) => (sameCell(t, next.habitId, next.day) ? next : t)));

  const doStart = (
    habitId: string,
    day: number,
    config: TimerConfig,
    pauseOthers: boolean
  ) => {
    let next = timers.map((t) =>
      pauseOthers && isRunning(t) && !sameCell(t, habitId, day) ? settle(t) : t
    );
    const idx = next.findIndex((t) => sameCell(t, habitId, day));
    if (idx >= 0) {
      if (!isRunning(next[idx])) {
        next = next.slice();
        next[idx] = { ...next[idx], startedAt: Date.now() };
      }
    } else {
      const weekStart = week?.startDate ?? toISODate(mondayOf(new Date()));
      next = [...next, newTimer(habitId, day, config, weekStart)];
    }
    setTimers(next);
  };

  // Tek sayaç modu: yeni sayaç başlatılınca çalışan diğer sayaçlar otomatik duraklatılır
  const requestStart = (habitId: string, day: number, config: TimerConfig) => {
    doStart(habitId, day, config, true);
  };

  // Ambient ses: aynı sese basınca durdur, farklıya basınca onu çal
  const toggleAmbient = (id: AmbientId) => {
    if (ambient.id === id && ambient.playing) {
      stopAmbient();
      setAmbient({ id, playing: false });
    } else {
      playAmbient(id);
      setAmbient({ id, playing: true });
    }
  };
  const changeAmbientVol = (v: number) => {
    setAmbientVolume(v);
    setAmbientVol(v);
  };

  const pauseTimer = (target: ActiveTimer) => updateTimer(settle(target));

  const ackAlarm = (target: ActiveTimer) =>
    updateTimer(
      target.phase === "work"
        ? { ...target, workAlarmAck: true }
        : { ...target, breakAlarmAck: true }
    );

  const startBreak = (target: ActiveTimer, breakTargetMs: number | null) => {
    const s = settle(target);
    updateTimer({
      ...s,
      phase: "break",
      startedAt: Date.now(),
      breakTargetMs,
      workAlarmAck: true,
      breakAlarmAck: false,
    });
  };

  const resumeWork = (target: ActiveTimer) => {
    const s = settle(target);
    updateTimer({ ...s, phase: "work", startedAt: Date.now(), breakAlarmAck: true });
  };

  // Kaynak dikdörtgenden hedef hücreye partikül patlat
  const fireBurst = (fromRect: DOMRect, habitId: string, day: number) => {
    const cell = document.querySelector(
      `[data-cell-id="${habitId}:${day}"]`
    ) as HTMLElement | null;
    if (!cell) return;
    const to = cell.getBoundingClientRect();
    setBursts((b) => [
      ...b,
      {
        id: Date.now() + Math.random(),
        from: {
          x: fromRect.left + fromRect.width / 2,
          y: fromRect.top + fromRect.height / 2,
        },
        to: { x: to.left + to.width / 2, y: to.top + to.height / 2 },
      },
    ]);
  };

  const finishTimer = (target: ActiveTimer) => {
    // Partikül kaynağını yakala: popup açıksa modal, değilse üst çubuk
    const popupOpen =
      cellSel &&
      cellSel.habitId === target.habitId &&
      cellSel.day === target.day;
    if (popupOpen) {
      const modal = document.querySelector(".cell-modal") as HTMLElement | null;
      if (modal)
        pendingBurstRef.current = {
          fromRect: modal.getBoundingClientRect(),
          habitId: target.habitId,
          day: target.day,
        };
    } else {
      const bar = document.querySelector(
        `[data-timer="${target.habitId}:${target.day}"]`
      ) as HTMLElement | null;
      if (bar) fireBurst(bar.getBoundingClientRect(), target.habitId, target.day);
    }

    const mins = workMinutes(target);
    const brkMins = Math.round(breakTotalMs(target) / 60000);
    commitToWeek(target.habitId, target.day, mins, brkMins);
    commitTopic(target.habitId, target.day, target.topicId, mins);
    setTimers(timers.filter((t) => !sameCell(t, target.habitId, target.day)));
  };

  // Verilen çalışma/mola dakikalarını ilgili hücreye EKLER (döngü geçişi ve
  // finishTimer ortak kullanır). 0 ise o tür yazılmaz.
  const commitToWeek = (
    habitId: string,
    day: number,
    mins: number,
    brkMins: number
  ) => {
    // Bayat closure yerine ref'ten oku: aynı render'da ard arda gelen commit'ler
    // (ör. döngü bitişi + finishTimer) birbirinin sonucunu taban alsın, yoksa
    // ikincisi öncekinin dakikalarını içermeyen mutlak değerle üstüne yazardı.
    const cur = weekRef.current;
    if (!cur || (mins <= 0 && brkMins <= 0)) return;
    // İleri tarihli hücreye süre yazma: sayaçlar haftaya değil gün indeksine
    // (0..6) bağlı olduğu için eski bir sayaç bu haftanın gelecekteki bir
    // gününe denk gelebilir. İleri tarihte zaman takibi yok, yazmayı atla.
    if (toISODate(addDays(cur.startDate, day)) > toISODate(new Date())) return;
    const w: WeekData = { ...cur };
    if (mins > 0) {
      const row = (w.minutes[habitId] ?? [0, 0, 0, 0, 0, 0, 0]).slice();
      row[day] += mins;
      w.minutes = { ...w.minutes, [habitId]: row };
    }
    if (brkMins > 0) {
      const br = (w.breaks[habitId] ?? [0, 0, 0, 0, 0, 0, 0]).slice();
      br[day] += brkMins;
      w.breaks = { ...w.breaks, [habitId]: br };
    }
    // Ref'i hemen güncelle ki sonraki eşzamanlı commit taze tabanı görsün.
    weekRef.current = w;
    setWeek(w);
    persist(cur, w);
  };

  // Çalışma dakikasını TEK DEFTERE (topic_minutes) yazar. Kategori seçiliyse o
  // kategoriye, değilse kategorisiz (topicId=NULL) satıra eklenir. Hücrenin çalışma
  // toplamı bu satırların toplamıdır (loadWeek böyle okur).
  const commitTopic = (
    habitId: string,
    day: number,
    topicId: string | null,
    mins: number
  ) => {
    if (!userId || mins <= 0 || !week) return;
    const dayISO = toISODate(addDays(week.startDate, day));
    // İleri tarihe süre yazma (commitToWeek ile aynı gerekçe).
    if (dayISO > toISODate(new Date())) return;
    addTopicMinutes(userId, habitId, dayISO, topicId ?? null, mins).catch(() => {});
    earnCoins(mins);
  };

  // Sayaçla kazanılan odak dakikası = bekleyen coin (sunucu 500 ile sınırlar).
  // Elle girilen süre (CellPopover) coin kazandırmaz.
  const earnCoins = (mins: number) => {
    if (mins <= 0) return;
    addPendingCoins(mins).then(setWallet).catch(() => {});
  };

  // Günü/haftası geçmiş DURAKLATILMIŞ sayaçları "tamamla" denmiş gibi hedef
  // hücresine yazıp temizler. weekStart'ı olmayan eski kayıtlar (bug'tan kalma
  // hayaletler) hangi haftaya ait olduğu bilinmediği için yazılmadan atılır.
  const flushStaleTimers = (loaded: ActiveTimer[], curWeek: WeekData) => {
    const todayISO = toISODate(new Date());
    const isStale = (t: ActiveTimer) =>
      !isRunning(t) &&
      (!t.weekStart || toISODate(addDays(t.weekStart, t.day)) < todayISO);
    if (!loaded.some(isStale)) return;

    setTimers(loaded.filter((t) => !isStale(t)));

    // Güncel hafta commit'leri ref üzerinden ilerlesin: setWeek(curWeek) henüz
    // render'a yansımadı, commitToWeek weekRef.current'i taban alır.
    weekRef.current = curWeek;

    // weekStart'ı başka bir haftaya işaret edenleri hafta bazında topla.
    const otherWeeks = new Map<string, ActiveTimer[]>();
    for (const t of loaded.filter(isStale)) {
      if (!t.weekStart) continue; // bayat hayalet → yazma, at
      const mins = workMinutes(t);
      const brkMins = Math.round(breakTotalMs(t) / 60000);
      if (mins <= 0 && brkMins <= 0) continue;
      if (t.weekStart === curWeek.startDate) {
        commitToWeek(t.habitId, t.day, mins, brkMins);
        // Çalışma tek deftere: kategori varsa ona, yoksa kategorisiz (NULL) satıra.
        if (userId && mins > 0) {
          addTopicMinutes(
            userId,
            t.habitId,
            toISODate(addDays(t.weekStart, t.day)),
            t.topicId ?? null,
            mins
          ).catch(() => {});
          earnCoins(mins);
        }
      } else {
        const arr = otherWeeks.get(t.weekStart) ?? [];
        arr.push(t);
        otherWeeks.set(t.weekStart, arr);
      }
    }

    // Başka haftalara ait olanlar: o haftayı yükle, dakikaları EKLE, kaydet.
    for (const [ws, arr] of otherWeeks) {
      void (async () => {
        try {
          const ow = await loadWeek(ws);
          let nw: WeekData = { ...ow };
          for (const t of arr) {
            const mins = workMinutes(t);
            const brkMins = Math.round(breakTotalMs(t) / 60000);
            // Çalışma: tek defter (topic_minutes); kategori varsa ona, yoksa NULL satıra.
            if (userId && mins > 0) {
              addTopicMinutes(
                userId,
                t.habitId,
                toISODate(addDays(ws, t.day)),
                t.topicId ?? null,
                mins
              ).catch(() => {});
              earnCoins(mins);
            }
            // Mola: entries (persist ile)
            if (brkMins > 0) {
              const br = (nw.breaks[t.habitId] ?? [0, 0, 0, 0, 0, 0, 0]).slice();
              br[t.day] += brkMins;
              nw = { ...nw, breaks: { ...nw.breaks, [t.habitId]: br } };
            }
          }
          persist(ow, nw);
        } catch {
          /* hafta yüklenemezse sessiz geç */
        }
      })();
    }
  };

  // Pomodoro otomatik faz geçişi (autoBreak açıkken hedef dolunca interval çağırır):
  // odak bitti → o döngünün süresini hücreye yaz, son döngüyse sayacı bitir,
  // değilse molaya geç. Mola bitti → molayı yaz, yeni odak fazına geç.
  const autoAdvance = (t: ActiveTimer) => {
    const s = settle(t); // canlı segment workMs/breakMs'e katıldı
    if (t.phase === "work") {
      const wMin = Math.round(s.workMs / 60000);
      commitToWeek(t.habitId, t.day, wMin, 0);
      commitTopic(t.habitId, t.day, t.topicId, wMin);
      const done = t.cyclesDone + 1;
      if (done >= t.cyclesTotal) {
        // Tüm döngüler tamamlandı → sayacı kaldır (son odaktan sonra mola yok)
        setTimers(timers.filter((x) => !sameCell(x, t.habitId, t.day)));
      } else {
        updateTimer({
          ...s,
          phase: "break",
          startedAt: Date.now(),
          workMs: 0,
          breakMs: 0,
          breakTargetMs: t.plannedBreakMs,
          workAlarmAck: false,
          breakAlarmAck: false,
          cyclesDone: done,
        });
      }
    } else {
      commitToWeek(t.habitId, t.day, 0, Math.round(s.breakMs / 60000));
      updateTimer({
        ...s,
        phase: "work",
        startedAt: Date.now(),
        workMs: 0,
        breakMs: 0,
        breakTargetMs: null,
        workAlarmAck: false,
        breakAlarmAck: false,
      });
    }
  };

  const cancelTimer = (target: ActiveTimer) =>
    setTimers(timers.filter((t) => !sameCell(t, target.habitId, target.day)));

  // Interval ref'lerini her render'da güncel tut
  timersRef.current = timers;
  weekRef.current = week;
  finishTimerRef.current = finishTimer;
  autoAdvanceRef.current = autoAdvance;
  timerSettingsRef.current = timerSettings;
  reloadBlockedRef.current =
    noteTarget !== null || habitPageTarget !== null || planOpen || program.target !== null;

  // --- Render ---
  if (!authReady) return <LoadingScreen />;
  if (!session) return <Login />;
  if (!week) return <LoadingScreen error={err} />;

  const weekTotalMin = week.habits.reduce(
    (a, h) => a + (week.minutes[h.id] ?? []).reduce((s, m) => s + m, 0),
    0
  );
  const coins = wallet.coins;
  // Gerçek e-posta artık auth kimliği (giriş e-postası)
  const contactEmail = session.user.email ?? "";
  const displayName =
    (session.user.user_metadata?.display_name as string) || username;
  const avatarUrl =
    (session.user.user_metadata?.avatar_url as string) || null;
  const memberSince = session.user.created_at;

  // Hafta görünümünde gösterilen hafta (güncel ya da Haftalar'dan seçilen)
  const shownWeek = viewedWeek ?? week;
  const viewingOther = viewedWeek !== null;

  // --- Bugün paneli (sol) için hesaplamalar ---
  const today = new Date();
  const todayISO = toISODate(today);
  const todayIndex = Math.round(
    (Date.parse(todayISO) - Date.parse(week.startDate)) / 86400000
  );
  const todayInWeek = todayIndex >= 0 && todayIndex <= 6;
  const dateLabel = `${String(today.getDate()).padStart(2, "0")} ${
    TR_MONTHS[today.getMonth()]
  }`;
  const dayName = TR_DAYS[today.getDay()];
  const todayMinutes: Record<string, number> = {};
  for (const h of week.habits)
    todayMinutes[h.id] = todayInWeek ? week.minutes[h.id]?.[todayIndex] ?? 0 : 0;
  const runningHabitIds = new Set(
    timers.filter((t) => isRunning(t) && t.day === todayIndex).map((t) => t.habitId)
  );
  // Gündem handler'ları
  const addHabitItem = async (habitId: string, habitName: string) => {
    if (!userId || todos.some((t) => t.habitId === habitId)) return;
    try {
      const item = await addTodo(userId, todayISO, habitId, habitName, todos.length);
      setTodos((cur) => [...cur, item]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gündem eklenemedi");
    }
  };
  const addTodoItem = async (title: string, extra?: TodoExtra) => {
    if (!userId) return;
    try {
      const item = await addTodo(
        userId,
        todayISO,
        null,
        title,
        todos.length,
        extra
      );
      setTodos((cur) => [...cur, item]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Yapılacak eklenemedi");
    }
  };
  const toggleTodo = (id: string, done: boolean) => {
    setTodos((cur) => cur.map((t) => (t.id === id ? { ...t, done } : t)));
    setTodoDone(id, done).catch(() => {});
  };
  const deleteItem = (id: string) => {
    setTodos((cur) => cur.filter((t) => t.id !== id));
    deleteTodo(id).catch(() => {});
  };
  // Geciken to-do işlemleri
  const moveOverdueToToday = (id: string) => {
    const item = overdueTodos.find((t) => t.id === id);
    if (!item) return;
    setOverdueTodos((cur) => cur.filter((t) => t.id !== id));
    setTodos((cur) => [...cur, { ...item, day: todayISO }]);
    updateTodoDay(id, todayISO).catch(() => {});
  };
  const completeOverdue = (id: string) => {
    setOverdueTodos((cur) => cur.filter((t) => t.id !== id));
    setTodoDone(id, true).catch(() => {});
  };
  const deleteOverdue = (id: string) => {
    setOverdueTodos((cur) => cur.filter((t) => t.id !== id));
    deleteTodo(id).catch(() => {});
  };
  // Hatırlatıcı ekle (sağ panel + takvim ortak)
  const addReminderItem = async (title: string, targetAt: string, description?: string) => {
    if (!userId) return;
    try {
      const r = await addReminder(userId, title, targetAt, description);
      setReminders((cur) => [...cur, r]);
    } catch (e: unknown) {
      const msg = e && typeof e === "object" && "message" in e ? String((e as {message:string}).message) : String(e);
      console.error("Hatırlatıcı eklenemedi:", msg, e);
      setErr("Hatırlatıcı eklenemedi: " + msg);
    }
  };
  // Hatırlatıcıyı sil / tamamla (sağ panel + takvim + alarm popup'ı ortak)
  const deleteReminderItem = (id: string) => {
    setReminders((cur) => cur.filter((r) => r.id !== id));
    deleteReminder(id).catch((e) => {
      console.error("Hatırlatıcı silinemedi:", e);
      setErr("Hatırlatıcı silinemedi, sayfayı yenileyip tekrar dene.");
    });
  };
  // Günlük planı elle aç (kayıtlı toplar kaldığı yerden gelir)
  const openDailyPlan = () => {
    loadDailyPlan(todayISO)
      .then((p) => {
        setPlanBalls(p?.balls ?? []);
        setPlanOpen(true);
      })
      .catch(() => setErr("Günlük plan açılamadı"));
  };
  // Takvim popup'ından gün notu kaydet; gün açık haftadaysa state'i de tazele
  const saveCalDayNote = (dayISO: string, note: string) => {
    if (!userId) return;
    setDayNote(userId, dayISO, note).catch(() => {});
    const patch = (w: WeekData | null): WeekData | null => {
      if (!w) return w;
      const idx = Math.round((Date.parse(dayISO) - Date.parse(w.startDate)) / 86400000);
      if (idx < 0 || idx > 6) return w;
      const dayNotes = [...w.dayNotes];
      dayNotes[idx] = note || null;
      return { ...w, dayNotes };
    };
    setWeek((w) => patch(w));
    setViewedWeek((w) => patch(w));
  };
  // Takvimden to-do eklendi/değişti → bugünü ve gecikenleri tazele
  const calTodosChanged = (dayISO: string) => {
    if (dayISO === todayISO) {
      loadDayTodos(todayISO).then(setTodos).catch(() => {});
    } else if (dayISO < todayISO) {
      loadOverdueTodos(todayISO).then(setOverdueTodos).catch(() => {});
    }
  };
  // "başla": sayacı başlat VE kare popup'ını aç (haftalıktaki gibi açık kalsın)
  const startHabit = (habitId: string) => {
    if (!todayInWeek) return;
    requestStart(habitId, todayIndex, {
      workTargetMs: null,
      plannedBreakMs: null,
      cycles: 1,
      topicId: null,
      topicName: null,
    });
    setCellSel({ habitId, day: todayIndex });
  };
  // Gündemdeki etkinliğe tekrar tıkla → o karenin (sayaç) popup'ını aç
  const openHabit = (habitId: string) => {
    if (!todayInWeek) return;
    setCellSel({ habitId, day: todayIndex });
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand-btn" onClick={() => navigate("week")}>
          <Brand size="sm" tagline={false} />
        </button>
        <div className="topbar-right" />
      </header>

      {err ? <div className="banner-err"><IconWarning size={14} /> {err}</div> : null}

      <main className="main">
        <div
          className={`page ${
            view === "week" && (!viewingOther || programWeek) ? "wide" : ""
          }`}
        >
        {view === "week" ? (
          (() => {
            const planSummary = (
              <PlanSummary
                habits={week.habits}
                balls={planBalls}
                onOpen={openDailyPlan}
              />
            );
            const grid = programWeek ? (
              <ProgramView
                api={program}
                userId={userId ?? ""}
                monday={programWeek}
                onMonday={setProgramWeek}
                onExit={() => openWeek(programWeek)}
                onOpenDayNote={(day, label) => setNoteTarget({ day, label })}
                bottom={planSummary}
              />
            ) : (
              <WeekGrid
                week={shownWeek}
                userId={userId ?? ""}
                activeTimers={
                  viewingOther
                    ? []
                    : timers.filter((t) => t.weekStart === week?.startDate)
                }
                onChange={applyWeek}
                onArchiveHabit={handleArchiveHabit}
                sel={cellSel}
                onSelChange={setCellSel}
                onOpenHabitPage={(habitId, name) =>
                  setHabitPageTarget({ habitId, name })
                }
                onOpenDayNote={(day, label) => setNoteTarget({ day, label })}
                prevTotals={prevTotals}
                health={viewingOther ? null : healthMap}
                viewingOther={viewingOther}
                onPrevWeek={() =>
                  openWeek(toISODate(addDays(shownWeek.startDate, -7)))
                }
                onNextWeek={() =>
                  openWeek(toISODate(addDays(shownWeek.startDate, 7)))
                }
                onToday={() => openWeek(week.startDate)}
                onProgram={() => {
                  setCellSel(null);
                  setProgramWeek(shownWeek.startDate);
                }}
                bottom={viewingOther ? null : planSummary}
              />
            );
            if (viewingOther && !programWeek) {
              return (
                <>
                  <div className="viewing-banner">
                    <span>
                      {shownWeek.weekNumber}. hafta görüntüleniyor (geçmiş kayıt)
                    </span>
                    <button
                      className="ghost-btn small"
                      onClick={() => {
                        setCellSel(null);
                        setViewedWeek(null);
                      }}
                    >
                      Güncel haftaya dön
                    </button>
                  </div>
                  <div className="week-main">{grid}</div>
                </>
              );
            }
            return (
              <div className="week-layout">
                <TimerPanel
                  timers={timers}
                  week={week}
                  todayIndex={todayIndex}
                  userId={userId ?? ""}
                  settings={timerSettings}
                  onUpdateSettings={(s) => {
                    setTimerSettings(s);
                    localStorage.setItem("tn.timer-settings", JSON.stringify(s));
                  }}
                  onPause={pauseTimer}
                  onResume={(t) =>
                    requestStart(t.habitId, t.day, {
                      workTargetMs: t.workTargetMs,
                      plannedBreakMs: t.plannedBreakMs,
                      cycles: t.cyclesTotal,
                      topicId: t.topicId,
                      topicName: t.topicName,
                    })
                  }
                  onStartBreak={startBreak}
                  onResumeWork={resumeWork}
                  onAck={ackAlarm}
                  onFinish={finishTimer}
                  onCancel={cancelTimer}
                  onStartNew={requestStart}
                />
                <div className="week-main">{grid}</div>
                <RightPanel
                  todos={todos}
                  overdueTodos={overdueTodos}
                  todayISO={todayISO}
                  goals={goals}
                  reminders={reminders}
                  onAddGoal={async (text) => {
                    if (!userId) return;
                    try {
                      const g = await addGoal(userId, todayISO, text);
                      setGoals((cur) => [...cur, g]);
                    } catch {}
                  }}
                  onDeleteGoal={async (id) => {
                    setGoals((cur) => cur.filter((g) => g.id !== id));
                    deleteGoal(id).catch(() => {});
                  }}
                  onAddReminder={addReminderItem}
                  onDeleteReminder={deleteReminderItem}
                  onAddTodo={addTodoItem}
                  onToggleTodo={toggleTodo}
                  onDeleteItem={deleteItem}
                  onMoveOverdueToToday={moveOverdueToToday}
                  onCompleteOverdue={completeOverdue}
                  onDeleteOverdue={deleteOverdue}
                  yt={yt}
                  favs={musicFavs}
                  ambientId={ambient.id}
                  ambientPlaying={ambient.playing}
                  ambientVol={ambientVol}
                  onToggleAmbient={toggleAmbient}
                  onAmbientVol={changeAmbientVol}
                  onOpenPlan={openDailyPlan}
                  tools={programWeek ? <ProgramTools api={program} /> : undefined}
                />
              </div>
            );
          })()
        ) : view === "weeks" ? (
          <WeeksPage
            year={week.year}
            weeks={weeksOfYear(week.year)}
            totals={yearTotals}
            habitSeries={yearStats?.habitSeries ?? null}
            reminders={reminders}
            currentStartISO={week.startDate}
            userId={userId ?? ""}
            onOpenWeek={openWeek}
            onOpenDayNote={(day, label) => setNoteTarget({ day, label })}
            onAddReminder={addReminderItem}
            onDeleteReminder={deleteReminderItem}
            onSaveDayNote={saveCalDayNote}
            onTodosChanged={calTodosChanged}
          />
        ) : view === "stats" ? (
          <Stats
            year={new Date().getFullYear()}
            weekTotalMin={weekTotalMin}
            currentWeek={week.weekNumber}
            stats={yearStats}
            topicsByHabit={yearTopics}
          />
        ) : view === "notes" ? (
          <NotesPage
            userId={userId ?? ""}
            onAddReminder={addReminderItem}
            onTodosChanged={calTodosChanged}
          />
        ) : view === "friends" ? (
          <FriendsPage friendCode={friendCode} />
        ) : view === "shop" ? (
          <ShopPage />
        ) : view === "activation" ? (
          <ActivationPage
            userId={userId ?? ""}
            onOpenDayNote={(day, label) => setNoteTarget({ day, label })}
          />
        ) : (
          <Profile
            userId={userId ?? ""}
            username={username}
            displayName={displayName}
            contactEmail={contactEmail}
            avatarUrl={avatarUrl}
            memberSince={memberSince}
            friendCode={friendCode}
            weekTotalMin={weekTotalMin}
            coins={coins}
          />
        )}
        </div>
      </main>


      <FlyParticles
        bursts={bursts}
        onDone={(id) => setBursts((b) => b.filter((x) => x.id !== id))}
      />

      {/* YouTube iframe React dışında (body'de gizli host) tutulur; bkz.
          useYouTube. Burada ekstra bir mount gerekmez. */}

      {/* Hafta dışındaki sayfalarda yüzen müzik/ses oynatıcı (küçük kare).
          Hafta görünümünde sağ panelde zaten gömülü oynatıcı var. */}
      {view !== "week" ? (
        <MusicFloating
          yt={yt}
          favs={musicFavs}
          current={ambient.id}
          playing={ambient.playing}
          collapsed={ambientCollapsed}
          onToggle={toggleAmbient}
          onToggleCollapse={() => setAmbientCollapsed((c) => !c)}
        />
      ) : null}

      {/* ── Sol kenar navigasyon (Dock) ──────────────────────── */}
      <nav className="side-nav">
        <CoinHud
          coins={coins}
          pending={wallet.pending}
          timers={timers}
          onHarvest={() => {
            harvestCoins().then(setWallet).catch(() => {});
          }}
        />

        <Dock
          items={[
            {
              icon: avatarUrl
                ? <img src={avatarUrl} className="snav-avatar" alt="" />
                : <div className="snav-avatar snav-initials">{initials(displayName || username)}</div>,
              label: "Profil",
              onClick: () => navigate("profile"),
              active: view === "profile",
              className: "dock-profile",
            },
            { icon: <WeekIcon />, label: "Dashboard", onClick: () => navigate("week"), active: view === "week" },
            { icon: <NotesIcon />, label: "Notlar", onClick: () => navigate("notes"), active: view === "notes" },
            { icon: <WeeksIcon />, label: "Takvim", onClick: () => navigate("weeks"), active: view === "weeks" },
            { icon: <StatsIcon />, label: "İstatistikler", onClick: () => navigate("stats"), active: view === "stats" },
            { icon: <FriendsIcon />, label: "Arkadaşlar", onClick: () => navigate("friends"), active: view === "friends" },
            { icon: <ShopIcon />, label: "Shop", onClick: () => navigate("shop"), active: view === "shop" },
            { icon: <ActivationIcon />, label: "Aktivasyon Çizelgesi", onClick: () => navigate("activation"), active: view === "activation" },
            { icon: <SettingsIcon />, label: "Ayarlar", onClick: () => navigate("profile"), active: view === "profile" },
          ] satisfies DockItemData[]}
        />
      </nav>

      {noteTarget && userId ? (
        <NotePage
          pageKey={`day:${noteTarget.day}`}
          headerLabel={`${noteTarget.label} · Günlük`}
          userId={userId}
          load={() => loadDayPage(noteTarget.day)}
          save={(title, content) =>
            saveDayPage(userId, noteTarget.day, title, content)
          }
          onClose={() => setNoteTarget(null)}
        />
      ) : null}

      {habitPageTarget && userId ? (
        <HabitDetailPage
          habitId={habitPageTarget.habitId}
          name={
            shownWeek.habits.find((h) => h.id === habitPageTarget.habitId)
              ?.name ?? habitPageTarget.name
          }
          userId={userId}
          accentColor={
            shownWeek.habits.find((h) => h.id === habitPageTarget.habitId)
              ?.color ?? null
          }
          onAccentColorChange={(color) =>
            setHabitColor(habitPageTarget.habitId, color)
          }
          icon={
            shownWeek.habits.find((h) => h.id === habitPageTarget.habitId)
              ?.icon ?? null
          }
          onIconChange={(icon) =>
            setHabitIcon(habitPageTarget.habitId, icon)
          }
          onRename={(name) => setHabitName(habitPageTarget.habitId, name)}
          onSnooze={(snoozeUntil, muted) =>
            setHabitHealthSnooze(habitPageTarget.habitId, snoozeUntil, muted)
          }
          onClose={() => setHabitPageTarget(null)}
        />
      ) : null}

      {planOpen && userId ? (
        <DailyPlanModal
          userId={userId}
          todayISO={todayISO}
          displayName={displayName || username}
          habits={week.habits}
          initialBalls={planBalls}
          initialNote={todayInWeek ? week.dayNotes[todayIndex] ?? "" : ""}
          todos={todos}
          reminders={reminders}
          onSaveNote={(note) => saveCalDayNote(todayISO, note)}
          onBallsChange={setPlanBalls}
          onToggleTodo={toggleTodo}
          onAddTodo={addTodoItem}
          onAddReminder={addReminderItem}
          onClose={() => setPlanOpen(false)}
        />
      ) : null}

      {program.target ? (
        <ProgramModal
          key={`${program.target.day}:${program.target.block?.id}`}
          api={program}
          target={program.target}
        />
      ) : null}

      {/* Hatırlatıcı alarm popup'ı */}
      {firedReminder ? (
        <div className="modal-overlay" onClick={() => setFiredReminder(null)}>
          <div className="modal reminder-alert" onClick={(e) => e.stopPropagation()}>
            <div className="ra-icon"><IconBell size={28} /></div>
            <h3 className="ra-title">{firedReminder.title}</h3>
            {firedReminder.description ? (
              <p className="ra-desc">{firedReminder.description}</p>
            ) : null}
            <button
              className="primary-btn"
              onClick={() => {
                deleteReminderItem(firedReminder.id);
                setFiredReminder(null);
              }}
            >
              Tamamlandı
            </button>
            <button className="ghost-btn" onClick={() => setFiredReminder(null)}>
              Panelde kalsın
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
