const $ = (id) => document.getElementById(id);

const state = { images: [], audios: [], jobId: null, es: null };

const IMAGE_RE = /\.(png|jpe?g|webp|bmp|tiff?|heic|avif)$/i;
const AUDIO_RE = /\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?|caf|wma|mp4|mov)$/i;

// ---------- helpers ----------
const fmtSize = (b) =>
  b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(2) + ' GB'
  : b >= 1024 ** 2 ? (b / 1024 ** 2).toFixed(1) + ' MB'
  : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtTime = (s) => {
  s = Math.round(s || 0);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0');
};

// ---------- file intake ----------
// zone = 'image' | 'audio'。中身が別種だった場合は正しい側に回して取りこぼさない
function addFiles(fileList, zone) {
  const rejected = [];
  const misplaced = [];
  for (const f of [...fileList]) {
    const kind = IMAGE_RE.test(f.name) ? 'image' : AUDIO_RE.test(f.name) ? 'audio' : null;
    if (!kind) { rejected.push(f.name); continue; }
    if (zone && kind !== zone) misplaced.push(f.name);
    queue(f, kind);
  }
  const msgs = [];
  if (misplaced.length) msgs.push(`もう一方の枠に入れました:\n${misplaced.join('\n')}`);
  if (rejected.length) msgs.push(`対応していない形式です:\n${rejected.join('\n')}`);
  if (msgs.length) showError(msgs.join('\n\n'));
}

function queue(file, kind) {
  const entry = {
    localId: Math.random().toString(36).slice(2),
    name: file.name, size: file.size, kind,
    id: null, progress: 0, duration: 0,
    thumb: kind === 'image' ? URL.createObjectURL(file) : null,
  };
  (kind === 'image' ? state.images : state.audios).push(entry);
  render();
  upload(file, entry);
}

function upload(file, entry) {
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/upload');
  xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) { entry.progress = e.loaded / e.total; render(); }
  };
  xhr.onload = () => {
    try {
      const r = JSON.parse(xhr.responseText);
      if (r.error) throw new Error(r.error);
      entry.id = r.id;
      entry.duration = r.duration || 0;
      entry.progress = 1;
    } catch (e) {
      showError(entry.name + ': ' + e.message);
      remove(entry.localId, entry.kind);
      return;
    }
    render();
  };
  xhr.onerror = () => { showError(entry.name + ': アップロードに失敗しました'); remove(entry.localId, entry.kind); };
  xhr.send(file);
}

const listOf = (kind) => (kind === 'image' ? state.images : state.audios);

function remove(localId, kind) {
  const arr = listOf(kind);
  const i = arr.findIndex((x) => x.localId === localId);
  if (i >= 0) arr.splice(i, 1);
  render();
}

function move(localId, kind, dir) {
  const arr = listOf(kind);
  const i = arr.findIndex((x) => x.localId === localId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  render();
}

// ---------- render ui ----------
function render() {
  drawList('imgList', 'imgCount', 'imgNote', state.images);
  drawList('audList', 'audCount', 'audNote', state.audios);
  $('imgZone').classList.toggle('filled', state.images.length > 0);
  $('audZone').classList.toggle('filled', state.audios.length > 0);

  const ready = state.images.some((x) => x.id) && state.audios.some((x) => x.id);
  const uploading = [...state.images, ...state.audios].some((x) => !x.id);
  $('render').disabled = !ready || uploading;

  if (uploading) $('hint').textContent = '読み込み中…';
  else if (!state.images.length && !state.audios.length) $('hint').textContent = '画像と音声を入れてください';
  else if (!state.images.length) $('hint').textContent = '画像を入れてください';
  else if (!state.audios.length) $('hint').textContent = '音声を入れてください';
  else {
    const total = state.audios.reduce((a, b) => a + (b.duration || 0), 0);
    $('hint').textContent = `尺 ${fmtTime(total)} の動画になります`;
  }
}

function drawList(listId, countId, noteId, arr) {
  const ul = $(listId);
  ul.textContent = '';
  $(countId).textContent = arr.length;
  $(noteId).hidden = arr.length < 2;

  arr.forEach((e, idx) => {
    const li = document.createElement('li');

    const no = document.createElement('span');
    no.className = 'no';
    no.textContent = idx + 1;
    li.appendChild(no);

    if (e.thumb) {
      const img = document.createElement('img');
      img.className = 'thumb';
      img.src = e.thumb;
      li.appendChild(img);
    }

    const name = document.createElement('span');
    name.className = 'fname';
    name.textContent = e.name;
    name.title = e.name;
    li.appendChild(name);

    const meta = document.createElement('span');
    meta.className = 'fmeta';
    if (!e.id) meta.textContent = Math.round(e.progress * 100) + '%';
    else if (e.kind === 'audio') meta.textContent = fmtTime(e.duration);
    else meta.textContent = fmtSize(e.size);
    li.appendChild(meta);

    if (arr.length > 1) {
      const up = document.createElement('button');
      up.className = 'ord'; up.textContent = '↑'; up.title = '上へ';
      up.disabled = idx === 0;
      up.onclick = () => move(e.localId, e.kind, -1);
      const dn = document.createElement('button');
      dn.className = 'ord'; dn.textContent = '↓'; dn.title = '下へ';
      dn.disabled = idx === arr.length - 1;
      dn.onclick = () => move(e.localId, e.kind, 1);
      li.appendChild(up); li.appendChild(dn);
    }

    const rm = document.createElement('button');
    rm.className = 'rm';
    rm.textContent = '×';
    rm.title = '削除';
    rm.onclick = () => remove(e.localId, e.kind);
    li.appendChild(rm);

    ul.appendChild(li);
  });
}

// ---------- drag & drop (枠ごと) ----------
function setupZone(zoneId, pickerId, kind) {
  const zone = $(zoneId);
  const picker = $(pickerId);
  let depth = 0;

  zone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    picker.click();
  });
  picker.addEventListener('change', (e) => { addFiles(e.target.files, kind); e.target.value = ''; });

  zone.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.classList.add('over'); });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  zone.addEventListener('dragleave', (e) => { e.preventDefault(); if (--depth <= 0) { depth = 0; zone.classList.remove('over'); } });
  zone.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    depth = 0; zone.classList.remove('over');
    addFiles(e.dataTransfer.files, kind);
  });
}
setupZone('imgZone', 'imgPicker', 'image');
setupZone('audZone', 'audPicker', 'audio');

// 枠外に落としても種別で自動振り分け（ブラウザがファイルを開くのを防ぐ）
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if ($('imgZone').contains(e.target) || $('audZone').contains(e.target)) return;
  addFiles(e.dataTransfer.files, null);
});

// ---------- render job ----------
$('render').onclick = async () => {
  hideError();
  $('result').hidden = true;
  $('render').disabled = true;

  const body = {
    imageIds: state.images.filter((x) => x.id).map((x) => x.id),
    audioIds: state.audios.filter((x) => x.id).map((x) => x.id),
    resolution: $('resolution').value,
    fit: $('fit').value,
    fps: Number($('fps').value),
    normalize: $('normalize').checked,
    outName: $('outName').value.trim() || null,
  };

  const res = await fetch('/api/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json());

  if (res.error) { showError(res.error); $('render').disabled = false; return; }

  state.jobId = res.jobId;
  $('progressPanel').hidden = false;
  setBar('準備中', 0);
  listen(res.jobId);
};

function listen(jobId) {
  if (state.es) state.es.close();
  const es = new EventSource('/api/events?job=' + jobId);
  state.es = es;
  es.onmessage = (ev) => {
    const d = JSON.parse(ev.data);
    if (d.type === 'progress') setBar(d.stage, d.percent);
    if (d.type === 'done') { es.close(); finish(jobId, d); }
    if (d.type === 'error') { es.close(); $('progressPanel').hidden = true; $('render').disabled = false; showError(d.message); }
  };
  es.onerror = () => { /* 完了時のクローズは無視 */ };
}

function setBar(stage, pct) {
  $('stage').textContent = stage;
  $('pct').textContent = Math.round(pct) + '%';
  $('barfill').style.width = pct + '%';
}

function finish(jobId, d) {
  $('progressPanel').hidden = true;
  $('render').disabled = false;
  $('preview').src = '/api/file?job=' + jobId;
  $('download').href = '/api/file?job=' + jobId + '&dl=1';
  $('download').setAttribute('download', d.file);
  $('rname').textContent = d.file;
  $('rinfo').textContent = `${fmtTime(d.duration)} · ${fmtSize(d.size)} · ${$('resolution').value}`;
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('cancel').onclick = () => {
  if (state.jobId) fetch('/api/cancel?job=' + state.jobId, { method: 'POST' });
};
$('reveal').onclick = () => fetch('/api/reveal?job=' + state.jobId, { method: 'POST' });
$('again').onclick = () => {
  state.images = []; state.audios = [];
  $('outName').value = '';
  $('result').hidden = true;
  $('preview').src = '';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

// ---------- error ----------
function showError(msg) { $('errorMsg').textContent = msg; $('errorPanel').hidden = false; }
function hideError() { $('errorPanel').hidden = true; }
$('errClose').onclick = hideError;

render();
