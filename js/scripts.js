// 비공개 저장소(english-study-pdfs)의 대본을 읽기 전용 토큰으로 불러온다.
// 토큰은 이 브라우저에만 저장되고 동기화되지 않는다.
import { parseTranscript, isTimed, cleanPlainScript, alignScript } from './transcript.js';

const REPO = 'drklife22/english-study-pdfs';
const KEY = 'speakup:ghtoken';
const cache = new Map();

export function getToken() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
export function setToken(t) {
  try { t ? localStorage.setItem(KEY, t.trim()) : localStorage.removeItem(KEY); } catch (e) { /* noop */ }
  cache.clear();
}

export class ScriptError extends Error {
  constructor(kind, msg) { super(msg); this.kind = kind; }
}

// 대본 파일 고르기: 저장소의 scripts 폴더(없으면 맨 위)에서
//   대본_N회차_시간표시 / 대본_N회차 / 대본_N회차.txt 를 찾는다.
// 시간 있는 대본과 시간 없는 정식 대본이 둘 다 있으면, 정식 대본에 시간을 맞춰 붙여 쓴다.
export function pickScriptFiles(names, week) {
  const re = new RegExp(`^대본_${week}회차(_[^.]*)?(\\.txt)?$`);
  return names.filter(n => re.test(n.normalize('NFC')))
    .sort((x, y) => (/시간/.test(y.normalize('NFC')) ? 1 : 0) - (/시간/.test(x.normalize('NFC')) ? 1 : 0));
}

export async function fetchScript(week) {
  if (cache.has(week)) return cache.get(week);
  const token = getToken();
  if (!token) throw new ScriptError('no-token', '대본을 불러오려면 GitHub 열쇠(토큰)가 필요해요.');
  const api = (path, raw) => fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' },
    cache: 'no-store',
  });
  const check = res => {
    if (res.status === 401) throw new ScriptError('bad-token', '열쇠(토큰)가 틀렸거나 만료됐어요. 새로 만들어 붙여 넣어 주세요.');
    if (res.status === 403) throw new ScriptError('forbidden', '열쇠에 이 저장소를 읽을 권한이 없어요. 토큰 설정에서 english-study-pdfs 의 Contents: Read 권한을 확인해 주세요.');
  };
  let files = [];
  try {
    for (const dir of ['scripts', '']) {
      const res = await api(dir);
      check(res);
      if (!res.ok) continue;
      const list = (await res.json()).filter(x => x.type === 'file').map(x => x.path);
      files = pickScriptFiles(list.map(p => p.split('/').pop()), week).map(n => (dir ? dir + '/' : '') + n);
      if (files.length) break;
    }
  } catch (e) {
    if (e instanceof ScriptError) throw e;
    throw new ScriptError('network', '인터넷 연결을 확인해 주세요.');
  }
  if (!files.length) throw new ScriptError('not-found', `english-study-pdfs 의 scripts 폴더에 '대본_${week}회차' 파일이 없어요.`);
  let timed = null, plain = null;
  for (const path of files) {
    const res = await api(path.split('/').map(encodeURIComponent).join('/'), true);
    check(res);
    if (!res.ok) continue;
    const text = await res.text();
    if (isTimed(text)) { if (!timed) timed = parseTranscript(text); }
    else if (!plain) plain = text;
  }
  if (!timed || !timed.rows.length) {
    throw new ScriptError('empty', plain
      ? `'대본_${week}회차'에 시간 표시가 없어요. 시간이 있는 '대본_${week}회차_시간표시' 파일도 함께 올려 주세요.`
      : '대본 파일 형식을 읽을 수 없어요.');
  }
  let result = timed;
  if (plain) {
    const al = alignScript(timed.rows, cleanPlainScript(plain));
    // 단어가 충분히 맞을 때만 정식 대본을 쓴다
    if (al.total && al.matched / al.total > 0.6) result = { title: timed.title, rows: al.rows, aligned: true };
  }
  cache.set(week, result);
  return result;
}

// 토큰이 맞는지 확인 (저장소 정보 읽기)
export async function testToken(token) {
  const res = await fetch(`https://api.github.com/repos/${REPO}`, {
    headers: { Authorization: `Bearer ${token.trim()}` }, cache: 'no-store',
  });
  return res.status;
}
