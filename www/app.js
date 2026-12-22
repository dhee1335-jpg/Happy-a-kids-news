/* ==========================================================================
   해피에이 어린이신문 · app.js
   - GitHub Pages 의 최신 data/issues.json 을 먼저 불러오고, 실패하면 내장 data/issues.json 으로
     넘어가 오늘의 신문 / 지난 호 아카이브를 그린다.
   - 탭 전환 · 퀴즈 정답 토글 · 글자 크기(보통/크게, localStorage 저장)를 처리한다.
   ========================================================================== */
(function () {
  'use strict';

  var SECTION_STYLE = {
    '과학': { color: '#0E7C86', tint: '#E2F4F5', mark: '과' },
    '문화': { color: '#C2185B', tint: '#FCE4EC', mark: '문' },
    '사회': { color: '#2E7D32', tint: '#E8F5E9', mark: '사' },
    '경제': { color: '#1F4E9C', tint: '#E3ECFA', mark: '경' }
  };

  var FONT_STORAGE_KEY = 'happya.kidsnews.fontSize';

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
    archiveRendered: false
  };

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

  /* ---------- 렌더링 조각 ---------- */

  function renderBanner(issue) {
    var indexItems = issue.articles.map(function (a) {
      var s = SECTION_STYLE[a.section] || { color: '#888' };
      return '<li style="--sec:' + s.color + '"><span class="dot" aria-hidden="true"></span>' + esc(a.section) + '</li>';
    }).join('');

    return '' +
      '<header class="issue-banner">' +
        '<div class="issue-banner-row">' +
          '<span class="issue-no">' + esc(issue.label) + '</span>' +
          '<span class="issue-date">' + esc(issue.date) + '</span>' +
          (issue.isSummaryOnly ? '<span class="summary-chip">지난 호 요약</span>' : '') +
        '</div>' +
        '<p class="issue-tagline">' + esc(issue.tagline) + '</p>' +
        '<ul class="issue-index" aria-label="이 호의 기사 분야">' + indexItems + '</ul>' +
      '</header>';
  }

  function renderPlaceholder(mark, label, caption) {
    return '' +
      '<div class="placeholder-art" role="img" aria-label="' + esc(caption) + '">' +
        '<span class="ph-mark" aria-hidden="true">' + esc(mark || '신') + '</span>' +
        '<span class="ph-text">' + esc(label) + '</span>' +
      '</div>' +
      '<figcaption><span class="caption-text">' + esc(caption) + '</span></figcaption>';
  }

  /* 사진 캡션 아래 작은 출처·라이선스 표기: 사진: {작가/기관} ({라이선스}) / 블록게임풍 일러스트는 그림: ... */
  function renderPhotoCredit(item) {
    if (!item || !item.imageCredit) return '';
    var isIllust = /^AI/.test(item.imageCredit);
    var html = '<span class="credit">' + (isIllust ? '그림: ' : '사진: ');
    if (item.imageSourceUrl) {
      html += '<a href="' + esc(item.imageSourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(item.imageCredit) + '</a>';
    } else {
      html += esc(item.imageCredit);
    }
    if (item.imageLicense) {
      html += ' (';
      if (item.imageLicenseUrl) {
        html += '<a href="' + esc(item.imageLicenseUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(item.imageLicense) + '</a>';
      } else {
        html += esc(item.imageLicense);
      }
      html += ')';
    }
    html += '</span>';
    return html;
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
    return '' +
      '<figure class="article-figure">' +
        renderFigureLink(article, img, '원문 기사 보기') +
        '<figcaption>' +
          '<span class="caption-text">' + esc(article.imageAlt) + '</span>' +
          renderPhotoCredit(article) +
          renderFigureSourceLink(article) +
        '</figcaption>' +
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
        '<figcaption>' + esc(comic.imageCredit) + '</figcaption>' +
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
      figure = '<figure class="book-figure">' +
        renderFigureLink(book, bookImg, '원문 기사 보기') +
        '<figcaption>' +
          '<span class="caption-text">' + esc(book.imageAlt) + '</span>' +
          renderPhotoCredit(book) +
          renderFigureSourceLink(book) +
        '</figcaption>' +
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

  function renderIssue(issue, prefix) {
    return '<div class="issue" data-issue-id="' + esc(issue.id) + '">' +
      renderBanner(issue) +
      issue.articles.map(function (a) { return renderArticle(a, prefix); }).join('') +
      renderQuiz(issue, prefix) +
      renderComic(issue, prefix) +
      renderBook(issue, prefix) +
      '</div>';
  }

  /* ---------- 아카이브 ---------- */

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
        '<span class="pick-dots" aria-hidden="true">' + dots + '</span>' +
        (issue.isSummaryOnly ? '<span class="pick-badge">요약</span>' : '') +
        '</button>';
    }).join('');
  }

  function renderArchive() {
    renderSwitcher();
    var issue = state.issues.filter(function (i) { return i.id === state.archiveId; })[0] || state.issues[0];
    var host = $('archiveIssue');
    if (host && issue) {
      host.innerHTML = renderIssue(issue, 'archive');
    }
  }

  /* ---------- 탭 ---------- */

  function selectTab(name, shouldFocus, shouldScroll) {
    if (name !== 'today' && name !== 'archive') name = 'today';
    state.activeTab = name;
    var isToday = name === 'today';
    var viewToday = $('view-today');
    var viewArchive = $('view-archive');
    var tabToday = $('tab-today');
    var tabArchive = $('tab-archive');
    if (!viewToday || !viewArchive || !tabToday || !tabArchive) return;

    viewToday.hidden = !isToday;
    viewArchive.hidden = isToday;
    tabToday.setAttribute('aria-selected', String(isToday));
    tabArchive.setAttribute('aria-selected', String(!isToday));
    tabToday.tabIndex = isToday ? 0 : -1;
    tabArchive.tabIndex = isToday ? -1 : 0;

    if (!isToday && !state.archiveRendered && state.issues.length) {
      state.archiveId = state.issues[0].id;
      renderArchive();
      state.archiveRendered = true;
    }
    if (shouldFocus) {
      (isToday ? tabToday : tabArchive).focus();
    }
    if (shouldScroll !== false) {
      // 탭을 바꾸면 맨 위로 바로 이동한다(부드러운 스크롤 애니메이션 도중 다른 탭이 비쳐 보이지 않도록).
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }

  /* ---------- 이벤트 ---------- */

  function bindEvents() {
    document.addEventListener('click', function (event) {
      var target = event.target;

      var tab = target.closest ? target.closest('.tab[data-tab]') : null;
      if (tab) {
        selectTab(tab.getAttribute('data-tab'), false, true);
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

      var pick = target.closest ? target.closest('.issue-pick[data-issue-id]') : null;
      if (pick) {
        var id = pick.getAttribute('data-issue-id');
        if (id && id !== state.archiveId) {
          state.archiveId = id;
          renderArchive();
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
        var next = state.activeTab === 'today' ? 'archive' : 'today';
        selectTab(next, true, true);
      });
    }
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
    state.archiveRendered = false;

    var host = $('todayIssue');
    var latest = state.issues.filter(function (i) { return i.id === state.meta.latestIssueId; })[0] || state.issues[0];
    if (host) host.innerHTML = renderIssue(latest, 'today');

    var params = new URLSearchParams(window.location.search);
    var wantsArchive = params.get('view') === 'archive' || window.location.hash === '#archive';
    selectTab(wantsArchive ? 'archive' : 'today', false, false);

    var archiveIssueHost = $('archiveIssue');
    if (archiveIssueHost && !wantsArchive) {
      archiveIssueHost.innerHTML = '';
    }
    if (!wantsArchive) {
      state.archiveRendered = false;
      state.archiveId = null;
    }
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
          console.warn('[해피에이 어린이신문] 온라인 최신 호를 불러오지 못해 내장 신문을 보여 줘요:', remoteErr);
        }
        /* 2순위: 오프라인·타임아웃 시 앱에 내장된 data/issues.json 으로 자동 전환 */
        return fetchIssuesJson(LOCAL_DATA_URL, 'no-cache', LOCAL_TIMEOUT_MS)
          .then(function (data) {
            applyIssuesData(data, '');
          });
      })
      .catch(function (err) {
        if (window.console && console.error) console.error('[해피에이 어린이신문] 데이터 오류:', err);
        showError();
      });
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
        if (window.console && console.warn) console.warn('[해피에이 어린이신문] 서비스워커를 등록하지 못했어요:', err);
      });
    });
  }

  /* ---------- 시작 ---------- */

  function init() {
    applyFont(readStoredFont(), false);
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
