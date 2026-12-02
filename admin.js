const cfg = window.PARISH_CONFIG || {};
const db = window.supabase && cfg.supabaseUrl && cfg.supabaseAnonKey
  ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
let currentUser = null, posts = [], editingImage = null;
const $ = id => document.getElementById(id);
const F = id => $(id) || document.createElement("input");
const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); };
const msg = (id, t) => { $(id).textContent = t; };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isVideo = u => /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(u || "");

/* entrada */
function showApp(user) {
  currentUser = user;
  $("loginView").hidden = true;
  $("appView").hidden = false;
  $("userEmail").textContent = user.email || "Administrador";
  loadPosts();
  loadSettings();
  loadFesta();
  loadCantina();
}
async function init() {
  if (!db) { msg("loginMsg", "Configure a URL e a chave pública do Supabase em public/config.js."); return; }
  const { data } = await db.auth.getSession();
  if (data.session) showApp(data.session.user);
}
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!db) return msg("loginMsg", "Configure o Supabase primeiro.");
  msg("loginMsg", "Verificando acesso...");
  const { data, error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  if (error) return msg("loginMsg", error.message);
  showApp(data.user);
});
$("logoutBtn").addEventListener("click", async () => { await db?.auth.signOut(); location.reload(); });

/* abas */
document.querySelectorAll(".side-link").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".side-link").forEach(x => x.classList.toggle("selected", x === b));
  document.querySelectorAll(".tab-content").forEach(x => { x.hidden = true; });
  $(b.dataset.tab + "Tab").hidden = false;
  $("pageTitle").textContent = { posts: "Publicações", settings: "Informações do site", users: "Administradores", theme: "Personalização do site", cantina: "Cantina", festa: "Cardápio festas" }[b.dataset.tab];
}));

/* publicações */
async function loadPosts() {
  if (!db) return;
  const { data, error } = await db.from("posts").select("*").order("created_at", { ascending: false });
  if (error) {
    $("postsList").innerHTML = '<p class="muted">Não foi possível carregar. Verifique a configuração do banco e as políticas SQL.</p>';
    return;
  }
  posts = data || [];
  $("postTotal").textContent = posts.length;
  $("postPublished").textContent = posts.filter(p => p.published).length;
  $("postFeatured").textContent = posts.filter(p => p.featured).length;
  const thumb = p => p.image_url
    ? (isVideo(p.image_url) ? `<video src="${esc(p.image_url)}#t=0.1" preload="metadata" muted></video>` : `<img src="${esc(p.image_url)}" alt="">`)
    : `<div class="post-thumb"><img src="../public/assets/logo preta.png" alt=""></div>`;
  $("postsList").innerHTML = posts.length ? posts.map(p => `
    <article class="post-row">
      <div>${thumb(p)}</div>
      <div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.category)} · ${p.published ? "Publicado" : "Rascunho"} · ${new Date(p.created_at).toLocaleDateString("pt-BR")}${p.featured ? " · Em destaque" : ""}</p>
      </div>
      <div class="post-actions">
        <button data-edit="${p.id}">EDITAR</button>
        <button class="delete" data-delete="${p.id}">EXCLUIR</button>
      </div>
    </article>`).join("") : '<p class="muted">Nenhuma publicação cadastrada ainda.</p>';
}
$("postsList").addEventListener("click", e => {
  const edit = e.target.dataset.edit, del = e.target.dataset.delete;
  if (edit) openEditor(posts.find(p => p.id === edit));
  if (del) deletePost(del);
});
function openEditor(p = null) {
  $("postForm").reset();
  $("postId").value = p?.id || "";
  $("modalTitle").textContent = p ? "Editar publicação" : "Nova publicação";
  $("postTitle").value = p?.title || "";
  $("postCategory").value = p?.category || "Avisos";
  $("postUrl").value = p?.external_url || "";
  $("postContact").value = p?.contact || "";
  $("postBody").value = p?.body || "";
  $("postFeaturedCheck").checked = p?.featured ?? false;
  editingImage = p?.image_url || null;
    $("imagePreview").innerHTML = editingImage ? previewHtml(esc(editingImage), isVideo(editingImage)) : "";
  $("postMsg").textContent = "";
  $("postModal").hidden = false;
}
$("newPostBtn").addEventListener("click", () => openEditor());
$("closeModal").addEventListener("click", () => { $("postModal").hidden = true; });
$("cancelPost").addEventListener("click", () => { $("postModal").hidden = true; });
const previewHtml = (url, video) => video
  ? `<video src="${url}" controls playsinline style="max-width:260px;max-height:180px"></video>`
  : `<img src="${url}" alt="Prévia">`;
$("postImage").addEventListener("change", () => {
  const f = $("postImage").files[0];
  if (!f) return;
  if (f.size > 50 * 1024 * 1024) {
    $("postImage").value = ""; $("imagePreview").innerHTML = "";
    return msg("postMsg", "O arquivo tem mais de 50 MB. Escolha um menor ou comprima o vídeo.");
  }
  msg("postMsg", "");
  $("imagePreview").innerHTML = previewHtml(URL.createObjectURL(f), f.type.startsWith("video/"));
});
$("postForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!db) return;
  const id = $("postId").value;
  let image_url = editingImage;
  const file = $("postImage").files[0];
  if (file) {
    msg("postMsg", "Enviando arquivo, aguarde...");
    $("savePostBtn").disabled = true;
    const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${Date.now()}-${crypto.randomUUID()}.${ext || "jpg"}`;
    const up = await db.storage.from("parish-images").upload(path, file, { upsert: false });
    if (up.error) { $("savePostBtn").disabled = false; return msg("postMsg", "Erro ao enviar o arquivo: " + up.error.message); }
    image_url = db.storage.from("parish-images").getPublicUrl(path).data.publicUrl;
  }
  const row = {
    title: $("postTitle").value.trim(),
    category: $("postCategory").value,
    body: $("postBody").value.trim(),
    external_url: $("postUrl").value.trim() || null,
    contact: $("postContact").value.trim() || null,
    image_url,
    published: true,
    featured: $("postFeaturedCheck").checked,
    updated_at: new Date().toISOString()
  };
  const result = id ? await db.from("posts").update(row).eq("id", id) : await db.from("posts").insert(row);
  $("savePostBtn").disabled = false;
  if (result.error) return msg("postMsg", "Não foi possível salvar: " + result.error.message);
  $("postModal").hidden = true;
  await loadPosts();
});
async function deletePost(id) {
  if (!confirm("Tem certeza de que deseja excluir esta publicação?")) return;
  const { error } = await db.from("posts").delete().eq("id", id);
  if (error) alert(error.message); else loadPosts();
}

/* informações do site */
function norm(s) {
  const l = s.links || {};
  const social = Array.isArray(s.social) ? s.social : [
    [l.parishInstagram, "Instagram da paróquia"],
    [l.priest1Instagram, "Instagram do padre" + (l.priest1Name ? " " + l.priest1Name : "")],
    [l.priest2Instagram, "Instagram do padre" + (l.priest2Name ? " " + l.priest2Name : "")],
    [l.facebook, "Facebook"]
  ].filter(x => x[0]).map(x => ({ label: x[1], url: x[0] }));
  const contacts = Array.isArray(s.contacts) ? s.contacts : (l.whatsapp ? [{ label: "WhatsApp da secretaria", url: l.whatsapp }] : []);
  return { social, contacts, exame: l.exame || "", schedule: s.mass_schedule || "" };
}
function addRow(boxId, labelPh, urlPh, item = {}) {
  const row = document.createElement("div");
  row.className = "row";
  row.innerHTML = `<input class="r-label" placeholder="${labelPh}"><input class="r-url" placeholder="${urlPh}"><button type="button" class="secondary rm">Remover</button>`;
  row.querySelector(".r-label").value = item.label || "";
  row.querySelector(".r-url").value = item.url || "";
  row.querySelector(".rm").addEventListener("click", () => row.remove());
  $(boxId).append(row);
}
const readRows = boxId => [...$(boxId).querySelectorAll(".row")]
  .map(r => ({ label: r.querySelector(".r-label").value.trim(), url: r.querySelector(".r-url").value.trim() }))
  .filter(x => x.label && x.url);
const addContactRow = item => addRow("contactRows", "Nome do botão (ex: WhatsApp da secretaria)", "Link, telefone ou e-mail", item);
const addSocialRow = item => addRow("socialRows", "Nome do botão (ex: Instagram da paróquia)", "https://instagram.com/...", item);
$("addContact").addEventListener("click", () => addContactRow());
$("addSocial").addEventListener("click", () => addSocialRow());

async function loadSettings() {
  if (!db) return;
  const { data } = await db.from("site_settings").select("value").eq("id", 1).maybeSingle();
  siteValue = data?.value || {};
const n = norm(siteValue);
loadTheme();
  $("contactRows").replaceChildren();
  $("socialRows").replaceChildren();
  n.contacts.forEach(addContactRow);
  n.social.forEach(addSocialRow);
  $("sExame").value = n.exame;
  $("sSchedule").value = n.schedule;
}
$("settingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  const value = {
    ...siteValue,
    links: { exame: $("sExame").value.trim() },
    contacts: readRows("contactRows"),
    social: readRows("socialRows"),
    mass_schedule: $("sSchedule").value
  };
  const { error } = await db.from("site_settings").upsert({ id: 1, value });
  if (!error) siteValue = value;
  msg("settingsMsg", error ? error.message : "Configurações salvas com sucesso!");
});

/* administradores */
$("userForm").addEventListener("submit", async e => {
  e.preventDefault();
  msg("userMsg", "Criando conta...");
  const { data: { session } } = await db.auth.getSession();
  const { data, error } = await db.functions.invoke("smart-task", {
    body: { email: $("newUserEmail").value, password: $("newUserPassword").value },
    headers: { Authorization: `Bearer ${session.access_token}` }
  });
  if (error) {
    let t = error.message;
    try { const b = await error.context.json(); t = b.error || t; } catch (_) {}
    return msg("userMsg", t);
  }
  if (data?.error) return msg("userMsg", data.error);
  msg("userMsg", "Administrador criado com sucesso.");
  $("userForm").reset();
});

/* personalização do site */
const DEFAULT_THEME = { ink: "#14110e", red: "#8e1428", paper: "#f6f1e6" };
const PRESETS = [
  { name: "Padrão", ink: "#14110e", red: "#8e1428", paper: "#f6f1e6" },
  { name: "Tempo comum", ink: "#12201a", red: "#2d6a3e", paper: "#f1f4ec" },
  { name: "Advento", ink: "#1d1630", red: "#5b2c83", paper: "#f4f0f7" },
  { name: "Quaresma", ink: "#211628", red: "#7a3b86", paper: "#f6f0e4" },
  { name: "Natal e Páscoa", ink: "#1a1712", red: "#a8791f", paper: "#faf6ea" }
];
let siteValue = {}, themes = [], activeTheme = null;
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const cur = () => ({ ink: $("cInk").value, red: $("cRed").value, paper: $("cPaper").value });
const same = (a, b) => !!a && !!b && a.ink === b.ink && a.red === b.red && a.paper === b.paper;

function drawPreview() {
  const c = cur(), p = $("themePreview");
  p.style.setProperty("--ink", c.ink); p.style.setProperty("--red", c.red); p.style.setProperty("--paper", c.paper);
  const w = [];
  if (ratio(c.ink, "#f3ecdd") < 4.5) w.push("A parte escura está clara demais para as letras do cabeçalho.");
  if (ratio(c.ink, c.paper) < 4.5) w.push("Os textos ficam difíceis de ler: a parte escura e a parte clara estão parecidas.");
  if (ratio(c.red, "#ffffff") < 3) w.push("A cor da faixa é clara demais para letras brancas.");
  $("themeWarn").textContent = w.join(" ");
}
function setColors(t) { $("cInk").value = t.ink; $("cRed").value = t.red; $("cPaper").value = t.paper; drawPreview(); }
async function persistTheme(okText) {
  const value = { ...siteValue, themes, theme: activeTheme };
  const { error } = await db.from("site_settings").upsert({ id: 1, value });
  if (!error) siteValue = value;
  msg("themeMsg", error ? error.message : okText);
}
async function applyCurrent() {
  const c = cur(), hit = themes.find(t => same(t, c));
  activeTheme = { ...c, name: hit ? hit.name : "" };
  renderThemes();
  await persistTheme("Cores aplicadas. Atualize o jornal para ver.");
}
function renderThemes() {
  const box = $("themeList"); box.replaceChildren();
  if (!themes.length) { box.append(mk("p", "muted", "Nenhuma combinação salva ainda.")); return; }
  themes.forEach((t, i) => {
    const row = mk("div", "theme-row");
    const sw = mk("span", "sw");
    [t.ink, t.red, t.paper].forEach(c => { const d = mk("i"); d.style.background = c; sw.append(d); });
    row.append(sw, mk("b", null, t.name));
    if (same(t, activeTheme)) row.append(mk("em", "badge", "No site agora"));
    const acts = mk("span", "acts");
    const see = mk("button", "secondary", "Ver prévia"); see.type = "button"; see.onclick = () => setColors(t);
    const apply = mk("button", "secondary", "Aplicar"); apply.type = "button"; apply.onclick = () => { setColors(t); applyCurrent(); };
    const del = mk("button", "secondary rm", "Excluir"); del.type = "button";
    del.onclick = async () => { if (!confirm("Excluir a combinação " + t.name + "?")) return; themes.splice(i, 1); renderThemes(); await persistTheme("Combinação excluída."); };
    acts.append(see, apply, del); row.append(acts); box.append(row);
  });
}
function loadTheme() {
  themes = Array.isArray(siteValue.themes) ? siteValue.themes : [];
  const t = siteValue.theme;
  activeTheme = t && /^#[0-9a-f]{6}$/i.test(t.ink || "") ? t : null;
  setColors(activeTheme || DEFAULT_THEME);
  renderThemes();
}
["cInk", "cRed", "cPaper"].forEach(id => $(id).addEventListener("input", drawPreview));
$("applyTheme").addEventListener("click", applyCurrent);
$("resetTheme").addEventListener("click", () => setColors(DEFAULT_THEME));
$("saveTheme").addEventListener("click", async () => {
  const name = $("themeName").value.trim();
  if (!name) return msg("themeMsg", "Escreva um nome para a combinação.");
  const t = { name, ...cur() };
  const i = themes.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
  if (i >= 0) themes[i] = t; else themes.push(t);
  $("themeName").value = "";
  renderThemes();
  await persistTheme("Combinação salva. Para usar no site, clique em Aplicar.");
});
PRESETS.forEach(p => {
  const b = mk("button", "chip", p.name); b.type = "button";
  b.onclick = () => { setColors(p); $("themeName").value = p.name === "Padrão" ? "" : p.name; };
  $("presets").append(b);
});

/* cantina */
let items = [], itemImage = null, adminCat = "Todos";
const money = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const parsePrice = v => {
  v = String(v).trim().replace(/[^\d.,]/g, "");
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(v);
  return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};
async function loadCantina() {
  if (!db || !$("cantinaList")) return;
  const { data, error } = await db.from("cantina_items").select("*").order("name");
  if (error) { $("cantinaList").innerHTML = '<p class="muted">Não foi possível carregar. Confira se o SQL da cantina foi executado no Supabase.</p>'; return; }
  items = data || [];
  renderCantina();
}
function renderCantina() {
  const list = items.filter(i => adminCat === "Todos" || i.category === adminCat);
  $("cantinaList").innerHTML = list.length ? list.map(i => `
    <article class="post-row">
      <div>${i.image_url ? `<img src="${esc(i.image_url)}" alt="">` : `<div class="post-thumb"><img src="../public/assets/logo-paroquia.png" alt=""></div>`}</div>
      <div><h3>${esc(i.name)}</h3><p>${esc(i.category)} · ${money(i.price)}</p></div>
      <div class="post-actions">
        <button data-ci-edit="${i.id}">EDITAR</button>
        <button class="delete" data-ci-del="${i.id}">EXCLUIR</button>
      </div>
    </article>`).join("") : '<p class="muted">Nenhum item nesta categoria.</p>';
}
on("cantinaFilters", "click", e => {
  const b = e.target.closest("button[data-cat]"); if (!b) return;
  adminCat = b.dataset.cat;
  document.querySelectorAll("#cantinaFilters .chip").forEach(x => x.classList.toggle("on", x === b));
  renderCantina();
});
on("cantinaList", "click", e => {
  const ed = e.target.dataset.ciEdit, del = e.target.dataset.ciDel;
  if (ed) openItem(items.find(i => i.id === ed));
  if (del) deleteItem(del);
});
function openItem(i = null) {
  $("itemForm").reset();
  F("itemId").value = i?.id || "";
  msg("itemModalTitle", i ? "Editar item" : "Novo item");
  F("itemName").value = i?.name || "";
  F("itemPrice").value = i ? String(i.price).replace(".", ",") : "";
  F("itemCategory").value = i?.category || "Salgados";
  itemImage = i?.image_url || null;
  F("itemPreview").innerHTML = itemImage ? `<img src="${esc(itemImage)}" alt="Prévia">` : "";
  msg("itemMsg", "");
  $("itemModal").hidden = false;
}
on("newItemBtn", "click", () => openItem());
on("closeItem", "click", () => { $("itemModal").hidden = true; });
on("cancelItem", "click", () => { $("itemModal").hidden = true; });
on("itemImage", "change", () => {
  const f = $("itemImage").files[0];
  if (f) $("itemPreview").innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Prévia">`;
});
on("itemForm", "submit", async e => {
  e.preventDefault();
  if (!db) return;
  const price = parsePrice($("itemPrice").value);
  if (price === null) return msg("itemMsg", "Escreva o preço só com números, por exemplo 6,50.");
  const btn = $("saveItemBtn");
  let image_url = itemImage;
  const file = $("itemImage").files[0];
  if (file) {
    msg("itemMsg", "Enviando foto, aguarde...");
    btn.disabled = true;
    const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `cantina/${Date.now()}-${crypto.randomUUID()}.${ext || "jpg"}`;
    const up = await db.storage.from("parish-images").upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (up.error) { btn.disabled = false; return msg("itemMsg", "Erro ao enviar a foto: " + up.error.message); }
    image_url = db.storage.from("parish-images").getPublicUrl(path).data.publicUrl;
  }
  const row = { name: $("itemName").value.trim(), price, category: $("itemCategory").value, image_url };
  const id = $("itemId").value;
  const result = id ? await db.from("cantina_items").update(row).eq("id", id) : await db.from("cantina_items").insert(row);
  btn.disabled = false;
  if (result.error) return msg("itemMsg", "Não foi possível salvar: " + result.error.message);
  $("itemModal").hidden = true;
  await loadCantina();
});
async function deleteItem(id) {
  if (!confirm("Tem certeza de que deseja excluir este item?")) return;
  const { error } = await db.from("cantina_items").delete().eq("id", id);
  if (error) alert(error.message); else loadCantina();
} 

/* cardápio festas */
let fItems = [], fImage = null, fCat = "Todos";
const festaUrl = () => new URL("../public/festa.html", location.href).href;
async function loadFesta() {
  if (!db || !$("festaList")) return;
  F("festaLink").value = festaUrl();
  const s = await db.from("site_settings").select("value").eq("id", 1).maybeSingle();
  if (s.data && s.data.value) siteValue = s.data.value;
  F("festaTitle").value = siteValue.festaTitle || "";
  const { data, error } = await db.from("festa_items").select("*").order("name");
  if (error) { $("festaList").innerHTML = '<p class="muted">Não foi possível carregar. Confira se o SQL do cardápio de festas foi executado no Supabase.</p>'; return; }
  fItems = data || [];
  renderFesta();
}
function renderFesta() {
  const list = fItems.filter(i => fCat === "Todos" || i.category === fCat);
  $("festaList").innerHTML = list.length ? list.map(i => `
    <article class="post-row">
      <div>${i.image_url ? `<img src="${esc(i.image_url)}" alt="">` : `<div class="post-thumb"><img src="../public/assets/logo-paroquia.png" alt=""></div>`}</div>
      <div><h3>${esc(i.name)}</h3><p>${esc(i.category)}${i.price != null ? " · " + money(i.price) : ""}${i.note ? " · " + esc(i.note) : ""}</p></div>
      <div class="post-actions">
        <button data-f-edit="${i.id}">EDITAR</button>
        <button class="delete" data-f-del="${i.id}">EXCLUIR</button>
      </div>
    </article>`).join("") : '<p class="muted">Nenhum item nesta categoria.</p>';
}
on("festaFilters", "click", e => {
  const b = e.target.closest("button[data-cat]"); if (!b) return;
  fCat = b.dataset.cat;
  document.querySelectorAll("#festaFilters .chip").forEach(x => x.classList.toggle("on", x === b));
  renderFesta();
});
on("festaList", "click", e => {
  const ed = e.target.dataset.fEdit, del = e.target.dataset.fDel;
  if (ed) openFesta(fItems.find(i => i.id === ed));
  if (del) deleteFesta(del);
});
function openFesta(i = null) {
  $("festaForm").reset();
  F("festaId").value = i?.id || "";
  msg("festaModalTitle", i ? "Editar item" : "Novo item");
  F("festaName").value = i?.name || "";
  F("festaCategory").value = i?.category || "Alimentos";
  F("festaPrice").value = i && i.price != null ? String(i.price).replace(".", ",") : "";
  F("festaNote").value = i?.note || "";
  fImage = i?.image_url || null;
  F("festaPreview").innerHTML = fImage ? `<img src="${esc(fImage)}" alt="Prévia">` : "";
  msg("festaMsg", "");
  $("festaModal").hidden = false;
}
on("newFestaBtn", "click", () => openFesta());
on("closeFesta", "click", () => { $("festaModal").hidden = true; });
on("cancelFesta", "click", () => { $("festaModal").hidden = true; });
on("festaImage", "change", () => {
  const f = $("festaImage").files[0];
  if (f) $("festaPreview").innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Prévia">`;
});
on("festaForm", "submit", async e => {
  e.preventDefault();
  if (!db) return;
  const raw = $("festaPrice").value.trim();
  const price = raw ? parsePrice(raw) : null;
  if (raw && price === null) return msg("festaMsg", "Escreva o preço só com números, por exemplo 6,50, ou deixe em branco.");
  const btn = $("saveFestaBtn");
  let image_url = fImage;
  const file = $("festaImage").files[0];
  if (file) {
    msg("festaMsg", "Enviando foto, aguarde...");
    btn.disabled = true;
    const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `festa/${Date.now()}-${crypto.randomUUID()}.${ext || "jpg"}`;
    const up = await db.storage.from("parish-images").upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (up.error) { btn.disabled = false; return msg("festaMsg", "Erro ao enviar a foto: " + up.error.message); }
    image_url = db.storage.from("parish-images").getPublicUrl(path).data.publicUrl;
  }
  const row = { name: $("festaName").value.trim(), category: $("festaCategory").value, price, note: $("festaNote").value.trim() || null, image_url };
  const id = $("festaId").value;
  const result = id ? await db.from("festa_items").update(row).eq("id", id) : await db.from("festa_items").insert(row);
  btn.disabled = false;
  if (result.error) return msg("festaMsg", "Não foi possível salvar: " + result.error.message);
  $("festaModal").hidden = true;
  await loadFesta();
});
async function deleteFesta(id) {
  if (!confirm("Tem certeza de que deseja excluir este item?")) return;
  const { error } = await db.from("festa_items").delete().eq("id", id);
  if (error) alert(error.message); else loadFesta();
}
on("festaTitleForm", "submit", async e => {
  e.preventDefault();
  const value = { ...siteValue, festaTitle: $("festaTitle").value.trim() };
  const { error } = await db.from("site_settings").upsert({ id: 1, value });
  if (!error) siteValue = value;
  msg("festaTitleMsg", error ? error.message : "Título salvo. Atualize a página da festa para ver.");
});
on("copyFestaLink", "click", async () => {
  const url = festaUrl();
  try { await navigator.clipboard.writeText(url); }
  catch (err) { const t = F("festaLink"); t.select(); document.execCommand("copy"); }
  msg("festaLinkMsg", "Link copiado.");
});
on("openFesta", "click", () => window.open(festaUrl(), "_blank"));

init();
