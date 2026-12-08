const categories = ["全部", "俏皮", "潜行", "动作", "悬疑", "舒缓"];
const e = value => String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const time = duration => `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}`;
const newTab = 'target="_blank" rel="noopener noreferrer"';

export function bgmCredit(track) {
  return `Music: "${track.title}" by ${track.artist} (Incompetech). ${track.source}
Licensed under CC BY 4.0. ${track.license}
Audio levels normalized; silent edges trimmed where present.`;
}

export function renderBgmLibrary(tracks, view) {
  const category = view.bgmCategory || "全部";
  const words = (view.bgmQuery || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matching = tracks.filter(track => {
    const terms = [track.title, track.artist, track.category, ...(track.scenes || []),
      track.sceneNote, track.instruments, track.clip.title, track.clip.channel].join(" ").toLowerCase();
    return (category === "全部" || track.category === category) && words.every(word => terms.includes(word));
  });
  const filters = categories.map(name => {
    const count = name === "全部" ? tracks.length : tracks.filter(track => track.category === name).length;
    return `<button type="button" data-action="bgm-category" data-id="${name}" aria-pressed="${name === category}">${name} ${count}</button>`;
  }).join("");
  const list = matching.map(track => {
    const media = `/visual-motion-library/bgm/audio/${encodeURIComponent(track.file)}`;
    const scenes = (track.scenes || []).map(scene => `<li>${e(scene)}</li>`).join("");
    return `<article class="card bgm-card">
      <div class="bgm-titles">
        <h2>${e(track.title)}</h2>
        <span>${time(track.duration)}</span>
      </div>
      ${scenes ? `<ul class="bgm-scenes" aria-label="适用场景">${scenes}</ul>` : ""}
      ${track.sceneNote ? `<p class="bgm-scene-note" title="${e(track.sceneNote)}">${e(track.sceneNote)}</p>` : ""}
      <audio controls preload="none" src="${media}" aria-label="试听 ${e(track.title)}"></audio>
      <div class="bgm-actions">
        <a class="pill bgm-use" href="/visual-motion-library/studio/?bgm=${encodeURIComponent(track.id)}" aria-label="加入音轨 ${e(track.title)}">加入音轨</a>
        <a class="pill" href="${media}" download="${e(track.title)}.mp3">下载 MP3</a>
        <details class="bgm-sources">
          <summary>来源与署名</summary>
          <div class="bgm-source-links">
            <span>${e(track.artist)}</span>
            <a href="${e(track.source)}" ${newTab}>作者曲页 ↗</a>
            <a href="${e(track.license)}" ${newTab}>CC BY 4.0 ↗</a>
            <a href="${e(track.clip.url)}" ${newTab} title="${e(track.clip.title)}">原片 · ${e(track.clip.channel)} ↗</a>
            <button class="pill" type="button" data-action="bgm-credit" data-id="${e(track.id)}" aria-label="复制署名 ${e(track.title)}">复制署名</button>
          </div>
        </details>
      </div>
    </article>`;
  }).join("");
  return {filters, list, count: matching.length};
}
