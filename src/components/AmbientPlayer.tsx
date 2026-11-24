import { useState } from "react";
import { SOUNDS, type AmbientId } from "../ambient";
import type { YouTubeApi } from "../useYouTube";
import type { MusicPlaylistsApi } from "../useMusicPlaylists";
import type { YTPlaylistItem } from "../youtubeApi";
import { MusicSearch } from "./MusicSearch";
import { MusicPlaylistsPopup, SongListMenu } from "./MusicPlaylists";
import { Collapse } from "./Collapse";

// Ortak ambient ses butonları. compact=true daha küçük yerleşim.
export function AmbientButtons({
  current,
  playing,
  compact,
  onToggle,
}: {
  current: AmbientId | null;
  playing: boolean;
  compact?: boolean;
  onToggle: (id: AmbientId) => void;
}) {
  return (
    <div className={`ambient-grid${compact ? " compact" : ""}`}>
      {SOUNDS.map((s) => {
        const on = current === s.id && playing;
        return (
          <button
            key={s.id}
            className={`ambient-btn${on ? " on" : ""}`}
            onClick={() => onToggle(s.id)}
            title={s.label}
          >
            <span className="ambient-ic">{s.icon}</span>
            <span className="ambient-lbl">{s.label}</span>
            {on ? <span className="ambient-eq">♪</span> : null}
          </button>
        );
      })}
    </div>
  );
}

// Tema uyumlu ses çubuğu (hem müzik hem ortam sesleri için ortak).
export function VolumeSlider({
  value,
  onChange,
  icon = "🔉",
}: {
  value: number;
  onChange: (v: number) => void;
  icon?: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="vol-row">
      <span className="vol-ic">{icon}</span>
      <input
        className="vol-range"
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => onChange(parseInt(e.target.value, 10) / 100)}
        style={{
          background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--panel-2) ${pct}%, var(--panel-2) 100%)`,
        }}
      />
    </div>
  );
}

// Playlist şarkı listesi
function PlaylistView({ yt }: { yt: YouTubeApi }) {
  const [expanded, setExpanded] = useState(false);

  if (yt.playlistItems.length === 0) return null;

  return (
    <div className="pl-view">
      <button
        className="pl-toggle"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="pl-toggle-ic">{expanded ? "▾" : "▸"}</span>
        <span className="pl-toggle-lbl">
          Playlist ({yt.playlistItems.length} şarkı)
        </span>
      </button>
      <Collapse open={expanded}>
        <div className="pl-list">
          {yt.playlistItems.map((item, i) => {
            const active = i === yt.playlistIndex;
            return (
              <button
                key={`${item.videoId}-${i}`}
                className={`pl-item${active ? " active" : ""}`}
                onClick={() => yt.playAt(i)}
                title={item.title}
              >
                <span className="pl-item-no">{i + 1}</span>
                <span className="pl-item-title">{item.title}</span>
                {active && <span className="pl-item-eq">♪</span>}
              </button>
            );
          })}
        </div>
      </Collapse>
    </div>
  );
}

const ACTIVE_LIST_KEY = "tn.music.activeList";

// YouTube kontrolleri (link kutusu + oynatıcı). Hem kart hem floating kullanır.
// favs verilirse çalan şarkının yanında yıldız + Listeler bölümü görünür.
function YouTubeControls({ yt, favs }: { yt: YouTubeApi; favs?: MusicPlaylistsApi }) {
  const [input, setInput] = useState("");
  const [err, setErr] = useState(false);
  const [showLists, setShowLists] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [starAnchor, setStarAnchor] = useState<HTMLElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(
    () => localStorage.getItem(ACTIVE_LIST_KEY)
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (yt.loadInput(input)) {
      setErr(false);
      setInput("");
    } else {
      setErr(true);
    }
  }

  // Seçili liste (yoksa ilk liste)
  const activeList =
    favs?.playlists.find((p) => p.id === activeId) ?? favs?.playlists[0] ?? null;

  function playList(playlistId: string) {
    if (!favs) return;
    const items: YTPlaylistItem[] = favs.itemsOf(playlistId).map((s, i) => ({
      videoId: s.videoId,
      title: s.title,
      thumbnail: `https://img.youtube.com/vi/${s.videoId}/default.jpg`,
      position: i,
    }));
    if (items.length === 0) return;
    yt.playList(items, 0);
  }

  function chooseList(playlistId: string) {
    setActiveId(playlistId);
    localStorage.setItem(ACTIVE_LIST_KEY, playlistId);
    setPickOpen(false);
    playList(playlistId);
  }

  const hasPlaylist = yt.playlistItems.length > 0;

  return (
    <div className="yt-block">
      {/* Listeler seçici */}
      {favs ? (
        <div className="mlist-bar">
          <div className="mlist-select-wrap">
            <button
              className="mlist-select"
              onClick={() => setPickOpen((v) => !v)}
              title="Liste seç ve çal"
            >
              <span className="fav-open-star">★</span>
              <span className="mlist-name">{activeList?.name ?? "Liste yok"}</span>
              {activeList ? (
                <span className="fav-open-count">{favs.itemsOf(activeList.id).length}</span>
              ) : null}
              <span className="mlist-caret">▾</span>
            </button>
            {pickOpen ? (
              <>
                <div className="menu-backdrop" onClick={() => setPickOpen(false)} />
                <div className="mlist-menu">
                  {favs.playlists.length === 0 ? (
                    <p className="slm-empty muted small">Henüz liste yok.</p>
                  ) : (
                    favs.playlists.map((p) => (
                      <button
                        key={p.id}
                        className={`mlist-opt${p.id === activeList?.id ? " active" : ""}`}
                        onClick={() => chooseList(p.id)}
                      >
                        <span className="mlist-opt-name">{p.name}</span>
                        <span className="mlist-opt-count">{favs.itemsOf(p.id).length}</span>
                      </button>
                    ))
                  )}
                </div>
              </>
            ) : null}
          </div>
          <button
            className="mlist-manage"
            onClick={() => setShowLists(true)}
            title="Listeleri yönet"
          >
            🎛
          </button>
        </div>
      ) : null}

      {/* Arama (API key varsa) */}
      {yt.hasApiKey && (
        <MusicSearch apiKey={yt.apiKey} onPlay={yt.playVideo} />
      )}

      {yt.hasTarget ? (
        <div className="yt-now">
          <div className="yt-thumb">
            {yt.videoId ? (
              <img
                src={`https://img.youtube.com/vi/${yt.videoId}/default.jpg`}
                alt=""
              />
            ) : null}
          </div>
          <div className="yt-now-title" title={yt.title}>
            {yt.title || "Yükleniyor…"}
          </div>
          {favs && yt.videoId ? (
            <span className="yt-fav-wrap">
              <button
                className={`yt-fav-star${favs.isFav(yt.videoId) ? " on" : ""}`}
                onClick={(e) =>
                  setStarAnchor((cur) => (cur ? null : e.currentTarget))
                }
                title="Listelere ekle / çıkar"
              >
                {favs.isFav(yt.videoId) ? "★" : "☆"}
              </button>
              {starAnchor ? (
                <SongListMenu
                  favs={favs}
                  videoId={yt.videoId}
                  title={yt.title}
                  anchorEl={starAnchor}
                  onClose={() => setStarAnchor(null)}
                />
              ) : null}
            </span>
          ) : null}
          <div className="yt-controls">
            {hasPlaylist && (
              <button
                className={`yt-ctrl-btn${yt.shuffled ? " on" : ""}`}
                onClick={yt.toggleShuffle}
                title={yt.shuffled ? "Karışık: Açık" : "Karışık: Kapalı"}
              >
                🔀
              </button>
            )}
            <button onClick={yt.prev} title="Önceki">⏮</button>
            <button className="yt-play" onClick={yt.toggle} title="Oynat/Duraklat">
              {yt.playing ? "❚❚" : "▶"}
            </button>
            <button onClick={yt.next} title="Sonraki">⏭</button>
            {hasPlaylist && (
              <button
                className={`yt-ctrl-btn${yt.repeat === "all" ? " on" : ""}`}
                onClick={yt.toggleRepeat}
                title={yt.repeat === "all" ? "Tekrar: Açık" : "Tekrar: Kapalı"}
              >
                🔁
              </button>
            )}
          </div>
        </div>
      ) : null}

      {yt.hasTarget ? (
        <VolumeSlider value={yt.volume} onChange={yt.setVolume} icon="🎵" />
      ) : null}

      {/* Playlist şarkı listesi */}
      <PlaylistView yt={yt} />

      <form className="yt-form" onSubmit={submit}>
        <input
          className={`yt-input${err ? " err" : ""}`}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (err) setErr(false);
          }}
          placeholder="YouTube linki yapıştır…"
        />
        <button className="yt-add" type="submit" title="Yükle">+</button>
      </form>

      {favs && showLists ? (
        <MusicPlaylistsPopup
          yt={yt}
          favs={favs}
          onClose={() => setShowLists(false)}
        />
      ) : null}
    </div>
  );
}

// Kart arka planında hafif ekolayzır çubukları. YouTube iframe'inin sesi
// okunamadığı için gerçek ses analizi değil; çalarken rastgele ritimle oynar.
const BAR_COUNT = 22;
const BARS = Array.from({ length: BAR_COUNT }, (_, i) => ({
  dur: 0.7 + ((i * 37) % 9) / 10, // 0.7–1.5 sn
  delay: -((i * 53) % 13) / 10, // farklı fazlardan başlasın
}));

function MusicBars({ active }: { active: boolean }) {
  return (
    <div className={"music-bars" + (active ? " on" : "")} aria-hidden>
      {BARS.map((b, i) => (
        <span
          key={i}
          style={{
            animationDuration: `${b.dur}s`,
            animationDelay: `${b.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

// Sağ paneldeki müzik kartı: tek satırlık başlıktan açılır/kapanır.
// Player App kökünde sabit olduğundan kart kapalıyken müzik çalmaya devam eder.
export function MusicCard({
  yt,
  favs,
  current,
  playing,
  volume,
  onToggle,
  onVolume,
}: {
  yt: YouTubeApi;
  favs: MusicPlaylistsApi;
  current: AmbientId | null;
  playing: boolean;
  volume: number;
  onToggle: (id: AmbientId) => void;
  onVolume: (v: number) => void;
}) {
  const [open, setOpen] = useState<boolean>(
    () => localStorage.getItem("tn.music-card-open") === "1"
  );
  const anyPlaying = yt.playing || playing;

  function toggleOpen() {
    setOpen((v) => {
      localStorage.setItem("tn.music-card-open", v ? "0" : "1");
      return !v;
    });
  }

  return (
    <div className="side-card side-music">
      <MusicBars active={anyPlaying} />
      <button
        type="button"
        className="side-music-head"
        onClick={toggleOpen}
        title={open ? "Müzik kartını kapat" : "Müzik kartını aç"}
      >
        <span className="side-music-head-title">🎵 Müzik</span>
        {!open && anyPlaying ? (
          <span className="side-music-now">
            ♪ {yt.playing ? yt.title || "çalıyor" : "ortam sesi"}
          </span>
        ) : null}
        <span className="side-music-caret">{open ? "▾" : "▸"}</span>
      </button>
      <Collapse open={open}>
        <div className="side-music-body">
          <YouTubeControls yt={yt} favs={favs} />
          <div className="ambient-mini">
            <div className="ambient-mini-head muted small">Ortam sesleri</div>
            <AmbientButtons
              current={current}
              playing={playing}
              compact
              onToggle={onToggle}
            />
            <VolumeSlider value={volume} onChange={onVolume} icon="🔉" />
          </div>
        </div>
      </Collapse>
    </div>
  );
}

// Diğer sayfalarda sağ-altta küçük kare; tıklayınca müzik + sesler açılır.
export function MusicFloating({
  yt,
  favs,
  current,
  playing,
  collapsed,
  onToggle,
  onToggleCollapse,
}: {
  yt: YouTubeApi;
  favs: MusicPlaylistsApi;
  current: AmbientId | null;
  playing: boolean;
  collapsed: boolean;
  onToggle: (id: AmbientId) => void;
  onToggleCollapse: () => void;
}) {
  const anyPlaying = yt.playing || playing;

  if (collapsed) {
    return (
      <button
        className="ambient-fab"
        onClick={onToggleCollapse}
        title="Müzik & sesler"
      >
        {anyPlaying ? "🔊" : "🎵"}
      </button>
    );
  }

  return (
    <aside className="ambient-floating">
      <MusicBars active={anyPlaying} />
      <div className="ambient-float-head">
        <span className="ambient-float-title">Müzik</span>
        <button
          className="ambient-float-min"
          onClick={onToggleCollapse}
          title="Küçült"
        >
          —
        </button>
      </div>
      <YouTubeControls yt={yt} favs={favs} />
      <AmbientButtons
        current={current}
        playing={playing}
        compact
        onToggle={onToggle}
      />
    </aside>
  );
}
