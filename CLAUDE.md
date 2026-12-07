# Speak Up 스터디 — 작업 안내

정적 사이트(빌드 없음, 바닐라 ES 모듈)이고 GitHub Pages로 `main` 브랜치 루트에서 배포된다.

## 매주 새 회차 추가 ("이번 주 거 추가해 줘")
1. 비공개 저장소 `drklife22/english-study-pdfs`에서 새 PDF를 찾는다 (`pdftotext -layout`).
   PDF는 `contents/` 폴더, 대본은 `scripts/` 폴더에 있다. 맥에서 올린 파일은 한글 이름이 NFD라
   파일 이름을 그대로 쓰지 말고 `ls contents/*13*.pdf`처럼 glob으로 찾는다.
   PDF의 "표현 배우기 / 영어표현 정리" 부분에서 표현 목록을 뽑는다.
2. `content/weekNN.txt`를 `content/README.md` 형식으로 작성한다.
   - 예문·설명·롤플레이·모범 문단은 **새로 쓴다**. PDF의 대본·예문을 복사하지 않는다 (이 저장소는 공개).
   - 스터디 담당자 이름 등 개인 정보는 넣지 않는다.
   - 표현마다 예문 3개, 회차마다 `@role` 4개, `@para` 2개.
3. `python3 tools/build_data.py` 실행 → 오류 없을 때까지 수정.
   `node tools/build_scenes.mjs ../english-study-pdfs/scripts`로 `data/scenes.json`(표현이 나오는
   한 문장 + 시간)을 갱신한다. 대본 전체는 이 저장소에 넣지 않는다. 엉뚱하게 잡힌 장면이 없는지 훑어본다.
   대본 파일 규칙: `대본_N회차_시간표시`(시간 있는 자동 자막) + `대본_N회차`(시간 없는 정식 대본)가 함께 있으면
   정식 대본에 시간을 자동으로 맞춰 쓴다(`js/transcript.js`의 alignScript — 사이트 딕테이션도 같은 방식).
   시간 있는 대본 하나만 있어도 된다. `tools/align_transcript.py`는 정렬된 파일을 따로 만들 때만 쓴다.
4. 표현 체크가 예문과 맞는지 확인: 각 예문(대괄호 제거)이 `js/match.js`의 `usesExpr`로 잡혀야 한다.
5. 커밋 후 `main`에 푸시.

## 구조
- `content/*.txt` 원본 → `tools/build_data.py` → `data/index.json`, `data/weekNN.json`
- `js/main.js` 라우터·화면, `js/games.js` 연습 모드(`MODES`의 cat으로 연습 화면 분류), `js/games2.js` 표현 소나기·십자말풀이·풍선 행맨, `js/store.js` 기록·간격 반복,
  `js/sync.js` Firebase 동기화(`firebase-config.js`가 비어 있으면 꺼짐), `js/match.js` 표현 사용 체크·채점,
  `js/speech.js` 브라우저 TTS/STT, `js/yt.js` 유튜브 플레이어(구간 재생·A-B 반복),
  `js/dictation.js` 빈칸 딕테이션(대본은 `js/scripts.js`가 사용자 토큰으로 비공개 저장소에서 실행 중에 읽음 — 공개 저장소에 대본 전체를 넣지 않는다),
  `js/transcript.js` 대본 파일 파서(브라우저·build_scenes 공용), `js/search.js` 표현 검색·자동 완성·비슷한 표현
