import { useState } from "react";
import { formatMinutes } from "../heat";
import { mondayOf, addDays, toISODate, weeksOfYear } from "../storage";
import type { HabitSeries, YearStats } from "../db";
import type { TopicSeries } from "../types";

const MONTHS_TR = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];
const DAYS_TR = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

// Etkinlik rengi yoksa kullanılacak yedek palet
const PALETTE = [
  "#5b8def", "#e5894d", "#3fb950", "#a371f7",
  "#f778ba", "#e3b341", "#56d4dd", "#db61a2",
];

function colorOf(h: { color: string | null }, idx: number): string {
  return h.color || PALETTE[idx % PALETTE.length];
}

function dayLabel(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return `${d.getDate()} ${MONTHS_TR[d.getMonth()]}`;
}

type DistRange = "all" | "year" | "month" | "week";

// Konu serilerini seçili aralığa göre dakikaya indir (çubuklarla aynı mantık):
// tüm → allMin, yıl → o yılın günleri, ay/hafta → o günlerin toplamı.
function topicMinutesOf(
  series: TopicSeries[],
  range: DistRange,
  year: number,
  weekISOs: string[],
  monthISOs: string[]
): { topicId: string; name: string; min: number }[] {
  const sumDays = (t: TopicSeries, isos: string[]) =>
    isos.reduce((acc, iso) => acc + (t.daily[iso] ?? 0), 0);
  return series
    .map((t) => ({
      topicId: t.topicId,
      name: t.name,
      min:
        range === "all"
          ? t.allMin
          : range === "year"
          ? sumDays(t, Object.keys(t.daily).filter((d) => d.startsWith(`${year}-`)))
          : sumDays(t, range === "month" ? monthISOs : weekISOs),
    }))
    .filter((t) => t.min > 0)
    .sort((a, b) => b.min - a.min);
}
type TrendMode = "weekly" | "monthly";

export function Stats({
  year,
  weekTotalMin,
  stats,
  topicsByHabit,
}: {
  year: number;
  weekTotalMin: number;
  currentWeek: number;
  stats: YearStats | null;
  topicsByHabit: Record<string, TopicSeries[]>;
}) {
  const [mode, setMode] = useState<TrendMode>("weekly");
  const [offset, setOffset] = useState(0); // 0 = bu hafta/ay, negatif = geçmiş
  const [range, setRange] = useState<DistRange>("year");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!stats) {
    return (
      <div className="stats-page">
        <h2 className="stats-head">İstatistikler · {year}</h2>
        <p className="muted small">Yükleniyor…</p>
      </div>
    );
  }

  // Bu hafta / bu ay gün listeleri (dağılım için, offset'siz)
  const thisWeekISOs = weekDays(0);
  const thisMonthISOs = monthDays(0);

  function sumDays(h: HabitSeries, isos: string[]): number {
    return isos.reduce((acc, iso) => acc + (h.daily[iso] ?? 0), 0);
  }

  const distribution =
    range === "all"
      ? stats.allTimePerHabit
      : range === "year"
      ? stats.perHabit
      : stats.habitSeries
          .map((h) => ({
            id: h.id,
            name: h.name,
            color: h.color,
            min: sumDays(h, range === "month" ? thisMonthISOs : thisWeekISOs),
          }))
          .filter((x) => x.min > 0)
          .sort((a, b) => b.min - a.min);
  const maxHabit = distribution[0]?.min ?? 0;

  const RANGES: [DistRange, string][] = [
    ["all", "Tüm zamanlar"],
    ["year", "Yıllık"],
    ["month", "Aylık"],
    ["week", "Haftalık"],
  ];

  return (
    <div className="stats-page">
      <h2 className="stats-head">İstatistikler · {year}</h2>

      <div className="stats-cards">
        <BigCard label={`${year} toplam`} value={formatMinutes(stats.totalWork)} />
        <BigCard label="Bu hafta" value={formatMinutes(weekTotalMin)} />
        <BigCard label="Aktif gün" value={`${stats.activeDays}`} />
        <BigCard
          label="En verimli gün"
          value={stats.bestDay ? formatMinutes(stats.bestDay.min) : "—"}
          sub={stats.bestDay ? dayLabel(stats.bestDay.day) : undefined}
        />
      </div>

      <section className="stats-section">
        <div className="stats-title-row">
          <h3 className="stats-title">Etkinlik dağılımı</h3>
          <div className="range-tags">
            {RANGES.map(([r, label]) => (
              <button
                key={r}
                className={`range-tag${range === r ? " on" : ""}`}
                onClick={() => setRange(r)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {distribution.length === 0 ? (
          <p className="muted small">Bu aralıkta kayıt yok.</p>
        ) : (
          <div className="habit-bars">
            {distribution.map((h, i) => {
              const topics = topicMinutesOf(
                topicsByHabit[h.id] ?? [],
                range,
                year,
                thisWeekISOs,
                thisMonthISOs
              );
              const expanded = expandedId === h.id;
              const topicSum = topics.reduce((a, t) => a + t.min, 0);
              const untracked = Math.max(0, h.min - topicSum);
              const maxTopic = Math.max(1, untracked, ...topics.map((t) => t.min));
              return (
                <div key={h.id}>
                  <div
                    className={`habit-bar-row${topics.length ? " expandable" : ""}${expanded ? " open" : ""}`}
                    onClick={() =>
                      topics.length && setExpandedId(expanded ? null : h.id)
                    }
                  >
                    <span className="habit-bar-name">
                      <span className="habit-dot" style={{ background: colorOf(h, i) }} />
                      <span className="habit-bar-name-text">{h.name}</span>
                      {topics.length ? (
                        <span className="habit-expand-caret">{expanded ? "▾" : "▸"}</span>
                      ) : null}
                    </span>
                    <div className="habit-bar-track">
                      <div
                        className="habit-bar-fill"
                        style={{ width: `${maxHabit > 0 ? (h.min / maxHabit) * 100 : 0}%` }}
                      />
                    </div>
                    <span className="habit-bar-val">{formatMinutes(h.min)}</span>
                  </div>
                  {expanded ? (
                    <ul className="habit-topic-list">
                      {topics.map((t) => (
                        <li className="habit-topic-row" key={t.topicId}>
                          <span className="habit-topic-name">{t.name}</span>
                          <div className="habit-topic-track">
                            <div
                              className="habit-topic-fill"
                              style={{
                                width: `${(t.min / maxTopic) * 100}%`,
                                background: colorOf(h, i),
                              }}
                            />
                          </div>
                          <span className="habit-topic-val">{formatMinutes(t.min)}</span>
                        </li>
                      ))}
                      {untracked > 0 ? (
                        <li className="habit-topic-row muted">
                          <span className="habit-topic-name">Konusuz</span>
                          <div className="habit-topic-track">
                            <div
                              className="habit-topic-fill dim"
                              style={{ width: `${(untracked / maxTopic) * 100}%` }}
                            />
                          </div>
                          <span className="habit-topic-val">{formatMinutes(untracked)}</span>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="stats-section">
        <div className="stats-title-row">
          <h3 className="stats-title">Etkinlik ölçümü</h3>
          <div className="mode-toggle stats-mode">
            <button
              className={mode === "weekly" ? "on" : ""}
              onClick={() => { setMode("weekly"); setOffset(0); }}
            >
              Haftalık
            </button>
            <button
              className={mode === "monthly" ? "on" : ""}
              onClick={() => { setMode("monthly"); setOffset(0); }}
            >
              Aylık
            </button>
          </div>
        </div>

        {stats.habitSeries.length === 0 ? (
          <p className="muted small">Henüz kayıt yok.</p>
        ) : (
          <TrendChart
            series={stats.habitSeries}
            mode={mode}
            offset={offset}
            onOffset={setOffset}
          />
        )}
      </section>

      <section className="stats-section">
        <PeriodCompare series={stats.habitSeries} year={year} />
      </section>
    </div>
  );
}

// --- Trend grafiği (günlük kırılım, hafta/ay gezinme, hover ipucu) ---

// offset'e göre haftanın 7 gününün ISO'ları (Pzt..Paz)
function weekDays(offset: number): string[] {
  const monday = mondayOf(new Date());
  const startISO = toISODate(addDays(toISODate(monday), offset * 7));
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(startISO, i)));
}

// offset'e göre ayın tüm günlerinin ISO'ları
function monthDays(offset: number): string[] {
  const base = new Date();
  const d = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const yr = d.getFullYear();
  const mo = d.getMonth();
  const n = new Date(yr, mo + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => toISODate(new Date(yr, mo, i + 1)));
}

function TrendChart({
  series: allSeries,
  mode,
  offset,
  onOffset,
}: {
  series: HabitSeries[];
  mode: TrendMode;
  offset: number;
  onOffset: (o: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);

  const dayISOs = mode === "weekly" ? weekDays(offset) : monthDays(offset);
  const n = dayISOs.length;
  // Yalnız gösterilen dönemin yılında kaydı olan etkinlikler (eski yıllarınkiler kalabalık etmesin)
  const years = new Set(dayISOs.map((d) => d.slice(0, 4)));
  const series = allSeries.filter((h) =>
    Object.entries(h.daily).some(([d, v]) => v > 0 && years.has(d.slice(0, 4)))
  );
  const vals = (h: HabitSeries) => dayISOs.map((iso) => h.daily[iso] ?? 0);
  const maxVal = Math.max(1, ...series.flatMap((h) => vals(h)));

  const W = 720, H = 240, padL = 38, padR = 14, padT = 12, padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const x = (i: number) => padL + (n <= 1 ? 0 : (i / (n - 1)) * plotW);
  const y = (v: number) => padT + (1 - v / maxVal) * plotH;

  const yTicks = [0, 0.5, 1].map((f) => ({ v: maxVal * f, yPos: padT + (1 - f) * plotH }));

  // X etiketleri: haftalık → gün adları; aylık → her ~5. gün
  const xLabels: { i: number; text: string }[] = [];
  if (mode === "weekly") {
    for (let i = 0; i < n; i++) xLabels.push({ i, text: DAYS_TR[i] });
  } else {
    const step = Math.max(1, Math.ceil(n / 8));
    for (let i = 0; i < n; i += step)
      xLabels.push({ i, text: `${i + 1}` });
  }

  // Gezinme başlığı (seçili aralık)
  let rangeTitle: string;
  if (mode === "weekly") {
    const a = new Date(dayISOs[0] + "T00:00:00");
    const b = new Date(dayISOs[6] + "T00:00:00");
    rangeTitle =
      a.getMonth() === b.getMonth()
        ? `${a.getDate()} – ${b.getDate()} ${MONTHS_TR[a.getMonth()]}`
        : `${a.getDate()} ${MONTHS_TR[a.getMonth()]} – ${b.getDate()} ${MONTHS_TR[b.getMonth()]}`;
  } else {
    const d = new Date(dayISOs[0] + "T00:00:00");
    rangeTitle = `${MONTHS_TR[d.getMonth()]} ${d.getFullYear()}`;
  }

  const hoverISO = hover != null ? dayISOs[hover] : null;
  const hoverItems =
    hoverISO != null
      ? series
          .map((h, i) => ({ name: h.name, color: colorOf(h, i), min: h.daily[hoverISO] ?? 0 }))
          .filter((x) => x.min > 0)
          .sort((a, b) => b.min - a.min)
      : [];
  const hoverPct = hover != null ? (x(hover) / W) * 100 : 0;
  const hoverLabel =
    hoverISO != null
      ? mode === "weekly"
        ? `${DAYS_TR[hover!]} · ${new Date(hoverISO + "T00:00:00").getDate()} ${MONTHS_TR[new Date(hoverISO + "T00:00:00").getMonth()]}`
        : dayLabel(hoverISO)
      : "";

  return (
    <div className="trend-wrap">
      <div className="trend-nav">
        <button className="trend-arrow" onClick={() => onOffset(offset - 1)} title="Önceki">‹</button>
        <span className="trend-range">{rangeTitle}</span>
        <button
          className="trend-arrow"
          onClick={() => onOffset(Math.min(0, offset + 1))}
          disabled={offset >= 0}
          title="Sonraki"
        >
          ›
        </button>
      </div>

      <div className="trend-chart-wrap">
        <svg
          className="line-chart"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          onMouseLeave={() => setHover(null)}
        >
          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line x1={padL} y1={t.yPos} x2={W - padR} y2={t.yPos} className="lc-grid" />
              <text x={padL - 6} y={t.yPos + 3} className="lc-axis" textAnchor="end">
                {formatMinutes(t.v)}
              </text>
            </g>
          ))}

          {xLabels.map((l) => (
            <text key={l.i} x={x(l.i)} y={H - 8} className="lc-axis" textAnchor="middle">
              {l.text}
            </text>
          ))}

          {/* Hover dikey göstergesi */}
          {hover != null ? (
            <line x1={x(hover)} y1={padT} x2={x(hover)} y2={padT + plotH} className="lc-cursor" />
          ) : null}

          {/* Çizgiler */}
          {series.map((h, idx) => {
            const data = vals(h);
            const pts = data.map((v, i) => `${x(i)},${y(v)}`).join(" ");
            return (
              <polyline
                key={h.id}
                points={pts}
                fill="none"
                stroke={colorOf(h, idx)}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}

          {/* Hover noktaları */}
          {hover != null
            ? series.map((h, idx) => {
                const v = h.daily[dayISOs[hover]] ?? 0;
                if (v <= 0) return null;
                return (
                  <circle key={h.id} cx={x(hover)} cy={y(v)} r={3.5} fill={colorOf(h, idx)} />
                );
              })
            : null}

          {/* Şeffaf hover yakalama bölgeleri (gün başına) */}
          {dayISOs.map((iso, i) => (
            <rect
              key={iso}
              x={padL + (n <= 1 ? 0 : ((i - 0.5) / (n - 1)) * plotW)}
              y={padT}
              width={n <= 1 ? plotW : plotW / (n - 1)}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>

        {hover != null && hoverItems.length > 0 ? (
          <div
            className="trend-tip"
            style={{
              left: `${hoverPct}%`,
              transform: `translateX(${hoverPct > 60 ? "-100%" : "0"})`,
            }}
          >
            <div className="trend-tip-day">{hoverLabel}</div>
            {hoverItems.map((it) => (
              <div className="trend-tip-row" key={it.name}>
                <span className="trend-tip-dot" style={{ background: it.color }} />
                <span className="trend-tip-name">{it.name}</span>
                <span className="trend-tip-val">{formatMinutes(it.min)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Dönem özeti: etkinlik başına toplam + genel toplam (renk açıklaması da budur) */}
      <PeriodSummary series={series} dayISOs={dayISOs} />
    </div>
  );
}

// Seçili günlerde bir etkinliğin toplam dakikası
function sumISOs(h: HabitSeries, isos: string[]): number {
  return isos.reduce((acc, iso) => acc + (h.daily[iso] ?? 0), 0);
}

function PeriodSummary({ series, dayISOs }: { series: HabitSeries[]; dayISOs: string[] }) {
  const totals = series.map((h, i) => ({
    id: h.id,
    name: h.name,
    color: colorOf(h, i),
    min: sumISOs(h, dayISOs),
  }));
  const grand = totals.reduce((a, t) => a + t.min, 0);
  const maxTot = Math.max(1, ...totals.map((t) => t.min));
  return (
    <div className="period-summary">
      <div className="period-summary-head">
        <span className="muted small">Bu dönemde toplam</span>
        <strong>{grand > 0 ? formatMinutes(grand) : "—"}</strong>
      </div>
      <div className="habit-bars">
        {totals.map((t) => (
          <div className={`habit-bar-row${t.min === 0 ? " period-zero" : ""}`} key={t.id}>
            <span className="habit-bar-name">
              <span className="habit-dot" style={{ background: t.color }} />
              <span className="habit-bar-name-text">{t.name}</span>
            </span>
            <div className="habit-bar-track">
              {t.min > 0 ? (
                <div
                  className="habit-bar-fill"
                  style={{ width: `${(t.min / maxTot) * 100}%`, background: t.color }}
                />
              ) : null}
            </div>
            <span className="habit-bar-val">{t.min > 0 ? formatMinutes(t.min) : "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Hafta / Ay karşılaştırma ---

type PeriodOption = { key: string; label: string; days: string[] };

// Yılın (bugüne kadarki) haftaları ya da ayları, seçim listesi için
function periodOptions(year: number, mode: TrendMode): PeriodOption[] {
  const today = toISODate(new Date());
  if (mode === "weekly") {
    return weeksOfYear(year)
      .filter((w) => w.startISO <= today)
      .map((w) => {
        const days = Array.from({ length: 7 }, (_, i) => toISODate(addDays(w.startISO, i)));
        const a = new Date(days[0] + "T00:00:00");
        const b = new Date(days[6] + "T00:00:00");
        const range =
          a.getMonth() === b.getMonth()
            ? `${a.getDate()} – ${b.getDate()} ${MONTHS_TR[a.getMonth()]}`
            : `${a.getDate()} ${MONTHS_TR[a.getMonth()]} – ${b.getDate()} ${MONTHS_TR[b.getMonth()]}`;
        return { key: w.startISO, label: `${w.weekNumber}. hafta · ${range}`, days };
      });
  }
  const opts: PeriodOption[] = [];
  for (let m = 0; m < 12; m++) {
    const first = toISODate(new Date(year, m, 1));
    if (first > today) break;
    const n = new Date(year, m + 1, 0).getDate();
    const days = Array.from({ length: n }, (_, i) => toISODate(new Date(year, m, i + 1)));
    opts.push({ key: first, label: `${MONTHS_TR[m]} ${year}`, days });
  }
  return opts;
}

// Fark metni: +/− işaretli süre
function diffText(d: number): string {
  if (d === 0) return "—";
  return `${d > 0 ? "+" : "−"}${formatMinutes(Math.abs(d))}`;
}

// Azalış 2 saati geçmiyorsa sarı (hafif), geçiyorsa kırmızı
function diffClass(d: number): string {
  const tone = d > 0 ? " up" : d < -120 ? " down" : d < 0 ? " mild" : "";
  return `cmp-val cmp-diff${tone}`;
}

function PeriodCompare({ series, year }: { series: HabitSeries[]; year: number }) {
  const [mode, setMode] = useState<TrendMode>("weekly");
  const [keyA, setKeyA] = useState<string | null>(null);
  const [keyB, setKeyB] = useState<string | null>(null);

  // Kayıt tutulan ilk yıldan bu yıla: geçmiş yılların dönemleri de seçilebilir
  const firstDay = series.flatMap((h) => Object.keys(h.daily)).sort()[0];
  const firstYear = Math.min(year, firstDay ? Number(firstDay.slice(0, 4)) : year);
  const groups = Array.from({ length: year - firstYear + 1 }, (_, i) => firstYear + i)
    .map((y) => ({ year: y, options: periodOptions(y, mode) }))
    .filter((g) => g.options.length > 0);
  const options = groups.flatMap((g) => g.options);
  // Varsayılan: 1. = bir önceki dönem, 2. = son dönem
  const optA = options.find((o) => o.key === keyA) ?? options[options.length - 2] ?? options[0];
  const optB = options.find((o) => o.key === keyB) ?? options[options.length - 1];

  function switchMode(m: TrendMode) {
    setMode(m);
    setKeyA(null);
    setKeyB(null);
  }

  const rows =
    optA && optB
      ? series
          .map((h, i) => ({
            id: h.id,
            name: h.name,
            color: colorOf(h, i),
            a: sumISOs(h, optA.days),
            b: sumISOs(h, optB.days),
          }))
          .filter((r) => r.a > 0 || r.b > 0)
      : [];
  const totalA = rows.reduce((s, r) => s + r.a, 0);
  const totalB = rows.reduce((s, r) => s + r.b, 0);
  const unit = mode === "weekly" ? "hafta" : "ay";

  return (
    <>
      <div className="stats-title-row">
        <h3 className="stats-title">Hafta / Ay karşılaştırma</h3>
        <div className="mode-toggle stats-mode">
          <button className={mode === "weekly" ? "on" : ""} onClick={() => switchMode("weekly")}>
            Haftalık
          </button>
          <button className={mode === "monthly" ? "on" : ""} onClick={() => switchMode("monthly")}>
            Aylık
          </button>
        </div>
      </div>

      {!optA || !optB ? (
        <p className="muted small">Karşılaştırılacak {unit} yok.</p>
      ) : (
        <>
          <div className="cmp-pickers">
            {[
              { label: `1. ${unit}`, opt: optA, set: setKeyA },
              { label: `2. ${unit}`, opt: optB, set: setKeyB },
            ].map((p) => (
              <label className="cmp-picker" key={p.label}>
                <span className="muted small">{p.label}</span>
                <select value={p.opt.key} onChange={(e) => p.set(e.target.value)}>
                  {groups.map((g) => (
                    <optgroup key={g.year} label={String(g.year)}>
                      {g.options.map((o) => (
                        <option key={o.key} value={o.key}>{o.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {rows.length === 0 ? (
            <p className="muted small">Bu iki dönemde kayıt yok.</p>
          ) : (
            <div className="cmp-table">
              <div className="cmp-row cmp-head muted small">
                <span>Etkinlik</span>
                <span>1. {unit}</span>
                <span>2. {unit}</span>
                <span>Fark</span>
              </div>
              {rows.map((r) => (
                <div className="cmp-row" key={r.id}>
                  <span className="habit-bar-name">
                    <span className="habit-dot" style={{ background: r.color }} />
                    <span className="habit-bar-name-text">{r.name}</span>
                  </span>
                  <span className="cmp-val">{r.a > 0 ? formatMinutes(r.a) : "—"}</span>
                  <span className="cmp-val">{r.b > 0 ? formatMinutes(r.b) : "—"}</span>
                  {/* Bir tarafta kayıt yoksa fark boş (—) kalır */}
                  {r.a > 0 && r.b > 0 ? (
                    <span className={diffClass(r.b - r.a)}>{diffText(r.b - r.a)}</span>
                  ) : (
                    <span className="cmp-val cmp-diff">—</span>
                  )}
                </div>
              ))}
              <div className="cmp-row cmp-total">
                <span>Genel toplam</span>
                <span className="cmp-val">{formatMinutes(totalA)}</span>
                <span className="cmp-val">{formatMinutes(totalB)}</span>
                <span className={diffClass(totalB - totalA)}>{diffText(totalB - totalA)}</span>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

function BigCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label muted small">{label}</div>
      {sub ? <div className="stat-sub muted small">{sub}</div> : null}
    </div>
  );
}
