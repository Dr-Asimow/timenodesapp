export type Habit = {
  id: string;
  name: string;
  // Etkinlik rengi (hex). null/boş ise varsayılan accent rengi kullanılır.
  color: string | null;
  // Etkinlik ikonu anahtarı (ör. "sword"). null ise renk noktası gösterilir.
  icon?: string | null;
};

// minutes[habitId][dayIndex 0..6] = dakika
export type Minutes = Record<string, number[]>;

export type WeekData = {
  weekNumber: number;
  year: number;
  // Haftanın Pazartesi gününün ISO tarihi (YYYY-MM-DD)
  startDate: string;
  habits: Habit[];
  // minutes = çalışma dakikaları, breaks = mola dakikaları (hücre bazında)
  minutes: Minutes;
  breaks: Minutes;
  // notes = aktivite notları (habit+gün); dayNotes = gün notları (7 gün)
  notes: Record<string, (string | null)[]>;
  dayNotes: (string | null)[];
};

// Günlük gündem öğesi: haftalık tablodan seçilen alışkanlık (habitId dolu)
// ya da serbest yazılan yapılacak (todo). done sadece todo'larda kullanılır.
export type TodoDifficulty = "kolay" | "orta" | "zor";

export type TodoItem = {
  id: string;
  day: string; // ISO tarih (YYYY-MM-DD)
  habitId: string | null;
  title: string;
  done: boolean;
  position: number;
  // Serbest to-do'lar için ek alanlar (alışkanlık bağlılarında kullanılmaz)
  description: string | null;
  difficulty: TodoDifficulty | null;
  deadline: string | null; // ISO tarih-saat (deadline)
};

export type TimerPhase = "work" | "break";

export type ActiveTimer = {
  habitId: string;
  day: number; // 0..6
  // Sayacın ait olduğu haftanın Pazartesi ISO tarihi (YYYY-MM-DD). Böylece bir
  // sonraki haftaya taşınan (aynı gün indeksli) duraklatılmış sayaç, hedef
  // hücresine doğru yazılabilir. Eski kayıtlarda yok → "bayat" sayılıp atılır.
  weekStart?: string;
  // İçinde bulunulan evre: çalışma mı, mola mı
  phase: TimerPhase;
  // Geçerli evrenin son devam ettiği an (epoch ms); duraklatınca null
  startedAt: number | null;
  // Settle edilmiş (canlı segment hariç) toplam çalışma süresi (ms)
  workMs: number;
  // Settle edilmiş toplam mola süresi (ms)
  breakMs: number;
  // Çalışma hedefi (ms). null = sınırsız (serbest mod)
  workTargetMs: number | null;
  // Geçerli mola evresinin hedefi (ms). null = sınırsız mola
  breakTargetMs: number | null;
  // Pomodoro yapılandırmasından gelen varsayılan mola süresi ("Ara ver" kısayolu)
  plannedBreakMs: number | null;
  // Hedef dolunca alarm çalar; kullanıcı onaylayınca (ack) susar. Evre başına.
  workAlarmAck: boolean;
  breakAlarmAck: boolean;
  // Pomodoro döngü sayısı (kaç odak fazı). Serbest/tek sayaçta 1.
  cyclesTotal: number;
  // Tamamlanan odak fazı sayısı (0..cyclesTotal)
  cyclesDone: number;
  // Çalışılan konu (kalıcı, etkinliğe bağlı). null = konusuz.
  topicId: string | null;
  // Konu adı (gösterim için; topicId'den ayrı sorgu gerekmesin diye saklanır)
  topicName: string | null;
};

// Sayaç başlatma yapılandırması (config popup'tan gelir)
export type TimerConfig = {
  workTargetMs: number | null; // null = serbest (stopwatch)
  plannedBreakMs: number | null; // pomodoro mola süresi; serbestte null
  cycles: number; // pomodoro döngü sayısı; serbestte 1
  topicId: string | null; // çalışılan konu; null = konusuz
  topicName: string | null; // konu adı (gösterim için)
};

// Etkinliğe bağlı kalıcı konu (topics tablosu)
export type Topic = {
  id: string;
  habitId: string;
  name: string;
};

// Bir hücrenin konu bazında süre kırılımı (topic_minutes'ten)
export type TopicMinute = {
  topicId: string;
  name: string;
  min: number;
};

// İstatistik dağılımı için konu serisi: yıl-içi günlük kırılım + tüm-zamanlar
// toplamı. Aralık (hafta/ay/yıl/tüm) filtresi bu veriden hesaplanır.
export type TopicSeries = {
  topicId: string;
  name: string;
  daily: Record<string, number>; // yıl içi gün ISO → dk
  allMin: number;                // tüm zamanlar toplamı (bu konu)
};

export type AppState = {
  username: string;
  week: WeekData;
  // Aynı anda birden çok sayaç olabilir (çalışan + duraklatılmış).
  // Her hücre (habitId+day) için en fazla bir sayaç.
  timers?: ActiveTimer[];
};

// Günlük hedef (goals tablosu)
export type Goal = {
  id: string;
  day: string; // ISO tarih (YYYY-MM-DD)
  text: string;
};

// Hatırlatıcı (reminders tablosu)
export type Reminder = {
  id: string;
  title: string;
  description: string | null;
  target_at: string; // ISO timestamp
};

// Müzik listesi (music_playlists tablosu — isimli, sıralı)
export type MusicPlaylist = {
  id: string;
  name: string;
  position: number;
};

// Bir listedeki şarkı (music_playlist_items — aynı şarkı birden çok listede olabilir)
export type MusicPlaylistItem = {
  id: string;
  playlistId: string;
  videoId: string;
  title: string;
  position: number;
};

// Cihaz-yerel sayaç tercihleri (localStorage)
export type TimerSettings = {
  alarmEnabled: boolean;
  autoBreak: boolean; // true = mola otomatik başlar
};

// Günlük plan zaman topu: her top ayrı bir nesne. habitId null = havuzda.
export type TimeBall = {
  id: string;
  duration: number; // dakika (eski kayıtlar 10/30/60'lık top; yeniler slider değeri)
  habitId: string | null;
};

// Günlük plan (daily_plans tablosu). Gün notu day_notes'tan gelir.
export type DailyPlan = {
  day: string; // ISO tarih (YYYY-MM-DD)
  balls: TimeBall[];
  opened: boolean;
};

// Haftalık Aktivasyon Çizelgesi kaydı (activation_entries tablosu)
export type ActivationEntry = {
  id: string;
  day: string; // ISO tarih (YYYY-MM-DD)
  start: string; // "HH:MM"
  end: string; // "HH:MM"
  name: string;
  wanting: number; // İsteklilik 0–10 (aktiviteden önce)
  enjoyment: number; // Hoşlanma 0–10 (sonra)
  achievement: number; // Başarı 0–10 (sonra)
  note: string; // Aktivite notu (boş olabilir)
};

// Aktivasyon çizelgesi: günün kalkış/yatış saati (activation_sleep tablosu)
export type ActivationSleep = {
  day: string; // ISO tarih (YYYY-MM-DD)
  wake: string; // "HH:MM" veya ""
  sleep: string; // "HH:MM" veya ""
};

// Haftalık program bloğu (program_blocks tablosu)
export type ProgramRepeat = "none" | "weekly" | "biweekly" | "monthly";
export type ProgramBlock = {
  id: string;
  day: string | null; // ISO tarih; null = kaydedilmiş blok (şablon)
  until: string | null; // tekrarın son günü (dahil); null = süresiz
  skip: string[]; // tekrardan tek tek kaldırılan günler
  name: string;
  goal: string;
  category: string;
  duration: number | null; // dakika
  start: string; // "HH:MM" veya ""
  end: string; // "HH:MM" veya ""
  repeat: ProgramRepeat;
  color: string | null; // null = tema rengi
  position: number; // gün içindeki sıra
};
