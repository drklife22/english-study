// 비공개 대본(시간 + 자막)에서 표현이 나오는 장면을 찾아 data/scenes.json 을 만든다.
// 대본 전체는 공개 저장소에 올리지 않고, 표현이 들어간 한 문장과 시간만 저장한다.
//
// 사용법: node tools/build_scenes.mjs <대본 폴더>   (예: ../english-study-pdfs/scripts)
// 대본 파일: 대본_N회차_시간표시 / 대본_N회차 / 대본_N회차.txt
//   시간 있는 대본(둘째 줄 "Time\tSubtitle", 이후 "1:05\t자막")과 시간 없는 정식 대본이 둘 다 있으면
//   정식 대본에 시간을 맞춰 붙여서 쓴다 (사이트의 딕테이션과 같은 방식).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { usesExpr, findSpan } from '../js/match.js';
import { parseTranscript, isTimed, cleanPlainScript, alignScript } from '../js/transcript.js';
import { pickScriptFiles } from '../js/scripts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = process.argv[2];
if (!srcDir) { console.error('대본 폴더를 지정하세요'); process.exit(1); }

const videoId = url => (url.match(/(?:youtu\.be\/|v=)([\w-]{11})/) || [])[1] || '';

function loadRows(files) {
  let timed = null, plain = null;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    if (isTimed(text)) { if (!timed) timed = parseTranscript(text); } else if (!plain) plain = text;
  }
  if (!timed) return null;
  if (plain) {
    const al = alignScript(timed.rows, cleanPlainScript(plain));
    if (al.total && al.matched / al.total > 0.6) return { title: timed.title, rows: al.rows, aligned: Math.round(al.matched / al.total * 100) };
  }
  return timed;
}

function parseScript(loaded) {
  const { title, rows } = loaded;
  // 단어마다 줄 번호를 붙인 뒤 문장 단위로 나눈다
  const toks = [];
  rows.forEach((r, i) => r.text.split(' ').forEach(w => toks.push({ w, row: i })));
  const rowEnd = i => (rows[i + 1] ? rows[i + 1].t : rows[i].t + 4);
  const sentences = [];
  let cur = [];
  for (const tk of toks) {
    cur.push(tk);
    if (/[.?!]["')]*$/.test(tk.w) || cur.length >= 40) { sentences.push(cur); cur = []; }
  }
  if (cur.length) sentences.push(cur);
  const cands = sentences.map(s => ({
    text: s.map(x => x.w).join(' '), start: rows[s[0].row].t, end: rowEnd(s[s.length - 1].row), n: s.length,
  }));
  // 문장이 너무 길면(문장부호 없는 자동 자막 등) 자막 한 줄, 그다음 두 줄 묶음을 후보로
  const singles = rows.map((r, i) => ({ text: r.text, start: r.t, end: rowEnd(i), n: 50 }));
  const pairs = rows.map((r, i) => ({
    text: r.text + (rows[i + 1] ? ' ' + rows[i + 1].text : ''), start: r.t, end: rowEnd(i + 1 < rows.length ? i + 1 : i),
    n: 99,
  }));
  // 문장부호가 거의 없는 자동 자막이면 한 줄 후보를 두 줄 묶음보다 먼저 쓴다
  const punctuated = rows.filter(r => /[.?!]/.test(r.text)).length / rows.length > 0.2;
  return { title, cands, singles: punctuated ? [] : singles, pairs };
}

const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/index.json'))).weeks;
const out = {};
for (const w of index) {
  // 맥에서 올린 NFD 한글 이름도 pickScriptFiles 가 NFC로 비교한다
  const files = pickScriptFiles(fs.readdirSync(srcDir), w.week).map(n => path.join(srcDir, n));
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', w.file)));
  const loaded = files.length ? loadRows(files) : null;
  if (!loaded) { console.log(`${w.week}회차: 대본 없음`); continue; }
  if (loaded.aligned) console.log(`${w.week}회차: 정식 대본에 시간 맞춤 (${loaded.aligned}%)`);
  const { cands, singles, pairs } = parseScript(loaded);
  const scenes = {};
  for (const e of data.expressions) {
    const hit = cands.find(c => c.n <= 30 && usesExpr(c.text, e))
      || singles.find(c => usesExpr(c.text, e)) || pairs.find(c => usesExpr(c.text, e));
    if (!hit) continue;
    let text = hit.text;
    const span = findSpan(text, e);
    if (span) text = text.slice(0, span[0]) + '[' + text.slice(span[0], span[1]) + ']' + text.slice(span[1]);
    scenes[e.id] = { start: Math.max(0, hit.start - 1), end: hit.end + 1, text };
  }
  out[w.week] = { videoId: videoId(data.video), scenes };
  const miss = data.expressions.filter(e => !scenes[e.id]).map(e => e.en);
  console.log(`${w.week}회차: 장면 ${Object.keys(scenes).length}/${data.expressions.length}` + (miss.length ? `  (못 찾음: ${miss.join(', ')})` : ''));
}
fs.writeFileSync(path.join(ROOT, 'data/scenes.json'), JSON.stringify(out, null, 1));
