import type { AnalysisReport, AuditCategory, AuditSummary, Locale, Severity } from "@mcp-prism/core";
import { button, esc, icon, platformControl, select, t, type Icon } from "./html.js";
import type { Localized, State } from "./state.js";

const categories: Record<AuditCategory, Localized & { icon: Icon }> = {
  security: { zh: "安全性", en: "Security", icon: "shield" },
  compatibility: { zh: "兼容性", en: "Compatibility", icon: "layers" },
  reliability: { zh: "可靠性", en: "Reliability", icon: "audit" },
  conflicts: { zh: "冲突", en: "Conflicts", icon: "conflict" },
  hygiene: { zh: "规范性", en: "Hygiene", icon: "sparkle" }
};
const severities: Record<Severity, Localized> = {
  error: { zh: "错误", en: "Error" }, warning: { zh: "警告", en: "Warning" }, info: { zh: "提示", en: "Info" }
};

function ring({ score, grade }: AuditSummary, l: Locale) {
  const dash = `${score} 100`;
  return `<div class="dial">
    <svg viewBox="0 0 220 220" role="img" aria-label="${t(l, "健康评分", "Health score")} ${score}/100 · ${grade}">
      <defs>
        <linearGradient id="track" x1=".2" y1="0" x2=".8" y2="1">
          <stop stop-color="#7690c4" stop-opacity=".38"/><stop offset=".52" stop-color="#adc6ec" stop-opacity=".19"/><stop offset="1" stop-color="#c7e3ff" stop-opacity=".5"/>
        </linearGradient>
        <linearGradient id="liquid" x1=".08" y1=".28" x2="1" y2=".48">
          <stop stop-color="#32e7c6"/><stop offset=".32" stop-color="#09b7ff"/><stop offset=".62" stop-color="#3468ff"/><stop offset="1" stop-color="#9350ff"/>
        </linearGradient>
        <linearGradient id="rim" x1="0" x2=".4" y2="1">
          <stop stop-color="white"/><stop offset=".28" stop-color="white" stop-opacity=".2"/><stop offset=".7" stop-color="#c5ecff" stop-opacity=".08"/><stop offset="1" stop-color="white" stop-opacity=".8"/>
        </linearGradient>
        <radialGradient id="bubble" cx=".36" cy=".07" r=".95">
          <stop stop-color="#fff" stop-opacity=".8"/><stop offset=".44" stop-color="#ebfaff" stop-opacity=".04"/><stop offset=".88" stop-color="#52baff" stop-opacity=".02"/><stop offset="1" stop-color="#7d9dff" stop-opacity=".22"/>
        </radialGradient>
        <filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter>
      </defs>
      <circle cx="110" cy="110" r="101" fill="url(#bubble)" stroke="url(#rim)" stroke-width="2"/>
      <g transform="rotate(-90 110 110)" fill="none">
        <circle cx="110" cy="110" r="87" stroke="url(#track)" stroke-width="24"/>
        <circle cx="110" cy="110" r="99" stroke="url(#rim)" stroke-width="2"/>
        <circle cx="110" cy="110" r="75" stroke="url(#rim)" stroke-width="2"/>
        <circle cx="110" cy="110" r="67" pathLength="100" stroke="currentColor" stroke-opacity=".34" stroke-dasharray=".22 1.78" stroke-width="4"/>
        ${score ? `<g stroke-linecap="round">
          <circle cx="106" cy="112" r="87" stroke="#5057ef" stroke-width="24" pathLength="100" stroke-dasharray="${dash}" opacity=".42" filter="url(#soft)"/>
          <circle cx="110" cy="110" r="87" stroke="url(#liquid)" stroke-width="24" pathLength="100" stroke-dasharray="${dash}"/>
          <circle cx="110" cy="110" r="92" stroke="url(#rim)" stroke-width="9" pathLength="100" stroke-dasharray="${dash}" opacity=".86"/>
          <circle cx="110" cy="110" r="96" stroke="white" stroke-width="1.8" pathLength="100" stroke-dasharray="${dash}" opacity=".8"/>
          <circle cx="110" cy="110" r="78" stroke="#d6feff" stroke-width="2" pathLength="100" stroke-dasharray="${dash}" opacity=".55"/>
          <g transform="rotate(${score * 3.6} 110 110)"><circle cx="197" cy="110" r="9" fill="url(#rim)"/><circle cx="197" cy="110" r="5" fill="white"/></g>
        </g>` : ""}
      </g>
    </svg>
    <div class="reading"><span>${t(l, "健康评分", "Health score")}</span><strong>${score}</strong>
      <b class="grade ${score >= 80 ? "good" : score >= 60 ? "warning" : "error"}">${t(l, "等级", "Grade")} ${grade}</b>
    </div>
  </div>`;
}

function metrics(s: AuditSummary, l: Locale) {
  const stats: [Icon, string, number][] = [
    ["client", t(l, "客户端", "Clients"), s.clientCount], ["server", t(l, "服务器", "Servers"), s.serverCount],
    ["warning", t(l, "高风险", "High risk"), s.highRiskCount], ["conflict", t(l, "冲突", "Conflicts"), s.conflictCount]
  ];
  return `<div class="overview">${ring(s, l)}<div class="categories">${s.categoryScores.map(({ category, score }) => {
    const item = categories[category];
    return `<div class="metric ${category}">${icon(item.icon)}<span>${item[l]}</span>
      <svg viewBox="0 0 200 10" preserveAspectRatio="none" role="img" aria-label="${score}/100">
        <defs><linearGradient id="bar-${category}"><stop stop-color="currentColor" stop-opacity=".68"/><stop offset="1" stop-color="currentColor"/></linearGradient></defs>
        <rect width="200" height="10" rx="5" fill="currentColor" opacity=".1"/>
        <rect width="${score * 2}" height="10" rx="5" fill="url(#bar-${category})"/>
        <rect y="1" x="2" width="${Math.max(0, score * 2 - 4)}" height="3" rx="1.5" fill="#fff" opacity=".36"/>
      </svg><b>${score}</b></div>`;
  }).join("")}</div></div>
  <div class="stats">${stats.map(([image, label, n]) => `<div class="lens stat ${image}">
    <span class="stat-icon">${icon(image)}</span><div><small>${label}</small><strong>${n}</strong></div></div>`).join("")}</div>`;
}

export function renderFindings(state: State, report: AnalysisReport) {
  const { locale: l, search, severity, category } = state;
  const query = search.trim().toLowerCase();
  const cards = report.findings.flatMap((f, i) => {
    if (severity && f.severity !== severity || category && f.category !== category) return [];
    if (query && ![f.ruleId, f.title, f.titleZh, f.serverName, f.location.file, f.message, f.messageZh,
      f.recommendation, f.recommendationZh, f.client, f.category, categories[f.category][l]]
      .join(" ").toLowerCase().includes(query)) return [];
    const { file, line } = f.location;
    const place = file + ":" + line;
    return `<article class="finding lens ${f.severity}">
      <div class="row">
        <span class="badge">${severities[f.severity][l]}</span>
        <code>${esc(f.ruleId)}</code>
        ${f.serverName ? `<b class="server-name">${esc(f.serverName)}</b>` : ""}
        ${button("jump", "pin", place, "jump", String(i))}
      </div>
      <h3>${esc(t(l, f.titleZh, f.title))}</h3>
      <p>${esc(t(l, f.messageZh, f.message))}</p>
      <details data-fix="${i}"><summary>${icon("right")}${t(l, "修复建议", "Suggested fix")}</summary>
        <p>${esc(t(l, f.recommendationZh, f.recommendation))}</p>
        ${f.fixSnippet ? `<div class="snippet"><pre>${esc(f.fixSnippet)}</pre>${button("fix", "copy", t(l, "复制修复片段", "Copy fix"), "small-btn", String(i))}</div>` : ""}
      </details></article>`;
  });
  return `<div class="result-count">${t(l, "匹配", "Showing")} ${cards.length} / ${report.findings.length}</div>` +
    (cards.join("") || `<p class="empty">${icon("check")}${report.findings.length ?
      t(l, "没有匹配的诊断项", "No matching findings") : t(l, "未发现问题", "No findings")}</p>`);
}

export function renderAudit(state: State, report: AnalysisReport): string {
  const l = state.locale;
  const search = t(l, "搜索诊断项", "Search findings");
  const severity = t(l, "全部级别", "All severities");
  const category = t(l, "全部分类", "All categories");
  return `<section class="glass panel">
    <div class="row header"><h2>${icon("audit")}${t(l, "体检诊断", "Audit")}</h2>${platformControl(state)}</div>
    ${metrics(report.summary, l)}
  </section>
  <section class="glass panel findings">
    <div class="row header"><h2>${icon("list")}${t(l, "诊断结果", "Findings")}<span class="count">${report.findings.length}</span></h2>
      <div class="actions">${button("audit-copy", "copy", t(l, "复制 Markdown", "Copy Markdown"), "small-btn")}
      ${button("audit-download", "download", t(l, "下载 JSON", "Download JSON"), "small-btn")}</div>
    </div>
    <div class="filters">
      <label class="search">${icon("search")}<input type="search" data-field="search" placeholder="${search}" aria-label="${search}" value="${esc(state.search)}"></label>
      ${select("severity", severity, state.severity, [["", severity], ...Object.entries(severities).map(([k, v]): [string, string] => [k, v[l]])])}
      ${select("category", category, state.category, [["", category], ...Object.entries(categories).map(([k, v]): [string, string] => [k, v[l]])])}
    </div>
    <div id="findings">${renderFindings(state, report)}</div>
  </section>`;
}
