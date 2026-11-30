const groups = [
  { title: "Spillerbussen", caption: "ANKOMST", icon: "↗", posts: [{ title: "Spillerbussen", keys: ["bus"] }] },
  { title: "Indgangsfasen", caption: "FØR KAMPEN", icon: "◫", posts: [
    { title: "Visitation post 1", keys: ["visitation1a", "visitation1b"] },
    { title: "Visitation post 2", keys: ["visitation2a", "visitation2b"] },
    { title: "Visitation post 3", keys: ["visitation3a", "visitation3b"] },
    { title: "Ansigtsgenkendelse", subtitle: "Spotter", keys: ["spotter"] },
  ] },
  { title: "Poster under kampen", caption: "UNDER KAMPEN", icon: "◷", posts: [
    { title: "Hovedindgang", subtitle: "1. halvleg", keys: ["entrance1"] },
    { title: "Hovedindgang", subtitle: "2. halvleg", keys: ["entrance2"] },
    { title: "B1", keys: ["b1a", "b1b"] },
    { title: "Albani-tribunen", keys: ["albani1", "albani2"] },
  ] },
];
const allKeys = groups.flatMap((group) => group.posts.flatMap((post) => post.keys));
const $ = (selector) => document.querySelector(selector);
const detail = $("#detail");
const message = $("#message");
let matches = [];
let selectedId = null;
let canEdit = false;
let editing = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function formatDate(date) {
  return new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
async function api(url, options) {
  const response = await fetch(url, { cache: "no-store", ...options });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Svaret kunne ikke læses. Genindlæs siden, og log ind igen om nødvendigt.");
  }
  if (!response.ok) throw new Error(data.error || "Noget gik galt. Prøv igen.");
  return data;
}
function setMessage(text, isError = false) {
  message.textContent = text;
  message.className = `message${isError ? " error" : ""}`;
}
function renderList() {
  $("#match-count").textContent = matches.length;
  $("#match-list").innerHTML = matches.length ? matches.map((match) => `
    <button type="button" class="match-item ${match.id === selectedId ? "selected" : ""}" data-id="${escapeHtml(match.id)}" ${match.id === selectedId ? 'aria-current="true"' : ""}>
      <span class="calendar-icon">▦</span><span><strong>Mod ${escapeHtml(match.opponent)}</strong><small>${escapeHtml(formatDate(match.date))}</small></span><span class="arrow">›</span>
    </button>`).join("") : '<p class="empty">Ingen kampe endnu.</p>';
}
function renderDetail(match, edit = false) {
  editing = edit;
  const isNew = !match.id;
  const filled = allKeys.filter((key) => match.assignments[key]?.trim()).length;
  detail.innerHTML = `
    <div class="detail-head">
      <div><p class="eyebrow muted">${isNew ? "NY KAMP" : "KAMPDAGSPLAN"}</p><h2>${isNew ? "Opret kamp" : `Mod ${escapeHtml(match.opponent)}`}</h2><p>${isNew ? "Udfyld kampoplysninger og bemanding." : escapeHtml(formatDate(match.date))}</p></div>
      ${!edit && canEdit ? '<button class="button outline" id="edit-match" type="button">✎ &nbsp; Rediger</button>' : ""}
    </div>
    ${!edit ? `<div class="progress"><div><span class="progress-label">BEMANDING</span><strong>${filled} <span>/ ${allKeys.length} pladser besat</span></strong></div><div class="progress-track"><span style="width:${filled / allKeys.length * 100}%"></span></div></div>` : ""}
    <form id="match-form">
      ${edit ? `<div class="match-fields"><label>Modstander<input name="opponent" value="${escapeHtml(match.opponent)}" maxlength="100" required placeholder="F.eks. gæsteholdet"></label><label>Dato<input name="date" type="date" value="${escapeHtml(match.date)}" required></label></div>` : ""}
      ${groups.map((group) => `<section class="post-group"><div class="group-heading"><span class="group-icon">${group.icon}</span><div><span class="group-caption">${group.caption}</span><h3>${group.title}</h3></div></div><div class="posts">
        ${group.posts.map((post) => `<div class="post"><div class="post-heading"><strong>${post.title}</strong>${post.subtitle ? `<span class="post-subtitle">${post.subtitle}</span>` : ""}<span class="post-capacity">${post.keys.length} ${post.keys.length === 1 ? "person" : "personer"}</span></div><div class="names">${post.keys.map((key, index) => edit
          ? `<label class="name-field"><span class="sr-only">${post.title}${post.subtitle ? `, ${post.subtitle}` : ""}, person ${index + 1}</span><input name="${key}" maxlength="80" placeholder="Tilføj navn" value="${escapeHtml(match.assignments[key] || "")}"></label>`
          : `<div class="name ${match.assignments[key] ? "" : "vacant"}"><span class="person-icon">♙</span>${match.assignments[key] ? escapeHtml(match.assignments[key]) : "Ikke bemandet"}</div>`).join("")}</div></div>`).join("")}
      </div></section>`).join("")}
      ${edit ? `<div class="form-actions"><button class="button outline" type="button" id="cancel-edit">Annuller</button><button class="button primary" type="submit">Gem kamp</button></div>` : ""}
    </form>`;
  $("#edit-match")?.addEventListener("click", () => renderDetail(match, true));
  $("#cancel-edit")?.addEventListener("click", () => {
    if (isNew) {
      selectedId = matches[0]?.id || null;
      renderList();
      showSelected();
    } else renderDetail(match);
    setMessage("");
  });
  $("#match-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = { opponent: values.get("opponent"), date: values.get("date"), assignments: Object.fromEntries(allKeys.map((key) => [key, values.get(key)])) };
    if (!isNew) payload.revision = match.revision;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    setMessage("");
    try {
      const saved = await api(isNew ? "/api/matches" : `/api/matches/${match.id}`, { method: isNew ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      matches = [saved, ...matches.filter((item) => item.id !== saved.id)].sort((a, b) => b.date.localeCompare(a.date));
      selectedId = saved.id;
      renderList();
      renderDetail(saved);
      setMessage("Kampen er gemt.");
    } catch (error) {
      setMessage(error.message, true);
      button.disabled = false;
    }
  });
}
function showSelected() {
  const match = matches.find((item) => item.id === selectedId);
  if (match) renderDetail(match);
  else {
    editing = false;
    detail.innerHTML = '<div class="empty-detail"><div class="empty-icon">◷</div><h3>Ingen kamp valgt</h3><p>Opret en kamp for at komme i gang.</p></div>';
  }
}
function mayDiscard() {
  return !editing || confirm("Du er ved at forlade redigeringen. Ikke-gemte ændringer går tabt. Fortsæt?");
}
$("#match-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button || !mayDiscard()) return;
  selectedId = button.dataset.id;
  setMessage("");
  renderList();
  showSelected();
});
$("#new-match").addEventListener("click", () => {
  if (!mayDiscard()) return;
  selectedId = null;
  setMessage("");
  renderList();
  renderDetail({ opponent: "", date: "", assignments: Object.fromEntries(allKeys.map((key) => [key, ""])) }, true);
});
window.addEventListener("beforeunload", (event) => {
  if (editing) event.preventDefault();
});
try {
  const [session, loaded] = await Promise.all([api("/api/session"), api("/api/matches")]);
  canEdit = session.canEdit;
  matches = loaded;
  selectedId = matches[0]?.id || null;
  $("#new-match").hidden = !canEdit;
  renderList();
  showSelected();
} catch (error) {
  $("#match-list").innerHTML = '<p class="empty">Kampe kunne ikke indlæses.</p>';
  setMessage(error.message, true);
}
