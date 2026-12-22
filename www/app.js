/* ==========================================================================
   어린이신문 뉴뉴 · app.js
   - GitHub Pages 의 최신 data/issues.json 을 먼저 불러오고, 실패하면 내장 data/issues.json 으로
     넘어가 오늘의 신문 / 지난 호 아카이브를 그린다.
   - 홈은 카드형 목록(썸네일 그림 + 분야 배지 + 제목 + 한 줄 요약), 카드를 누르면 해시 주소와 함께
     상세 화면(#issue-2026-12-22/article/0 등)이 열린다. 브라우저 뒤로가기도 해시로 동작한다.
   - 탭 전환 · 퀴즈 정답 토글 · 글자 크기(보통/크게, localStorage 저장)를 처리한다.
   ========================================================================== */
(function () {
  'use strict';

  var SECTION_STYLE = {
    '과학': { color: '#0E7C86', tint: '#E2F4F5', mark: '과', emoji: '🔬' },
    '문화': { color: '#C2185B', tint: '#FCE4EC', mark: '문', emoji: '🏛️' },
    '사회': { color: '#2E7D32', tint: '#E8F5E9', mark: '사', emoji: '🤝' },
    '경제': { color: '#1F4E9C', tint: '#E3ECFA', mark: '경', emoji: '💰' }
  };

  /* 재미 코너 카드 색 (만화 호박색 · 책 보라색 · 퀴즈 노란색) */
  var FUN_STYLE = {
    comic: { color: '#C46A00', tint: '#FFF3DD', mark: '만', emoji: '🎭', label: '만화' },
    book: { color: '#5B4BB7', tint: '#EFEAFF', mark: '책', emoji: '📚', label: '책' },
    quiz: { color: '#8A5A00', tint: '#FFF1B8', mark: '퀴', emoji: '✏️', label: '퀴즈' }
  };

  var FONT_STORAGE_KEY = 'happya.kidsnews.fontSize';
  var DEFAULT_TITLE = '어린이신문 뉴뉴';

  /* 데이터 위치
     - 매일 아침 GitHub Pages 에 새 호가 올라오므로, 앱은 먼저 온라인(GitHub Pages)의 최신 호를 읽는다.
     - 네트워크가 없거나 5초 안에 응답이 없으면 앱에 내장된 data/issues.json 으로 넘어간다. */
  var REMOTE_BASE = 'https://dhee1335-jpg.github.io/Happy-a-kids-news/';
  var REMOTE_DATA_URL = REMOTE_BASE + 'data/issues.json';
  var LOCAL_DATA_URL = 'data/issues.json';
  var REMOTE_TIMEOUT_MS = 5000;
  var LOCAL_TIMEOUT_MS = 8000;
  var assetBase = '';

  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ESC_MAP[ch];
    });
  }

  function $(id) {
    return document.getElementById(id);
  }

  /* 이미지 경로가 http(s) 주소면 그대로 두고, 상대 경로(images/...)면
     지금 보고 있는 데이터의 기준 주소(원격이면 GitHub Pages, 내장이면 현재 앱)를 붙인다. */
  function resolveAssetUrl(path) {
    if (!path) return path;
    var value = String(path);
    if (/^(?:https?:)?\/\//i.test(value) || /^(?:data|blob):/i.test(value)) return value;
    if (!assetBase) return value;
    return assetBase + value.replace(/^(?:\.\/|\/)+/, '');
  }

  var state = {
    meta: null,
    issues: [],
    activeTab: 'today',
    archiveId: null,
    detailFromList: false,
    listScroll: null,
    lastRenderedHash: null,
    loaded: false
  };

  function appTitle() {
    return (state.meta && state.meta.appName) || DEFAULT_TITLE;
  }

  /* ---------- 글자 크기 ---------- */

  function readStoredFont() {
    try {
      return window.localStorage.getItem(FONT_STORAGE_KEY) === 'large' ? 'large' : 'normal';
    } catch (err) {
      return 'normal';
    }
  }

  function applyFont(mode, persist) {
    var large = mode === 'large';
    document.documentElement.setAttribute('data-font', large ? 'large' : 'normal');
    var buttons = document.querySelectorAll('.seg-btn[data-font]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-font') === (large ? 'large' : 'normal')));
    }
    if (persist) {
      try {
        window.localStorage.setItem(FONT_STORAGE_KEY, large ? 'large' : 'normal');
      } catch (err) {
        /* 저장소를 쓸 수 없어도 화면에는 적용한다. */
      }
    }
  }

  /* ---------- 데이터 조회 도우미 ---------- */

  function latestIssue() {
    if (!state.issues.length) return null;
    var id = state.meta && state.meta.latestIssueId;
    var hit = state.issues.filter(function (i) { return i.id === id; })[0];
    return hit || state.issues[0];
  }

  function resolveIssue(id) {
    return state.issues.filter(function (i) { return i.id === id; })[0] || null;
  }

  function bookShortName(book) {
    var name = String((book && book.name) || '');
    var idx = name.indexOf(' — ');
    if (idx > 0) name = name.slice(0, idx);
    return '《' + name + '》';
  }

  function quizCardTitle(quiz) {
    var count = quiz && quiz.items ? quiz.items.length : 0;
    return quiz.title + (count ? ' ' + count + '문제 도전!' : '');
  }

  function quizSubLine(quiz) {
    return (quiz && quiz.items ? quiz.items : []).map(function (item) {
      return String(item.label || '').replace(/^Q\s*\d+\s*[.:]\s*/, '');
    }).filter(Boolean).join(' · ');
  }

  function comicShortLine(comic) {
    var m = /['‘’"“]([^'‘’"“]{2,40})['‘’"“]/.exec(comic.meaning || '');
    if (m) return "'" + m[1] + "'는 뜻";
    return comic.meaning || '';
  }

  /* 이슈 안의 코너 목록(홈 카드 순서 = 다음 코너 순서):
     기사 0..n → 사자성어 만화 → 오늘의 책 → 오늘의 퀴즈 */
  function findItem(issue, type, index) {
    if (!issue) return null;
    if (type === 'article') {
      var a = issue.articles && issue.articles[index];
      return a ? { type: 'article', index: index, key: 'article/' + index, title: a.headline } : null;
    }
    if (type === 'comic' && issue.comic) {
      return { type: 'comic', index: null, key: 'comic', title: issue.comic.idiom };
    }
    if (type === 'book' && issue.book) {
      return { type: 'book', index: null, key: 'book', title: bookShortName(issue.book) };
    }
    if (type === 'quiz' && issue.quiz) {
      return { type: 'quiz', index: null, key: 'quiz', title: issue.quiz.title };
    }
    return null;
  }

  function issueItemList(issue) {
    var items = [];
    (issue.articles || []).forEach(function (a, i) {
      items.push({ type: 'article', index: i, key: 'article/' + i, title: a.headline });
    });
    ['comic', 'book', 'quiz'].forEach(function (type) {
      var item = findItem(issue, type, null);
      if (item) items.push(item);
    });
    return items;
  }

  /* ---------- 상세 화면 조각 (기존 풍성한 콘텐츠 그대로) ---------- */

  /* 호별 주제 제목: ' · ' 로 나뉜 두 꼭지를 주제 상자에서 두 줄로 또렷하게 보여 준다. */
  function renderIssueTagline(tagline) {
    var parts = String(tagline || '').split(' · ').filter(function (p) { return p; });
    if (!parts.length) return '';
    var inner = esc(parts[0]);
    for (var i = 1; i < parts.length; i++) {
      inner += '<span class="tagline-part"><span class="tagline-dot" aria-hidden="true">·</span>' + esc(parts[i]) + '</span>';
    }
    return '<p class="issue-tagline">' + inner + '</p>';
  }

  function renderBanner(issue, ctx) {
    var indexItems = issue.articles.map(function (a) {
      var s = SECTION_STYLE[a.section] || { color: '#888' };
      return '<li style="--sec:' + s.color + '"><span class="dot" aria-hidden="true"></span>' + esc(a.section) + '</li>';
    }).join('');
    var topicLabel = ctx === 'archive' ? '이 호의 주제' : '오늘의 주제';

    return '' +
      '<header class="issue-banner">' +
        '<div class="issue-banner-row">' +
          '<span class="issue-no">' + esc(issue.label) + '</span>' +
          '<span class="issue-date">' + esc(issue.date) + '</span>' +
          (issue.isSummaryOnly ? '<span class="summary-chip">지난 호 요약</span>' : '') +
        '</div>' +
        '<div class="issue-topic">' +
          '<span class="issue-topic-label"><span class="topic-spark" aria-hidden="true">✦</span>' + topicLabel + '</span>' +
          renderIssueTagline(issue.tagline) +
        '</div>' +
        '<ul class="issue-index" aria-label="이 호의 기사 분야">' + indexItems + '</ul>' +
      '</header>';
  }

  /* 그림 설명(캡션)·그림 크레딧 문구는 화면에 표시하지 않는다.
     그림의 설명은 접근성을 위해 <img alt="..."> 속성에만 남겨 둔다. */
  function renderPlaceholder(mark, label, caption) {
    return '' +
      '<div class="placeholder-art" role="img" aria-label="' + esc(caption) + '">' +
        '<span class="ph-mark" aria-hidden="true">' + esc(mark || '신') + '</span>' +
        '<span class="ph-text">' + esc(label) + '</span>' +
      '</div>';
  }

  /* 원문 기사 링크: 그림·제목·버튼을 누르면 원문 기사를 새 창으로 연다. */
  function renderFigureLink(item, inner, badgeText) {
    if (!item || !item.sourceUrl) return inner;
    return '<a class="figure-link" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer"' +
      ' aria-label="' + esc(badgeText || '원문 기사 보기') + ' (새 창에서 열림)">' +
      inner +
      '<span class="figure-badge">' + esc(badgeText || '원문 기사 보기') + '<span aria-hidden="true"> ↗</span></span>' +
      '</a>';
  }

  function renderFigureSourceLink(item) {
    if (!item || !item.sourceUrl) return '';
    return '<a class="figure-source-link" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
      '원문 기사 보기 <span class="arrow" aria-hidden="true">↗</span> · ' + esc(item.sourceShort || item.sourceName || '출처') +
      '<span class="sr-only"> (새 창에서 열림)</span>' +
      '</a>';
  }

  function renderArticleFigure(article) {
    var s = SECTION_STYLE[article.section] || { color: '#888', tint: '#F3F3F3', mark: '신' };
    if (article.placeholder || !article.image) {
      return '<figure class="article-figure is-placeholder" style="--sec:' + s.color + ';--sec-tint:' + s.tint + '">' +
        renderPlaceholder(article.mark || s.mark, '지난 호 요약', '지난 호 요약 카드 · 원문 사진은 넣지 않았어요.') +
        '</figure>';
    }
    var img = '<img src="' + esc(resolveAssetUrl(article.image)) + '" alt="' + esc(article.imageAlt) + '" loading="lazy" decoding="async">';
    var figSource = renderFigureSourceLink(article);
    return '' +
      '<figure class="article-figure">' +
        renderFigureLink(article, img, '원문 기사 보기') +
        (figSource ? '<figcaption>' + figSource + '</figcaption>' : '') +
      '</figure>';
  }

  function renderExtraLinks(item) {
    return (item.extraSources || []).map(function (extra) {
      return '<a class="source-link source-link--extra" href="' + esc(extra.url) + '" target="_blank" rel="noopener noreferrer">' +
        esc(extra.label) + '<span class="arrow" aria-hidden="true">↗</span><span class="sr-only"> (새 창에서 열림)</span>' +
        '</a>';
    }).join('');
  }

  function renderSource(article) {
    var link = '';
    if (article.sourceUrl) {
      link = '<a class="source-link" href="' + esc(article.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
        '원문 기사 보기<span class="arrow" aria-hidden="true">↗</span><span class="sr-only"> (새 창에서 열림)</span>' +
        '</a>';
    }
    var links = link + renderExtraLinks(article);
    return '' +
      '<footer class="source-row">' +
        '<span class="source-name"><span class="source-tag">출처</span>' + esc(article.sourceName) + '</span>' +
        (links ? '<span class="source-links">' + links + '</span>' : '') +
      '</footer>';
  }

  function renderArticle(article, prefix) {
    var s = SECTION_STYLE[article.section] || { color: '#555', tint: '#F3F3F3' };
    var headlineId = prefix + '-headline-' + article.id;
    var body = (article.body || []).map(function (p) {
      return '<p>' + esc(p) + '</p>';
    }).join('');
    var vocab = (article.vocab || []).map(function (pair) {
      return '<li><span class="vocab-term">' + esc(pair[0]) + '</span><span class="vocab-def">' + esc(pair[1]) + '</span></li>';
    }).join('');

    var headlineInner = esc(article.headline);
    if (article.sourceUrl) {
      headlineInner = '<a class="headline-link" href="' + esc(article.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
        esc(article.headline) + '<span class="headline-arrow" aria-hidden="true">↗</span>' +
        '<span class="sr-only"> (원문 기사 새 창에서 열림)</span></a>';
    }
    var openHint = article.sourceUrl
      ? '<p class="open-hint"><span class="hint-icon" aria-hidden="true">👆</span>제목이나 그림을 누르면 <b>원문 기사</b>가 새 창에서 열려요</p>'
      : '';

    return '' +
      '<article class="article-card" style="--sec:' + s.color + ';--sec-tint:' + s.tint + '" aria-labelledby="' + esc(headlineId) + '">' +
        '<header class="article-head">' +
          '<span class="section-badge">' + esc(article.section) + '</span>' +
          '<span class="kicker">' + esc(article.kicker) + '</span>' +
        '</header>' +
        '<h2 class="headline" id="' + esc(headlineId) + '">' + headlineInner + '</h2>' +
        '<p class="subhead">' + esc(article.subhead) + '</p>' +
        openHint +
        renderArticleFigure(article) +
        '<div class="article-body">' + body + '</div>' +
        '<div class="info-grid">' +
          '<section class="info-card concept" aria-label="개념 쏙">' +
            '<h3><span class="ic" aria-hidden="true">💡</span>개념 쏙</h3>' +
            '<p>' + esc(article.concept) + '</p>' +
          '</section>' +
          '<section class="info-card think" aria-label="생각해 보기">' +
            '<h3><span class="ic" aria-hidden="true">🤔</span>생각해 보기</h3>' +
            '<p>' + esc(article.think) + '</p>' +
          '</section>' +
        '</div>' +
        '<section class="vocab" aria-label="핵심 어휘">' +
          '<h3><span class="ic" aria-hidden="true">📖</span>핵심 어휘</h3>' +
          '<ul class="vocab-list">' + vocab + '</ul>' +
        '</section>' +
        renderSource(article) +
      '</article>';
  }

  function renderQuiz(issue, prefix) {
    var quiz = issue.quiz;
    var items = quiz.items.map(function (item) {
      var answerId = prefix + '-answer-' + issue.id + '-' + item.id;
      return '' +
        '<div class="quiz-item">' +
          '<p class="quiz-label">' + esc(item.label) + '</p>' +
          '<p class="quiz-question">' + esc(item.question) + '</p>' +
          (item.hint ? '<p class="quiz-hint">' + esc(item.hint) + '</p>' : '') +
          '<div>' +
            '<button type="button" class="answer-toggle" data-answer-toggle aria-expanded="false" aria-controls="' + esc(answerId) + '">' +
              '<span class="toggle-text">정답 보기</span><span class="caret" aria-hidden="true">▼</span>' +
            '</button>' +
          '</div>' +
          '<div class="answer-panel" id="' + esc(answerId) + '" hidden>' +
            '<span class="answer-badge">정답</span>' +
            '<span class="answer-text">' + esc(item.answer) + '</span>' +
            (item.answerNote ? '<span class="answer-note">' + esc(item.answerNote) + '</span>' : '') +
          '</div>' +
        '</div>';
    }).join('');

    return '' +
      '<section class="quiz-card" aria-labelledby="' + esc(prefix + '-quiz-title-' + issue.id) + '">' +
        '<div class="quiz-head">' +
          '<span class="quiz-head-emoji" aria-hidden="true">✏️</span>' +
          '<div>' +
            '<h2 class="quiz-title" id="' + esc(prefix + '-quiz-title-' + issue.id) + '">' + esc(quiz.title) + '</h2>' +
            '<p class="quiz-intro">' + esc(quiz.intro) + '</p>' +
          '</div>' +
        '</div>' +
        items +
      '</section>';
  }

  function renderComicPanelLine(line) {
    var idx = line.indexOf(': ');
    if (idx > 0 && idx <= 8) {
      return '<p><span class="speaker">' + esc(line.slice(0, idx)) + '</span>' + esc(line.slice(idx + 2)) + '</p>';
    }
    return '<p>' + esc(line) + '</p>';
  }

  function renderComic(issue, prefix) {
    var comic = issue.comic;
    var figure;
    if (comic.placeholder || !comic.image) {
      figure = '<figure class="comic-figure">' +
        renderPlaceholder('만', '지난 호 요약', '지난 호 만화는 1~4컷 이야기로 다시 봐요.') +
        '</figure>';
    } else {
      figure = '<figure class="comic-figure">' +
        '<img src="' + esc(resolveAssetUrl(comic.image)) + '" alt="' + esc(comic.imageAlt) + '" loading="lazy" decoding="async">' +
        '</figure>';
    }

    var panels = (comic.panels || []).map(function (panel) {
      var lines = (panel.lines || []).map(renderComicPanelLine).join('');
      return '<li class="comic-panel">' +
        '<span class="panel-label">' + esc(panel.label) + '</span>' +
        '<div class="panel-lines">' + lines + '</div>' +
        '</li>';
    }).join('');

    return '' +
      '<section class="comic-card" aria-labelledby="' + esc(prefix + '-comic-title-' + issue.id) + '">' +
        '<header class="comic-head">' +
          '<span class="section-badge">' + esc(comic.title) + '</span>' +
        '</header>' +
        '<div class="idiom-row">' +
          '<h2 class="idiom" id="' + esc(prefix + '-comic-title-' + issue.id) + '">' + esc(comic.idiom) + '</h2>' +
          '<span class="idiom-hanja" lang="ko-Hani">' + esc(comic.hanja) + '</span>' +
        '</div>' +
        '<p class="idiom-meaning">' + esc(comic.meaning) + '</p>' +
        figure +
        '<ol class="comic-panels" aria-label="네 컷 대사">' + panels + '</ol>' +
      '</section>';
  }

  function renderBook(issue, prefix) {
    var book = issue.book;
    var figure;
    if (book.placeholder || !book.image) {
      figure = '<figure class="book-figure">' +
        renderPlaceholder('책', '지난 호 책 소개', '지난 호 책 소개 카드예요. 원문 표지는 넣지 않았어요.') +
        '</figure>';
    } else {
      var bookImg = '<img src="' + esc(resolveAssetUrl(book.image)) + '" alt="' + esc(book.imageAlt) + '" loading="lazy" decoding="async">';
      var bookFigSource = renderFigureSourceLink(book);
      figure = '<figure class="book-figure">' +
        renderFigureLink(book, bookImg, '원문 기사 보기') +
        (bookFigSource ? '<figcaption>' + bookFigSource + '</figcaption>' : '') +
        '</figure>';
    }
    var chips = (book.metaLines || []).map(function (line) {
      return '<li>' + esc(line) + '</li>';
    }).join('');
    var bookNameInner = esc(book.name);
    if (book.sourceUrl) {
      bookNameInner = '<a class="headline-link" href="' + esc(book.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
        esc(book.name) + '<span class="headline-arrow" aria-hidden="true">↗</span>' +
        '<span class="sr-only"> (원문 기사 새 창에서 열림)</span></a>';
    }
    var bookSource = '';
    if (book.sourceUrl) {
      bookSource = '<footer class="source-row">' +
        '<span class="source-name"><span class="source-tag">출처</span>' + esc(book.sourceName || '') + '</span>' +
        '<span class="source-links">' +
          '<a class="source-link" href="' + esc(book.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
            '원문 기사 보기<span class="arrow" aria-hidden="true">↗</span><span class="sr-only"> (새 창에서 열림)</span></a>' +
          renderExtraLinks(book) +
        '</span>' +
      '</footer>';
    }

    return '' +
      '<section class="book-card" aria-labelledby="' + esc(prefix + '-book-title-' + issue.id) + '">' +
        '<header class="book-head">' +
          '<span class="section-badge">📚 ' + esc(book.title) + '</span>' +
          '<span class="book-award">' + esc(book.badge) + '</span>' +
        '</header>' +
        figure +
        '<h2 class="book-name" id="' + esc(prefix + '-book-title-' + issue.id) + '">' + bookNameInner + '</h2>' +
        '<ul class="book-meta-chips" aria-label="책 정보">' + chips + '</ul>' +
        '<p class="book-intro">' + esc(book.intro) + '</p>' +
        bookSource +
      '</section>';
  }

  /* ---------- 카드형 홈 (목록) ---------- */

  function renderCardThumb(opts) {
    return '' +
      '<span class="card-thumb' + (opts.thumbClass ? ' ' + opts.thumbClass : '') + '"' +
        ' style="--sec:' + opts.color + ';--sec-tint:' + opts.tint + '">' +
        opts.inner +
        '<span class="card-go" aria-hidden="true">›</span>' +
      '</span>';
  }

  function renderCardImageThumb(src, alt, color, tint, extraClass) {
    return renderCardThumb({
      color: color,
      tint: tint,
      thumbClass: extraClass || '',
      inner: '<img src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async">'
    });
  }

  function renderCardPlaceholderThumb(color, tint, emoji, label) {
    return renderCardThumb({
      color: color,
      tint: tint,
      thumbClass: 'card-thumb--ph',
      inner: '<span class="ph-emoji" aria-hidden="true">' + emoji + '</span>' +
        '<span class="ph-sec">' + esc(label) + '</span>'
    });
  }

  function renderCard(issue, item, ctx) {
    var hash = buildDetailHash(issue.id, item, ctx);
    var color, tint, badge, kicker, title, line, thumb, style;

    if (item.type === 'article') {
      var a = issue.articles[item.index];
      var s = SECTION_STYLE[a.section] || { color: '#555', tint: '#F3F3F3', mark: '신', emoji: '📰' };
      color = s.color; tint = s.tint;
      badge = a.section;
      kicker = a.kicker || '';
      title = a.headline;
      line = a.subhead || '';
      if (a.placeholder || !a.image) {
        thumb = renderCardPlaceholderThumb(s.color, s.tint, s.emoji || '📰', a.section);
      } else {
        thumb = renderCardImageThumb(resolveAssetUrl(a.image), a.imageAlt, s.color, s.tint, '');
      }
    } else if (item.type === 'comic') {
      var c = issue.comic;
      color = FUN_STYLE.comic.color; tint = FUN_STYLE.comic.tint;
      badge = '사자성어 만화';
      kicker = '<span lang="ko-Hani">' + esc(c.hanja) + '</span>';
      title = c.idiom;
      line = comicShortLine(c);
      if (c.placeholder || !c.image) {
        thumb = renderCardPlaceholderThumb(FUN_STYLE.comic.color, FUN_STYLE.comic.tint, FUN_STYLE.comic.emoji, FUN_STYLE.comic.label);
      } else {
        thumb = renderCardImageThumb(resolveAssetUrl(c.image), c.imageAlt, FUN_STYLE.comic.color, FUN_STYLE.comic.tint, 'card-thumb--contain');
      }
    } else if (item.type === 'book') {
      var b = issue.book;
      color = FUN_STYLE.book.color; tint = FUN_STYLE.book.tint;
      badge = '오늘의 책';
      kicker = b.badge || '';
      title = bookShortName(b);
      line = b.meta || '';
      if (b.placeholder || !b.image) {
        thumb = renderCardPlaceholderThumb(FUN_STYLE.book.color, FUN_STYLE.book.tint, FUN_STYLE.book.emoji, FUN_STYLE.book.label);
      } else {
        thumb = renderCardImageThumb(resolveAssetUrl(b.image), b.imageAlt, FUN_STYLE.book.color, FUN_STYLE.book.tint, '');
      }
    } else {
      var q = issue.quiz;
      color = FUN_STYLE.quiz.color; tint = FUN_STYLE.quiz.tint;
      badge = '오늘의 퀴즈';
      kicker = (q.items ? q.items.length : 0) + '문제';
      title = quizCardTitle(q);
      line = quizSubLine(q);
      thumb = renderCardThumb({
        color: FUN_STYLE.quiz.color,
        tint: FUN_STYLE.quiz.tint,
        thumbClass: 'card-thumb--quiz',
        inner: '<span class="quiz-mark" aria-hidden="true">❓</span><span class="quiz-word" aria-hidden="true">QUIZ</span>'
      });
    }

    style = '--sec:' + color + ';--sec-tint:' + tint;
    return '' +
      '<a class="news-card" href="' + esc(hash) + '" style="' + style + '" data-type="' + esc(item.type) + '">' +
        thumb +
        '<span class="card-body">' +
          '<span class="card-meta">' +
            '<span class="card-badge">' + esc(badge) + '</span>' +
            (kicker ? '<span class="card-kicker">' + kicker + '</span>' : '') +
          '</span>' +
          '<span class="card-title">' + esc(title) + '</span>' +
          (line ? '<span class="card-line">' + esc(line) + '</span>' : '') +
        '</span>' +
      '</a>';
  }

  function renderIssueHome(issue, ctx) {
    var articleCards = (issue.articles || []).map(function (a, i) {
      return renderCard(issue, { type: 'article', index: i }, ctx);
    }).join('');

    var funCards = ['comic', 'book', 'quiz'].map(function (type) {
      return findItem(issue, type, null) ? renderCard(issue, { type: type }, ctx) : '';
    }).join('');

    var isArchive = ctx === 'archive';
    return '' +
      '<div class="issue issue--home" data-issue-id="' + esc(issue.id) + '">' +
        renderBanner(issue, ctx) +
        '<h2 class="home-head"><span class="hh-ic" aria-hidden="true">📰</span>' + (isArchive ? '이 호의 기사' : '오늘의 기사') +
          '<span class="hh-count">' + (issue.articles ? issue.articles.length : 0) + '개</span></h2>' +
        '<div class="card-list">' + articleCards + '</div>' +
        (funCards
          ? '<h2 class="home-head"><span class="hh-ic" aria-hidden="true">🎈</span>재미 코너<span class="hh-count">만화 · 책 · 퀴즈</span></h2>' +
            '<div class="card-list">' + funCards + '</div>'
          : '') +
      '</div>';
  }

  /* ---------- 상세 화면 ---------- */

  function itemKey(item) {
    return item.key || (item.type === 'article' ? 'article/' + item.index : item.type);
  }

  function buildDetailHash(issueId, item, ctx) {
    var key = itemKey(item);
    if (ctx === 'archive') return '#archive/' + issueId + '/' + key;
    return '#issue-' + issueId + '/' + key;
  }

  function renderDetail(issue, item, ctx) {
    var items = issueItemList(issue);
    var pos = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i].key === item.key) { pos = i; break; }
    }
    var next = items.length ? items[(pos + 1) % items.length] : null;
    var content;
    if (item.type === 'article') {
      content = renderArticle(issue.articles[item.index], 'detail');
    } else if (item.type === 'comic') {
      content = renderComic(issue, 'detail');
    } else if (item.type === 'book') {
      content = renderBook(issue, 'detail');
    } else {
      content = renderQuiz(issue, 'detail');
    }

    var isArchive = ctx === 'archive';
    var backLabel = isArchive ? '지난 호 아카이브' : '오늘의 신문';
    var listHash = isArchive ? ('#archive/' + issue.id) : '';
    var backHref = listHash || '#home';

    var nextHtml = '';
    if (next) {
      var nextHash = buildDetailHash(issue.id, next, ctx);
      var isWrap = pos === items.length - 1;
      nextHtml = '' +
        '<a class="next-link" href="' + esc(nextHash) + '" aria-label="' + esc((isWrap ? '처음 코너' : '다음 코너') + ': ' + next.title) + '">' +
          '<span class="next-text">' +
            '<span class="next-eyebrow">' + (isWrap ? '처음 코너로' : '다음 코너') + '<span class="next-arrow-inline" aria-hidden="true"> →</span></span>' +
            '<span class="next-title">' + esc(next.title) + '</span>' +
          '</span>' +
          '<span class="next-go" aria-hidden="true">→</span>' +
        '</a>';
    }

    return '' +
      '<div class="detail-view" data-issue-id="' + esc(issue.id) + '" data-detail-type="' + esc(item.type) + '">' +
        '<div class="detail-topbar">' +
          '<a class="back-pill" href="' + esc(backHref) + '" data-back-to-list>' +
            '<span class="back-arrow" aria-hidden="true">←</span>' + esc(backLabel) +
          '</a>' +
          '<span class="detail-issue-chip">' + esc(issue.label) + ' · ' + esc(issue.shortDate || issue.date) + '</span>' +
        '</div>' +
        content +
        '<nav class="detail-nav" aria-label="코너 이동">' +
          nextHtml +
          '<a class="list-link" href="' + esc(backHref) + '" data-back-to-list>' +
            '<span class="back-arrow" aria-hidden="true">←</span> 목록으로' +
          '</a>' +
        '</nav>' +
      '</div>';
  }

  /* ---------- 해시 라우팅 ---------- */

  function decodeSegment(seg) {
    try { return decodeURIComponent(seg); } catch (err) { return seg; }
  }

  function parseDetailParts(rest) {
    if (!rest || !rest.length) return null;
    if (rest[0] === 'article' && rest.length >= 2 && /^\d+$/.test(rest[1])) {
      return { type: 'article', index: parseInt(rest[1], 10), key: 'article/' + parseInt(rest[1], 10) };
    }
    if ((rest[0] === 'comic' || rest[0] === 'book' || rest[0] === 'quiz') && rest.length === 1) {
      return { type: rest[0], index: null, key: rest[0] };
    }
    return null;
  }

  /* 해시 → 화면 모델
     ''  또는 '#home'                  → 오늘의 신문 목록
     '#archive/<id>'                   → 지난 호 아카이브 목록(해당 호)
     '#issue-<id>/<type>[/<index>]'    → 오늘의 신문 상세 (예: #issue-2026-12-22/article/0)
     '#archive/<id>/<type>[/<index>]'  → 지난 호 아카이브 상세 */
  function parseRoute(hash) {
    var raw = String(hash == null ? (window.location.hash || '') : hash).replace(/^#/, '');
    var latest = latestIssue();
    var topId = latest ? latest.id : (state.issues[0] ? state.issues[0].id : null);
    var empty = { name: 'list', tab: 'today', issueId: topId, key: '' };
    if (!raw || raw === 'home' || raw === 'today') return empty;

    var parts = raw.split('/').filter(function (p) { return p !== ''; }).map(decodeSegment);

    function detailRoute(issueId, rest, forceArchive) {
      var d = parseDetailParts(rest);
      if (!d) return null;
      var issue = resolveIssue(issueId);
      if (!issue) return null;
      var item = findItem(issue, d.type, d.index);
      if (!item) return null;
      var tab = (forceArchive || !latest || issue.id !== latest.id) ? 'archive' : 'today';
      var key = tab === 'archive'
        ? '#archive/' + issue.id + '/' + item.key
        : '#issue-' + issue.id + '/' + item.key;
      return { name: 'detail', tab: tab, issueId: issue.id, item: item, key: key };
    }

    if (parts[0] === 'archive') {
      if (parts.length === 1) {
        var sel = state.archiveId && resolveIssue(state.archiveId) ? state.archiveId : topId;
        return { name: 'list', tab: 'archive', issueId: sel, key: '#archive/' + sel };
      }
      var aid = parts[1];
      if (parts.length === 2) {
        var ai = resolveIssue(aid) || latest || state.issues[0];
        return { name: 'list', tab: 'archive', issueId: ai.id, key: '#archive/' + ai.id };
      }
      var ad = detailRoute(aid, parts.slice(2), true);
      if (ad) return ad;
      var fb = resolveIssue(aid) || latest || state.issues[0];
      return { name: 'list', tab: 'archive', issueId: fb.id, key: '#archive/' + fb.id };
    }

    var m = /^issue-(.+)$/.exec(parts[0]);
    if (m) {
      var idm = detailRoute(m[1], parts.slice(1), false);
      if (idm) return idm;
    }
    return empty;
  }

  function urlForHash(hash) {
    if (!hash) return window.location.pathname;
    return window.location.pathname + hash;
  }

  function setActiveTab(name) {
    if (name !== 'today' && name !== 'archive') name = 'today';
    state.activeTab = name;
    var isToday = name === 'today';
    var viewToday = $('view-today');
    var viewArchive = $('view-archive');
    var tabToday = $('tab-today');
    var tabArchive = $('tab-archive');
    if (viewToday && viewArchive) {
      viewToday.hidden = !isToday;
      viewArchive.hidden = isToday;
    }
    if (tabToday && tabArchive) {
      tabToday.setAttribute('aria-selected', String(isToday));
      tabArchive.setAttribute('aria-selected', String(!isToday));
      tabToday.tabIndex = isToday ? 0 : -1;
      tabArchive.tabIndex = isToday ? -1 : 0;
    }
  }

  function renderSwitcher() {
    var switcher = $('archiveSwitcher');
    if (!switcher) return;
    switcher.innerHTML = state.issues.map(function (issue) {
      var pressed = issue.id === state.archiveId;
      var dots = issue.articles.map(function (a) {
        var s = SECTION_STYLE[a.section] || { color: '#999' };
        return '<i style="background:' + s.color + '"></i>';
      }).join('');
      return '<button type="button" class="issue-pick" data-issue-id="' + esc(issue.id) + '" aria-pressed="' + String(pressed) + '">' +
        '<span class="pick-label">' + esc(issue.label) + '</span>' +
        '<span class="pick-date">' + esc(issue.shortDate) + '</span>' +
        '<span class="pick-topic">' + esc(issue.tagline) + '</span>' +
        '<span class="pick-dots" aria-hidden="true">' + dots + '</span>' +
        (issue.isSummaryOnly ? '<span class="pick-badge">요약</span>' : '') +
        '</button>';
    }).join('');
  }

  function scrollTop() {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  function renderRoute(hash, opts) {
    opts = opts || {};
    if (!state.issues.length) return;

    var route = parseRoute(hash);
    state.lastRenderedHash = window.location.hash || '';

    var isArchive = route.tab === 'archive';
    setActiveTab(isArchive ? 'archive' : 'today');

    var viewArchive = $('view-archive');
    var archHead = viewArchive ? viewArchive.querySelector('.archive-head') : null;
    var switcher = $('archiveSwitcher');
    var host = isArchive ? $('archiveIssue') : $('todayIssue');
    if (!host) return;

    if (isArchive) {
      state.archiveId = route.issueId;
      if (archHead) archHead.hidden = route.name === 'detail';
      if (switcher) switcher.hidden = route.name === 'detail';
    }

    if (route.name === 'detail') {
      var issue = resolveIssue(route.issueId);
      var item = findItem(issue, route.item.type, route.item.index);
      host.innerHTML = renderDetail(issue, item, route.tab);
      document.title = item.title + ' · ' + appTitle();
    } else {
      var listIssue = isArchive ? (resolveIssue(route.issueId) || latestIssue()) : latestIssue();
      if (isArchive) {
        state.archiveId = listIssue.id;
        renderSwitcher();
      }
      host.innerHTML = renderIssueHome(listIssue, isArchive ? 'archive' : 'today');
      document.title = appTitle();
    }

    if (route.name === 'detail') {
      if (opts.scrollTop !== false) scrollTop();
    } else if (opts.restoreScroll && state.listScroll != null) {
      var y = state.listScroll;
      state.listScroll = null;
      window.scrollTo({ top: y, left: 0, behavior: 'instant' });
    } else if (opts.scrollTop) {
      scrollTop();
    }
  }

  function navigate(hash, opts) {
    opts = opts || {};
    var stateObj = { happya: hash || '', fromList: opts.fromList === true };
    try {
      if (opts.replace) {
        window.history.replaceState(stateObj, '', urlForHash(hash));
      } else {
        window.history.pushState(stateObj, '', urlForHash(hash));
      }
    } catch (err) {
      if (hash && window.location.hash !== hash) window.location.hash = hash;
    }
    state.detailFromList = opts.fromList === true;
    renderRoute(hash, {
      restoreScroll: opts.restoreScroll === true,
      scrollTop: opts.scrollTop !== false
    });
  }

  function switchTab(name, shouldFocus) {
    if (name !== 'today' && name !== 'archive') name = 'today';
    var cur = parseRoute(window.location.hash);
    if (cur.name === 'list' && cur.tab === name) {
      scrollTop();
    } else {
      var hash = '';
      if (name === 'archive') {
        var id = (state.archiveId && resolveIssue(state.archiveId)) ? state.archiveId : (latestIssue() ? latestIssue().id : '');
        hash = '#archive/' + id;
      }
      navigate(hash, { fromList: false, scrollTop: true });
    }
    if (shouldFocus) {
      var tabEl = $(name === 'archive' ? 'tab-archive' : 'tab-today');
      if (tabEl) tabEl.focus();
    }
  }

  function goBackToList() {
    if (state.detailFromList) {
      window.history.back();
      return;
    }
    /* 해시 주소로 바로 열린 상세 화면이면 현재 기록을 목록 주소로 바꾼다. */
    var hash = state.activeTab === 'archive'
      ? '#archive/' + ((state.archiveId && resolveIssue(state.archiveId)) ? state.archiveId : (latestIssue() ? latestIssue().id : ''))
      : '';
    navigate(hash, { replace: true, fromList: false, scrollTop: true });
  }

  /* ---------- 이벤트 ---------- */

  function isPlainLeftClick(event) {
    if (event.defaultPrevented) return false;
    if (typeof event.button === 'number' && event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    return true;
  }

  function bindEvents() {
    document.addEventListener('click', function (event) {
      var target = event.target;

      var tab = target.closest ? target.closest('.tab[data-tab]') : null;
      if (tab) {
        switchTab(tab.getAttribute('data-tab'), false);
        return;
      }

      var fontBtn = target.closest ? target.closest('.seg-btn[data-font]') : null;
      if (fontBtn) {
        applyFont(fontBtn.getAttribute('data-font'), true);
        return;
      }

      var answerBtn = target.closest ? target.closest('[data-answer-toggle]') : null;
      if (answerBtn) {
        var panel = document.getElementById(answerBtn.getAttribute('aria-controls'));
        var expanded = answerBtn.getAttribute('aria-expanded') === 'true';
        var next = !expanded;
        answerBtn.setAttribute('aria-expanded', String(next));
        if (panel) panel.hidden = !next;
        var label = answerBtn.querySelector('.toggle-text');
        if (label) label.textContent = next ? '정답 숨기기' : '정답 보기';
        return;
      }

      var card = target.closest ? target.closest('a.news-card') : null;
      if (card) {
        if (!isPlainLeftClick(event)) return;
        event.preventDefault();
        var href = card.getAttribute('href') || '';
        state.listScroll = window.scrollY;
        navigate(href, { fromList: true, scrollTop: true });
        return;
      }

      var backBtn = target.closest ? target.closest('[data-back-to-list]') : null;
      if (backBtn) {
        if (!isPlainLeftClick(event)) return;
        event.preventDefault();
        goBackToList();
        return;
      }

      var nextLink = target.closest ? target.closest('a.next-link') : null;
      if (nextLink) {
        if (!isPlainLeftClick(event)) return;
        event.preventDefault();
        navigate(nextLink.getAttribute('href') || '', { replace: true, fromList: state.detailFromList, scrollTop: true });
        return;
      }

      var pick = target.closest ? target.closest('.issue-pick[data-issue-id]') : null;
      if (pick) {
        var id = pick.getAttribute('data-issue-id');
        if (id && resolveIssue(id) && id !== state.archiveId) {
          state.archiveId = id;
          var h = '#archive/' + id;
          try {
            window.history.replaceState({ happya: h, fromList: false }, '', urlForHash(h));
          } catch (err) { /* 주소만 못 바꿔도 화면은 그린다. */ }
          renderRoute(h, {});
          state.listScroll = null;
          var head = document.querySelector('#view-archive .archive-head');
          if (head && head.scrollIntoView) {
            head.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
        return;
      }

      var retry = target.closest ? target.closest('[data-retry]') : null;
      if (retry) {
        loadAndRender();
        return;
      }

      var topBtn = target.closest ? target.closest('[data-back-to-top]') : null;
      if (topBtn) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    var tabbar = document.querySelector('.tabbar');
    if (tabbar) {
      tabbar.addEventListener('keydown', function (event) {
        var key = event.key;
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
        event.preventDefault();
        var nextTab = state.activeTab === 'today' ? 'archive' : 'today';
        switchTab(nextTab, true);
      });
    }

    window.addEventListener('popstate', function (event) {
      var st = event.state || {};
      state.detailFromList = st.fromList === true;
      renderRoute(window.location.hash, { restoreScroll: true });
    });

    window.addEventListener('hashchange', function () {
      /* 주소창의 해시를 손으로 바꾸는 등 popstate 없이 해시만 바뀐 경우 */
      if ((window.location.hash || '') === (state.lastRenderedHash || '')) return;
      state.detailFromList = false;
      renderRoute(window.location.hash, {});
    });
  }

  /* ---------- 데이터 불러오기 ---------- */

  function showError() {
    var host = $('todayIssue');
    if (!host) return;
    host.innerHTML = '' +
      '<div class="state-card" role="alert">' +
        '<span class="state-emoji" aria-hidden="true">📰</span>' +
        '신문을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' +
        '<br><button type="button" class="retry-btn" data-retry>다시 불러오기</button>' +
      '</div>';
  }

  /* 타임아웃이 있는 fetch (오프라인·느린 네트워크에서 5초 넘게 멈춰 있지 않도록) */
  function fetchWithTimeout(url, options, timeoutMs) {
    options = options || {};
    if (typeof window.AbortController === 'function') {
      var controller = new window.AbortController();
      var timer = window.setTimeout(function () { controller.abort(); }, timeoutMs);
      var opts = {};
      for (var key in options) {
        if (Object.prototype.hasOwnProperty.call(options, key)) opts[key] = options[key];
      }
      opts.signal = controller.signal;
      return window.fetch(url, opts).then(function (res) {
        window.clearTimeout(timer);
        return res;
      }, function (err) {
        window.clearTimeout(timer);
        throw err;
      });
    }
    /* 아주 오래된 웹뷰: AbortController 없이 타임아웃만 적용 */
    return new Promise(function (resolve, reject) {
      var settled = false;
      var fallbackTimer = window.setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error('timeout'));
      }, timeoutMs);
      window.fetch(url, options).then(function (res) {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        resolve(res);
      }, function (err) {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        reject(err);
      });
    });
  }

  /* 신문 데이터 JSON 받기: 캐시 버스팅(?_t=) + 지정한 캐시 모드 + 타임아웃 */
  function fetchIssuesJson(url, cacheMode, timeoutMs) {
    var busted = url + (url.indexOf('?') === -1 ? '?' : '&') + '_t=' + Date.now();
    return fetchWithTimeout(busted, { cache: cacheMode }, timeoutMs)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.issues) || !data.issues.length) {
          throw new Error('신문 데이터가 비어 있어요.');
        }
        return data;
      });
  }

  function applyIssuesData(data, base) {
    assetBase = base;
    state.meta = data.meta || {};
    state.issues = data.issues;
    state.archiveId = null;
    state.detailFromList = false;
    state.listScroll = null;
    state.lastRenderedHash = null;
    state.loaded = true;

    /* 처음 열린 주소 결정: 해시가 있으면 그 화면, 없고 ?view=archive 면 지난 호 아카이브 */
    var initialHash = window.location.hash || '';
    var params = new URLSearchParams(window.location.search);
    if (!initialHash && params.get('view') === 'archive') {
      var first = latestIssue() || state.issues[0];
      initialHash = '#archive/' + first.id;
    }
    var route = parseRoute(initialHash);
    var normHash = route.key || '';
    if (route.name === 'detail') normHash = route.key;

    try {
      window.history.replaceState({ happya: normHash, fromList: false }, '', urlForHash(normHash));
    } catch (err) {
      if (normHash && window.location.hash !== normHash) window.location.hash = normHash;
    }
    renderRoute(normHash, { scrollTop: route.name === 'detail' });
    if (route.name === 'detail') scrollTop();
  }

  function loadAndRender() {
    var host = $('todayIssue');
    if (host) {
      host.innerHTML = '<div class="state-card" aria-live="polite"><span class="state-emoji" aria-hidden="true">📰</span>신문을 펼치는 중이에요…</div>';
    }

    /* 1순위: GitHub Pages 의 온라인 최신 호 (no-store + 캐시 버스팅, 5초 타임아웃) */
    return fetchIssuesJson(REMOTE_DATA_URL, 'no-store', REMOTE_TIMEOUT_MS)
      .then(function (data) {
        applyIssuesData(data, REMOTE_BASE);
      })
      .catch(function (remoteErr) {
        if (window.console && console.warn) {
          console.warn('[어린이신문 뉴뉴] 온라인 최신 호를 불러오지 못해 내장 신문을 보여 줘요:', remoteErr);
        }
        /* 2순위: 오프라인·타임아웃 시 앱에 내장된 data/issues.json 으로 자동 전환 */
        return fetchIssuesJson(LOCAL_DATA_URL, 'no-cache', LOCAL_TIMEOUT_MS)
          .then(function (data) {
            applyIssuesData(data, '');
          });
      })
      .catch(function (err) {
        if (window.console && console.error) console.error('[어린이신문 뉴뉴] 데이터 오류:', err);
        showError();
      });
  }

  /* ---------- 고정 툴바 높이 (상세 화면 뒤로가기 바 위치) ---------- */

  function trackToolbarHeight() {
    var toolbar = $('toolbar');
    if (!toolbar) return;
    function update() {
      var h = toolbar.offsetHeight || 0;
      if (h > 0) document.documentElement.style.setProperty('--toolbar-h', h + 'px');
    }
    update();
    window.addEventListener('resize', update);
    window.addEventListener('load', update);
    if (typeof window.ResizeObserver === 'function') {
      try {
        new window.ResizeObserver(update).observe(toolbar);
      } catch (err) { /* 관찰자를 못 써도 resize 로 충분하다. */ }
    }
  }

  /* ---------- PWA 서비스워커 ---------- */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    // Capacitor 네이티브 앱(WebView) 안에서는 오프라인 캐시를 쓰지 않는다(앱 업데이트가 가려지지 않도록).
    var isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
    if (isNative) return;
    var secure = window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!secure) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        if (window.console && console.warn) console.warn('[어린이신문 뉴뉴] 서비스워커를 등록하지 못했어요:', err);
      });
    });
  }

  /* ---------- 시작 ---------- */

  function init() {
    applyFont(readStoredFont(), false);
    /* 카드 ↔ 상세 화면을 해시로 오갈 때 브라우저가 제멋대로 스크롤을 되돌리지 않게 맡아 둔다.
       (상세는 맨 위로, 목록 복귀는 app.js 가 보던 위치로 직접 옮긴다.) */
    if (window.history && 'scrollRestoration' in window.history) {
      try { window.history.scrollRestoration = 'manual'; } catch (err) { /* 구형 웹뷰 */ }
    }
    trackToolbarHeight();
    bindEvents();
    registerServiceWorker();
    loadAndRender();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
