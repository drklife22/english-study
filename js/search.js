// 표현 검색: 영어·한국어 뜻·예문으로 찾기, 입력 중 자동 완성, 비슷한 표현 추천
import { allExprs, getWeek, stripBrackets } from './data.js';
import { esc, hl, sayBtn, bindSay, weekLabel } from './ui.js';
import { lemma } from './match.js';
import * as S from './store.js';

/* ---------- 한글 자모 분해 (쓰다 만 글자·초성 검색용) ---------- */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
// 받침 겹자음은 두 글자로 풀어서 '읽' 입력 중(일+ㄱ)도 맞게
const SPLIT = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
export function jamo(s) {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) {
      const j = JONG[c % 28];
      out += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + (SPLIT[j] || j);
    } else out += SPLIT[ch] || ch;
  }
  return out;
}
const chosung = s => [...s].map(ch => {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
}).join('');
const isChosungOnly = q => /^[ㄱ-ㅎ\s]+$/.test(q);
const hasHangul = q => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(q);

/* ---------- 영어 정리 ---------- */
const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'up', 'out', 'off', 'into', 'it', 'is', 'be',
  'someone', 'something', "one's", 'oneself', 'my', 'your', 'me', 'ing', 'that', 'a', 'b', 'and', 'or', 'not']);
const enNorm = s => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
const contentWords = s => enNorm(s).split(/[ -]/).filter(w => w && !STOP.has(w)).map(lemma);
// 구동사에 흔히 쓰이는 가벼운 동사: 이것만 겹쳐서는 '비슷한 표현'으로 보지 않는다
const LIGHT = new Set(['put', 'get', 'take', 'make', 'go', 'come', 'have', 'keep', 'give', 'bring', 'run', 'look', 'turn', 'hold', 'let', 'set', 'do', 'show', 'hit', 'find', 'feel', 'build', 'pull', 'pass', 'stand', 'sit', 'start', 'end', 'open', 'never', 'just', 'all', 'one', 'can', 'would', 'without', 'was']);
// 뜻 비교에서 빼는 흔한 부사·조사성 말
const KO_STOP = ['갑자기', '정말', '너무', '조금', '아주', '다시', '함께', '하나도', '모두', '가장', '그냥', '먼저', '미리', '실제로', '자연스럽게'];

/* ---------- 색인 ---------- */
let index = null;
function buildIndex() {
  index = allExprs().map(e => {
    const forms = [e.en, ...(e.match || []), ...e.examples.map(x => (x.en.match(/\[([^\]]+)\]/) || [])[1] || '')];
    const koParts = e.ko.split(/[,/]/).map(x => x.replace(/\([^)]*\)/g, '').replace(/[~·]/g, '').trim()).filter(Boolean);
    return {
      e,
      en: enNorm(e.en),
      forms: [...new Set(forms.map(enNorm).filter(Boolean))],
      ko: e.ko,
      koJamo: jamo(e.ko.replace(/\s+/g, '')),
      koCho: chosung(e.ko.replace(/\s+/g, '')),
      koParts,
      note: e.note || '',
      exEn: e.examples.map(x => enNorm(stripBrackets(x.en))).join(' | '),
      exKo: e.examples.map(x => x.ko).join(' | '),
      words: new Set(contentWords(e.en)),
      bigrams: koBigrams(koParts.join(' ')),
    };
  });
}
function koBigrams(s) {
  const set = new Set();
  for (const w of s.replace(/[^가-힣\s]/g, ' ').split(/\s+/).filter(x => x && !KO_STOP.includes(x))) {
    // 어미 차이를 줄이려고 '~하다/되다/다' 끝을 떼고 비교
    const stem = w.replace(/(하다|되다|이다|다|게|는|은|을|를|이|가|에|의)$/, '');
    for (let i = 0; i < stem.length - 1; i++) set.add(stem.slice(i, i + 2));
    if (stem.length === 1) set.add(stem);
  }
  return set;
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

// 검색 점수: 표현 앞부분 일치 > 단어 시작 일치 > 포함 > 뜻 > 예문 > 오타 허용
export function search(q, limit = 30) {
  if (!index) buildIndex();
  q = q.trim();
  if (!q) return [];
  const out = [];
  if (hasHangul(q)) {
    const qn = q.replace(/\s+/g, '');
    const qj = jamo(qn);
    const cho = isChosungOnly(q);
    for (const it of index) {
      let s = 0;
      if (cho) {
        if (it.koCho.startsWith(qn)) s = 80; else if (it.koCho.includes(qn)) s = 60;
      } else {
        if (it.koParts.some(p => p.replace(/\s+/g, '').startsWith(qn))) s = 100;
        else if (it.ko.replace(/\s+/g, '').includes(qn)) s = 85;
        else if (it.koJamo.includes(qj)) s = 70;           // 쓰다 만 글자 (대ㅂ → 대박)
        else if (it.note.includes(q)) s = 40;
        else if (it.exKo.includes(q)) s = 30;
      }
      if (s) out.push({ it, s });
    }
  } else {
    const qn = enNorm(q);
    const qWords = qn.split(' ');
    for (const it of index) {
      let s = 0;
      if (it.en.startsWith(qn)) s = 100;
      else if (it.forms.some(f => f.startsWith(qn))) s = 92;
      else if (new RegExp(`(^|[ -])${qn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(it.en)) s = 85;
      else if (it.en.includes(qn) || it.forms.some(f => f.includes(qn))) s = 75;
      else if (qWords.length > 1 && qWords.every(w => it.en.includes(w))) s = 65;
      else if (it.exEn.includes(qn)) s = 35;
      else {
        // 오타 허용: 4글자 이상 단어마다 표현 속 단어와 철자가 1~2자 이내로 다르면
        const long = qWords.filter(w => w.length >= 4);
        const ws = it.en.split(/[ -]/);
        if (long.length && long.every(w => Math.min(...ws.map(x => levenshtein(w, x))) <= (w.length >= 5 ? 2 : 1))) s = 25;
      }
      if (s) out.push({ it, s });
    }
  }
  return out.sort((a, b) => b.s - a.s || b.it.e.week - a.it.e.week).slice(0, limit).map(x => ({ e: x.it.e, score: x.s }));
}

// 비슷한 표현: 한국어 뜻이 겹치거나(2글자 묶음), 영어 핵심 단어가 같은 표현
export function similar(e, n = 4) {
  if (!index) buildIndex();
  const me = index.find(it => it.e.id === e.id);
  const scored = [];
  for (const it of index) {
    if (it === me) continue;
    const inter = [...me.bigrams].filter(b => it.bigrams.has(b)).length;
    const koSim = inter >= 2 || (inter === 1 && Math.min(me.bigrams.size, it.bigrams.size) <= 2)
      ? inter / Math.max(1, Math.min(me.bigrams.size, it.bigrams.size)) : 0;
    const wInter = [...me.words].filter(w => it.words.has(w) && !LIGHT.has(w)).length;
    const enSim = wInter / Math.max(1, Math.min(me.words.size, it.words.size));
    const same = me.en === it.en ? 1 : 0;
    const s = same * 2 + koSim * 1.2 + enSim * 0.8;
    if (s >= 0.45) scored.push({ e: it.e, s, why: same ? '같은 표현 (다른 회차)' : koSim >= enSim ? '뜻이 비슷해요' : '같은 단어가 들어가요' });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, n);
}

/* ---------- 화면 ---------- */
function markEn(text, q) {
  const qn = q.trim().toLowerCase();
  if (!qn || hasHangul(qn)) return esc(text);
  const i = text.toLowerCase().indexOf(qn);
  return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + qn.length)) + '</mark>' + esc(text.slice(i + qn.length));
}
function markKo(text, q) {
  const qn = q.trim();
  if (!qn || !hasHangul(qn)) return esc(text);
  const i = text.indexOf(qn);
  return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + qn.length)) + '</mark>' + esc(text.slice(i + qn.length));
}

const RECENT_KEY = 'recentSearches';
function addRecent(q) {
  const st = S.getState().settings;
  const list = [q, ...(st[RECENT_KEY] || []).filter(x => x !== q)].slice(0, 8);
  S.setSetting(RECENT_KEY, list);
}

export function viewSearch(app, initial = '') {
  app.innerHTML = `
    <h1>🔍 표현 검색</h1>
    <p class="muted">영어 표현이나 한국어 뜻을 입력하면 몇 회차에 나왔는지 찾아 줘요. 일부만 쳐도 되고, 한글 초성(예: ㄷㅂ)도 돼요.</p>
    <div class="search-box">
      <input type="search" data-q placeholder="예: take, 극복, ㄷㅂ, 미루다" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(initial)}">
    </div>
    <div class="search-recent small"></div>
    <div class="search-results mt"></div>`;
  const input = app.querySelector('[data-q]');
  const box = app.querySelector('.search-results');
  const recentBox = app.querySelector('.search-recent');
  let sel = -1, results = [];

  const renderRecent = () => {
    const list = S.getState().settings[RECENT_KEY] || [];
    recentBox.innerHTML = list.length && !input.value.trim()
      ? `<span class="muted">최근 검색</span> ${list.map(r => `<button class="chip-toggle" data-recent="${esc(r)}">${esc(r)}</button>`).join(' ')}`
      : '';
    recentBox.querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { input.value = b.dataset.recent; run(); });
  };

  const card = (r, i) => {
    const e = r.e, w = getWeek(e.week);
    return `<div class="card expr search-item ${i === sel ? 'sel' : ''}" data-i="${i}">
      <div class="expr-head">
        <div style="flex:1">
          <div class="expr-en">${markEn(e.en, input.value)}</div>
          <div class="expr-ko">${markKo(e.ko, input.value)}</div>
        </div>
        <a class="chip accent" href="#/week/${e.week}" title="${esc(w?.title || '')}">${e.week}회차</a>
        ${sayBtn(e.en)}
      </div>
      <div class="expr-body hide"></div>
    </div>`;
  };

  const openDetail = node => {
    const e = results[Number(node.dataset.i)].e;
    const body = node.querySelector('.expr-body');
    if (!body.classList.toggle('hide') && !body.innerHTML) {
      const sims = similar(e);
      const w = getWeek(e.week);
      body.innerHTML = `
        <p class="small muted" style="margin:0 0 8px">📚 ${esc(weekLabel(w))} · ${esc(w.title)}</p>
        ${e.note ? `<div class="note">💡 ${esc(e.note)}</div>` : ''}
        ${e.examples.map(x => `<div class="ex">${sayBtn(stripBrackets(x.en))}<div><div class="ex-en">${hl(x.en)}</div><div class="ex-ko">${esc(x.ko)}</div></div></div>`).join('')}
        ${sims.length ? `<p class="small muted mt" style="margin-bottom:6px">🔗 비슷한 표현</p>
          <div class="sim-list">${sims.map(s => `<button class="sim" data-go="${esc(s.e.en)}">
            <b>${esc(s.e.en)}</b> <span class="chip">${s.e.week}회차</span><br><span class="small muted">${esc(s.e.ko)} · ${s.why}</span></button>`).join('')}</div>` : ''}
        <a class="btn sm mt" href="#/week/${e.week}">이 회차 표현 전체 보기 ›</a>`;
      bindSay(body);
      body.querySelectorAll('[data-go]').forEach(b => b.onclick = ev => {
        ev.stopPropagation();
        input.value = b.dataset.go; run(); addRecent(b.dataset.go);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  };

  const run = () => {
    const q = input.value;
    results = search(q);
    sel = -1;
    renderRecent();
    if (!q.trim()) {
      box.innerHTML = `<div class="empty small">지금까지 배운 표현 ${allExprs().length}개 중에서 찾아요.</div>`;
      return;
    }
    if (!results.length) {
      box.innerHTML = `<div class="empty">'${esc(q)}'(으)로 찾은 표현이 없어요.<br><span class="small">철자를 확인하거나 다른 뜻으로 검색해 보세요.</span></div>`;
      return;
    }
    box.innerHTML = `<p class="small muted">${results.length}개 찾음${results.length === 30 ? ' (상위 30개)' : ''}</p>` + results.map(card).join('');
    bindSay(box);
    box.querySelectorAll('.search-item').forEach(n => {
      n.querySelector('.expr-head').addEventListener('click', ev => {
        if (ev.target.closest('a, button')) return;
        openDetail(n);
        addRecent(q.trim());
      });
    });
    // 결과가 하나뿐이면 바로 펼치기
    if (results.length === 1) openDetail(box.querySelector('.search-item'));
  };

  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 80); });
  input.addEventListener('keydown', ev => {
    const items = [...box.querySelectorAll('.search-item')];
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!items.length) return;
      sel = (sel + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((n, i) => n.classList.toggle('sel', i === sel));
      items[sel].scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const target = items[sel >= 0 ? sel : 0];
      if (target) { openDetail(target); addRecent(input.value.trim()); }
    }
  });
  run();
  setTimeout(() => input.focus(), 50);
}
