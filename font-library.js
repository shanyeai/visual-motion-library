const languageLabels = {zh:"中文",en:"英文"};

function escape(value) {
  return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
}

export function renderFontLibrary(entries, sample, view) {
  const language = view.fontLanguage || "all";
  const style = view.fontStyle || "";
  const eligible = entries.filter(font => language === "all" || font.language === language);
  const tags = [...new Set(eligible.map(font => font.style))].sort((a,b) => a.localeCompare(b,"zh-CN"));
  const words = (view.fontQuery || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = eligible.filter(font => {
    const text = [font.title,font.family,font.creator,font.style,languageLabels[font.language]].join(" ").toLowerCase();
    return (!style || style === font.style) && words.every(word => text.includes(word));
  });
  const toggle = (id, label, action, active) =>
    `<button type="button" aria-pressed="${id === active}" data-action="${action}" data-id="${escape(id)}">${escape(label)}</button>`;
  const languageButtons = ["all","zh","en"].map(id => {
    const count = id === "all" ? entries.length : entries.filter(font => font.language === id).length;
    return toggle(id, `${languageLabels[id] || "全部"} ${count}`, "font-language", language);
  }).join("");
  const styleOptions = ['<option value="">全部风格</option>', ...tags.map(tag =>
    `<option ${tag === style ? "selected" : ""} value="${escape(tag)}">${escape(tag)}</option>`)].join("");
  const cards = matches.map((font,index) => {
    const key = font.id.slice(5);
    const title = escape(font.title);
    const external = 'target="_blank" rel="noopener noreferrer"';
    const download = font.file && font.canDownloadLocally !== false ? `/visual-motion-library/fonts/files/${encodeURIComponent(font.file)}` : escape(font.download);
    const downloadLabel = font.canDownloadLocally === false ? "获取字体 ↗" : "下载字体";
    const downloadAction = font.canDownloadLocally === false ? external : "download";
    return `<article class="card font-card">
      <img class="font-cover" src="/visual-motion-library/fonts/covers/${key}.webp" width="800" height="324" loading="${index < 8 ? "eager" : "lazy"}" alt="${title}展示：${escape(sample[font.language])}">
      <div class="font-card-body">
        <h2>${title}</h2>
        <p class="font-meta">${languageLabels[font.language]} · ${escape(font.style)} · ${escape(font.creator)}</p>
        <div class="actions font-actions">
          <button class="pill font-copy" type="button" data-action="font-copy" data-id="${font.id}" aria-label="复制代码 ${title}">复制代码</button>
          <a class="pill" href="${download}" ${downloadAction}>${downloadLabel}</a>
          <button class="pill font-delete" type="button" data-action="request-delete" data-id="${font.id}" aria-label="删除 ${title}">删除</button>
        </div>
        <div class="font-links"><a href="${escape(font.source)}" ${external}>来源 ↗</a>
          <a href="/visual-motion-library/fonts/licenses/${key}.txt" ${external}>${escape(font.licenseLabel || "商用授权（OFL 1.1）")} ↗</a></div>
      </div>
    </article>`;
  }).join("");
  return {languageButtons,styleOptions,cards,count:matches.length};
}

export function fontCode(font, sample) {
  const family = JSON.stringify(font.family);
  const origin = font.css ? `@import url(${JSON.stringify(font.css)});` :
    `/* 迁移到其他电脑时，可下载同一字体并把 URL 改为自己的文件路径。
   授权：${font.licenseSource} */
@font-face {
  font-family: ${family};
  src: url(${JSON.stringify(new URL("/visual-motion-library/fonts/files/" + font.file, location.origin).href)});
  font-style: normal;
  font-weight: ${font.weight || 400};
  font-display: swap;
}`;
  return `${origin}

/* 示例：<h1 class="video-title">${sample[font.language]}</h1> */
.video-title {
  font-family: ${family}, sans-serif;
  font-weight: ${font.weight || 400};
}`;
}
