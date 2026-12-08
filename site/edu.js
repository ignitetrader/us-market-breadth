{
/* Education library. Entries live in site/data/education.json in your GitHub repo.
   With a GitHub token saved in this browser, adding/editing/deleting writes straight to the repo
   (and uploads PDFs to site/edu/). Without one, changes stay in this browser only. */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const LS = {get: (k, d) => { try { return JSON.parse(localStorage.getItem('bp.edu.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem('bp.edu.' + k, JSON.stringify(v)), del: k => localStorage.removeItem('bp.edu.' + k)};
const PATH = 'site/data/education.json';
const guessRepo = () => { const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i); const p = location.pathname.split('/').filter(Boolean)[0]; return m && p ? `${m[1]}/${p}` : ''; };
const cfg = () => ({repo: LS.get('repo', guessRepo()), token: LS.get('token', ''), branch: LS.get('branch', 'main')});
const safeUrl = u => /^(https?:\/\/|data\/|edu\/)/i.test(u || '') ? u : '';
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));
let items = [], sha = null, src = 'site', q = '', tag = '';
const toast = t => (window.BP?.toast ?? alert)(t);

async function gh(path, opts = {}) {
  const {repo, token} = cfg();
  const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {...opts, headers: {Accept: 'application/vnd.github+json', ...(token ? {Authorization: `Bearer ${token}`} : {}), ...(opts.headers ?? {})}});
  if (!r.ok && !(opts.allow404 && r.status === 404)) { const j = await r.json().catch(() => ({})); throw new Error(`GitHub ${r.status}: ${j.message ?? r.statusText}`); }
  return r.status === 404 ? null : r.json();
}

async function load() {
  const {repo, token, branch} = cfg();
  try {
    if (repo && token) {                                       // freshest copy, straight from the repo
      const j = await gh(`${PATH}?ref=${branch}`, {allow404: true});
      sha = j?.sha ?? null; items = j ? JSON.parse(unb64(j.content)).items ?? [] : []; src = 'github';
    } else {
      const r = await fetch('data/education.json?t=' + Date.now()); items = r.ok ? (await r.json()).items ?? [] : []; src = 'site';
    }
  } catch (e) { console.error(e); items = []; src = 'error'; $('#edu-status').textContent = `Couldn't load from GitHub (${e.message}). Showing this browser's copy.`; }
  const local = LS.get('local', []);
  if (local.length) items = [...items.filter(x => !local.some(l => l.id === x.id)), ...local];
  render();
}

async function persist(next, msg, file) {
  const {repo, token, branch} = cfg();
  if (!(repo && token)) {                                       // browser-only mode
    LS.set('local', next); items = next; render(); toast('Saved in this browser. Add a GitHub token below to save it to your site.'); return;
  }
  $('#edu-status').textContent = 'Saving to GitHub…';
  if (file) {
    const content = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = no; fr.readAsDataURL(file.blob); });
    const prev = await gh(`site/edu/${file.name}?ref=${branch}`, {allow404: true});
    await gh(`site/edu/${file.name}`, {method: 'PUT', body: JSON.stringify({message: `Education: upload ${file.name}`, content, branch, ...(prev?.sha ? {sha: prev.sha} : {})})});
  }
  const cur = await gh(`${PATH}?ref=${branch}`, {allow404: true});  // re-read to get the latest sha
  const body = {message: `Education: ${msg}`, branch, content: b64(JSON.stringify({items: next}, null, 2) + '\n'), ...(cur?.sha ? {sha: cur.sha} : {})};
  const res = await gh(PATH, {method: 'PUT', body: JSON.stringify(body)});
  sha = res.content.sha; items = next; LS.del('local'); render();
  $('#edu-status').textContent = 'Saved to your repo. Visitors see it after the next site update (within 30 minutes on market days); you see it now.';
}

function render() {
  const all = [...new Set(items.flatMap(x => x.tags ?? []))].sort();
  $('#edu-tags').innerHTML = all.length ? [['', 'All'], ...all.map(t => [t, t])].map(([v, l]) => `<button type="button" class="chip${tag === v ? ' on' : ''}" data-tag="${esc(v)}">${esc(l)}</button>`).join('') : '';
  const ql = q.toLowerCase();
  const rows = items.filter(x => (!tag || (x.tags ?? []).includes(tag)) && (!ql || [x.title, x.notes, ...(x.tags ?? [])].join(' ').toLowerCase().includes(ql)))
    .sort((a, b) => (b.added ?? '').localeCompare(a.added ?? ''));
  const {repo, token} = cfg();
  $('#edu-mode').innerHTML = token && repo ? `Saving to <b>${esc(repo)}</b> on GitHub.` : 'Saving in this browser only. Add a GitHub token in "Save to GitHub" below to keep entries on your site.';
  $('#edu-list').innerHTML = rows.length ? rows.map(x => {
    const u = safeUrl(x.url), f = safeUrl(x.file);
    return `<article class="edu-item"><header><h3>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</h3>
      <span class="edu-act"><button type="button" class="btn sm" data-edit="${esc(x.id)}">Edit</button><button type="button" class="btn sm" data-del="${esc(x.id)}">Delete</button></span></header>
      <p class="edu-meta">${esc(x.added ?? '')}${(x.tags ?? []).map(t => ` <span class="chip sm">${esc(t)}</span>`).join('')}${f ? ` · <a href="${esc(f)}" target="_blank" rel="noopener">Open PDF</a>` : ''}${u && /youtu\.?be/i.test(u) ? ' · video' : ''}</p>
      ${x.notes ? `<div class="edu-notes">${esc(x.notes).replace(/\n/g, '<br>')}</div>` : ''}</article>`; }).join('')
    : `<div class="empty">${items.length ? 'Nothing matches.' : 'No entries yet. Click "Add entry" to save your first article, video, PDF or note.'}</div>`;
  $('#edu-count').textContent = `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;
}

function openForm(x) {
  const f = $('#edu-form'); f.hidden = false;
  f.eid.value = x?.id ?? ''; f.title.value = x?.title ?? ''; f.url.value = x?.url ?? ''; f.tags.value = (x?.tags ?? []).join(', '); f.notes.value = x?.notes ?? ''; f.pdf.value = '';
  $('#edu-form-h').textContent = x ? 'Edit entry' : 'Add entry'; f.title.focus();
}

function init() {
  if (!$('#edu-list') || window.__eduInit) return;
  window.__eduInit = true;
  const f = $('#edu-form');
  $('#edu-add').onclick = () => openForm(null);
  $('#edu-cancel').onclick = () => { f.hidden = true; };
  $('#edu-q').addEventListener('input', e => { q = e.target.value; render(); });
  $('#edu-tags').addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (b) { tag = b.dataset.tag; render(); } });
  $('#edu-list').addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit]'), dl = e.target.closest('[data-del]');
    if (ed) openForm(items.find(x => x.id === ed.dataset.edit));
    if (dl) { const x = items.find(y => y.id === dl.dataset.del); if (!x || !confirm(`Delete "${x.title}"?`)) return;
      try { await persist(items.filter(y => y.id !== x.id), `delete "${x.title}"`); } catch (err) { $('#edu-status').textContent = err.message; } }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const id = f.eid.value || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const old = items.find(x => x.id === id);
    const pdf = f.pdf.files[0];
    if (pdf && pdf.size > 25e6) { toast('PDF is over 25 MB; please use a smaller file or a link.'); return; }
    const {repo, token} = cfg();
    let file = null, fileUrl = old?.file ?? '';
    if (pdf) {
      if (!(repo && token)) { toast('PDF upload needs a GitHub token (see "Save to GitHub"). Add a link instead, or set the token first.'); return; }
      const name = pdf.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '');
      file = {name, blob: pdf}; fileUrl = `https://github.com/${repo}/blob/${cfg().branch}/site/edu/${name}`;
    }
    const entry = {id, title: f.title.value.trim(), url: f.url.value.trim(), tags: f.tags.value.split(',').map(s => s.trim()).filter(Boolean),
      notes: f.notes.value.trim(), added: old?.added ?? new Date().toISOString().slice(0, 10), ...(fileUrl ? {file: fileUrl} : {})};
    if (!entry.title) return;
    if (entry.url && !safeUrl(entry.url)) { toast('Links must start with http:// or https://'); return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try { await persist(old ? items.map(x => x.id === id ? entry : x) : [...items, entry], `${old ? 'edit' : 'add'} "${entry.title}"`, file); f.hidden = true; }
    catch (err) { $('#edu-status').textContent = err.message; }
    finally { btn.disabled = false; }
  });
  // GitHub settings
  const s = $('#edu-gh');
  s.repo.value = cfg().repo; s.token.value = cfg().token ? '••••••••' : '';
  const ghMsg = (t, ok) => { const m = $('#edu-ghmsg'); m.textContent = t; m.style.color = ok ? 'var(--up, #1a7f4b)' : 'var(--dn, #c0392b)'; $('#edu-status').textContent = t; };
  s.addEventListener('submit', async e => {
    e.preventDefault();
    const repo = s.repo.value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/+$/g, '');
    const typed = s.token.value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return ghMsg('Repo should look like owner/name, for example ignitetrader/us-market-breadth.');
    if (!typed && !cfg().token) return ghMsg('Paste your GitHub token first.');
    if (typed && !typed.startsWith('•') && !/^(github_pat_|ghp_)[A-Za-z0-9_]+$/.test(typed)) return ghMsg('That does not look like a GitHub token. It should start with github_pat_ (or ghp_) and have no spaces.');
    const token = typed && !typed.startsWith('•') ? typed : cfg().token;
    ghMsg('Checking with GitHub…', true);
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}`, {headers: {Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`}});
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) return ghMsg('GitHub rejected the token (401 Bad credentials). It may be mistyped, expired, or deleted. Generate a new one and paste it again.');
      if (r.status === 403 || r.status === 404) return ghMsg(`GitHub said ${r.status}: ${j.message ?? ''}. The token can't see ${repo}. Edit the token: Repository access → Only select repositories → pick ${repo}.`);
      if (!r.ok) return ghMsg(`GitHub said ${r.status}: ${j.message ?? r.statusText}`);
      if (j.permissions && !j.permissions.push) return ghMsg(`The token can read ${repo} but can't write to it. Edit the token: Permissions → Repository permissions → Contents → Read and write, then save.`);
      LS.set('repo', repo); LS.set('token', token); LS.set('branch', j.default_branch || 'main');
      s.repo.value = repo; s.token.value = '••••••••';
      ghMsg(`Connected to ${repo}. New entries will be saved to GitHub.`, true); await load();
    } catch (err) { ghMsg(`Couldn't reach GitHub (${err.message}). Check your internet connection or ad blocker, then try again.`); }
  });
  $('#edu-forget').onclick = () => { LS.del('token'); s.token.value = ''; ghMsg('Token removed from this browser.', true); load(); };
  $('#edu-export').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({items}, null, 2)], {type: 'application/json'})); a.download = 'education.json'; a.click(); };
  load();
}
window.BPEdu = init;
}
