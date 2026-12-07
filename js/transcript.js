// 대본 파일(첫 줄 제목, 둘째 줄 "Time\tSubtitle", 이후 "1:05\t자막") 읽기
// 브라우저(딕테이션)와 tools/build_scenes.mjs 가 함께 쓴다.

export const toSec = t => {
  t = t.trim();
  if (/^\d+s$/.test(t)) return Number(t.slice(0, -1));
  const p = t.split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
};

// [Interviewer], (Applause), >> 같은 표시와 줄 앞 대시 제거
export const cleanLine = s => s
  .replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/>>/g, ' ')
  .replace(/(^|\s)-\s/g, ' ').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export function parseTranscript(raw) {
  const lines = raw.replace(/\r/g, '').split('\n');
  const title = (lines[0] || '').trim();
  const rows = [];
  for (const line of lines.slice(1)) {
    const [t, ...rest] = line.split('\t');
    if (!t || !rest.length || !/\d/.test(t)) continue;
    const text = cleanLine(rest.join(' '));
    if (text) rows.push({ t: toSec(t), text });
  }
  return { title, rows };
}

// 시간 표시가 있는 대본인지 (둘째 줄이 "Time\tSubtitle" 이거나 "1:05\t..." 형식 줄이 있으면)
export function isTimed(raw) {
  const lines = raw.replace(/\r/g, '').split('\n');
  return /^time\s*\t/i.test(lines[1] || '') || lines.slice(0, 6).some(l => /^\d+(:\d{2}){0,2}s?\t/.test(l));
}

// 정식 대본(시간 없음) 정리: "Chapter 1. ..." 제목 줄과 줄 앞 화자 이름(ANCHOR, COXON 등) 제거
export function cleanPlainScript(raw) {
  return raw.replace(/\r/g, '').split('\n')
    .filter(l => l.trim() && !/^\s*chapter\s+\d+/i.test(l))
    .map(l => l.replace(/^\s*[A-Z][A-Z.'-]{2,}(\s\d+)?\s+(?=\S)/, '').replace(/\[[^\]]*\]/g, ' '))
    .join(' ').replace(/\s+/g, ' ').trim();
}

const alignNorm = w => w.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9']/g, '').replace(/'/g, '');

// 자동 자막(시간 있음)의 시간을 정식 대본 단어에 옮겨 붙여, 문장 단위 줄 목록을 만든다
export function alignScript(timedRows, plainText) {
  const auto = [];
  timedRows.forEach((r, k) => {
    const next = timedRows[k + 1] ? timedRows[k + 1].t : r.t + 4;
    const ws = r.text.split(/\s+/).flatMap(w => w.split('-')).map(alignNorm).filter(Boolean);
    ws.forEach((w, j) => auto.push({ w, t: r.t + (next - r.t) * j / Math.max(1, ws.length) }));
  });
  const raw = plainText.split(' ').filter(Boolean);
  const pieces = [];
  raw.forEach((w, i) => w.split('-').map(alignNorm).filter(Boolean).forEach(p => pieces.push({ w: p, i })));
  // 최장 공통 부분열로 단어 맞추기
  const m = auto.length, n = pieces.length, W = n + 1;
  const dp = new Uint16Array((m + 1) * (n + 1));
  for (let a = m - 1; a >= 0; a--) for (let b = n - 1; b >= 0; b--) {
    dp[a * W + b] = auto[a].w === pieces[b].w ? dp[(a + 1) * W + b + 1] + 1 : Math.max(dp[(a + 1) * W + b], dp[a * W + b + 1]);
  }
  const times = new Array(raw.length).fill(null);
  let a = 0, b = 0;
  while (a < m && b < n) {
    if (auto[a].w === pieces[b].w) { if (times[pieces[b].i] == null) times[pieces[b].i] = auto[a].t; a++; b++; }
    else if (dp[(a + 1) * W + b] >= dp[a * W + b + 1]) a++;
    else b++;
  }
  let last = 0;
  for (let i = 0; i < times.length; i++) { if (times[i] == null) times[i] = last; times[i] = Math.max(times[i], last); last = times[i]; }
  // 문장 끝에서 끊고, 너무 길면 쉼표(12단어 이상)나 22단어에서 끊기
  const rows = [];
  let cur = [];
  raw.forEach((w, i) => {
    cur.push(i);
    if (/[.?!]["')\]]*$/.test(w) || (cur.length >= 12 && w.endsWith(',')) || cur.length >= 22) {
      rows.push({ t: Math.floor(times[cur[0]]), text: cur.map(k => raw[k]).join(' ') });
      cur = [];
    }
  });
  if (cur.length) rows.push({ t: Math.floor(times[cur[0]]), text: cur.map(k => raw[k]).join(' ') });
  return { rows, matched: dp[0], total: n };
}
