# 해피에이 어린이신문 (안드로이드 앱 초안)

매일 아침 초등 3~5학년 눈높이로 **과학·문화·사회·경제** 소식을 전하는 어린이 신문 앱입니다.
웹앱(PWA)으로 만들고 **Capacitor**로 감싸 안드로이드 앱(AAB/APK)으로 빌드합니다.

> 출시 절차는 **[PLAYSTORE_LAUNCH_GUIDE.md](./PLAYSTORE_LAUNCH_GUIDE.md)** 를 따라 하세요.

---

## 폴더 구성

```
happy-a-newspaper-app/
├── www/                         ← 앱 화면 (PWA, 정적 웹 파일)
│   ├── index.html               오늘의 신문 · 지난 호 아카이브
│   ├── styles.css               모바일 우선 · 따뜻한 어린이 신문 디자인
│   ├── app.js                   탭 전환 · 퀴즈 정답 토글 · 글자 크기(localStorage) · 원문 기사 링크(새 창)
│   ├── privacy.html             개인정보처리방침 (한국어 초안)
│   ├── manifest.json            PWA 설치 매니페스트
│   ├── sw.js                    서비스워커(오프라인 캐시)
│   ├── data/issues.json         제1~3호 신문 데이터 (기사·퀴즈·만화·책)
│   └── images/                  오리지널 블록게임풍 AI 일러스트 · 만화 · 앱 아이콘
│       ├── icon-512.png         앱 아이콘 512×512 (플레이스토어 등록용)
│       ├── icon-192.png         앱 아이콘 192×192
│       ├── icon-maskable-512.png  안드로이드 적응형 아이콘용
│       ├── 2026-12-22-science.png / -culture.png / -society.png / -economy.png
│       ├── 2026-12-22-book.png    제3호 오늘의 책 그림 (책 표지 대신)
│       └── 2026-12-22-comic.png   제3호 사자성어 네컷 만화 (글자 없는 AI 그림)
├── android-assets/res/          안드로이드 런처 아이콘 (빌드 때 자동 적용)
├── store-assets/                플레이스토어 등록 자료
│   ├── play-icon-512.png        512×512 32-bit PNG (앱 아이콘)
│   ├── feature-graphic-1024x500.png
│   └── screenshots/             1080×1920 휴대전화 스크린샷 8장
├── .github/workflows/
│   ├── build-android.yml        Capacitor Android AAB/APK 자동 빌드
│   └── deploy-pages.yml         PWA를 GitHub Pages에 무료 배포
├── package.json                 Capacitor 9 의존성 · 앱 버전(happya)
├── capacitor.config.json        appId com.happya.kidsnews · appName 해피에이 어린이신문
└── PLAYSTORE_LAUNCH_GUIDE.md    출시 체크리스트 (초보자용)
```

## 로컬에서 미리 보기

```bash
# 방법 1: Python 간단 서버 (권장 — 서비스워커·오프라인 캐시까지 확인 가능)
python3 -m http.server 5173 --directory www
# 브라우저에서 http://localhost:5173 열기

# 방법 2: npm 스크립트
npm run serve
```

> `www/index.html`을 파일 탐색기에서 더블클릭해 열면 `fetch('data/issues.json')`이 보안 정책에 막혀
> “신문을 불러오지 못했어요”가 나올 수 있어요. 꼭 **로컬 서버**로 열어 주세요.

### 로컬에서 안드로이드 빌드까지 해 보려면 (선택)

GitHub Actions만 쓰면 아래 설치는 필요 없어요. 내 PC에서 직접 Capacitor 빌드를 해 보려면 **Node.js 24 이상**(Capacitor 9 요구), **JDK 21**, **Android Studio(SDK)** 가 필요합니다.

```bash
npm install
npx cap add android      # 처음 한 번만 (android/ 폴더 생성)
npx cap sync android     # www/ 변경 사항을 Android 프로젝트에 복사
npx cap open android     # Android Studio에서 실행·서명·빌드
```

## 새 호(기사)를 추가하는 방법

1. `www/images/`에 새 그림을 넣습니다. 파일 이름은 `YYYY-MM-DD-분야.png` (예: `2026-12-23-science.png`).
2. `www/data/issues.json`의 `issues` 맨 앞에 새 호를 추가합니다.
   - 기사마다 `sourceName`(출처)을 꼭 넣고, **원문 주소가 확인된 경우에만** `sourceUrl`을 넣습니다. 원문이 여러 곳이면 `extraSources`(`label`·`url`)에 추가합니다. `sourceShort`(그림 아래 링크에 표시할 짧은 출처명)도 함께 적습니다.
   - 그림은 AI로 새로 만든 오리지널 블록게임풍 일러스트를 씁니다. `imageAlt`(그림 설명), `imageCredit`(`AI 블록게임풍 일러스트 · 해피에이 어린이신문`)을 넣습니다. 다른 언론사의 보도사진·출판사 표지·제3자 게임사 캐릭터는 쓰지 않습니다.
   - 그림이 아직 없는 지난 호는 `"placeholder": true`, `image: null`로 두면 깨진 이미지 없이 요약 카드로 보여요.
3. `www/sw.js`의 `PRECACHE_URLS`에 새 파일을 추가하고 `CACHE_VERSION`을 새 날짜로 올립니다.
4. 푸시하면 GitHub Pages(PWA)는 자동 배포, Actions는 새 AAB를 빌드합니다.
   플레이스토어 업데이트는 `package.json`의 `happya.androidVersionCode`를 1 올려 주세요.

## 지키는 저작권 원칙

- **기사**: 보도 자료를 바탕으로 편집부가 어린이 눈높이로 새로 쓴 요약 + 출처 표기 + 확인된 원문 링크(제목·그림·‘원문 기사 보기’ 버튼을 누르면 새 창으로 열림)
- **그림**: 모든 기사 그림과 앱 아이콘은 AI로 새로 만든 자체 제작 **오리지널 블록게임풍 일러스트**. 사자성어 만화도 AI 일러스트
- **넣지 않는 것**: 다른 언론사의 보도사진, 출판사 책 표지, 제3자 게임사(마인크래프트 등)의 캐릭터·로고·공식 스크린샷, 무단 캡처

이 원칙 덕분에 `happy-a-newspaper/`의 원문 보도사진·책 표지 파일은 이 앱 폴더에 한 장도 들어 있지 않습니다.
(앱에 들어 있는 이미지는 앱 아이콘 5종과 2026-12-22 제3호용 블록게임풍 일러스트 5장(기사 4·책 1), 사자성어 만화 1장이에요.)
