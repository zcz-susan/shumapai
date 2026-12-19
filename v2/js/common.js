/* ==========================================================================
   v2/js/common.js —— 新版全站公共脚本
   --------------------------------------------------------------------------
   负责：通用工具函数、文章卡片渲染、正文 Markdown 解析、导航折叠、
        滚动渐入、图片淡入、返回顶部等基础能力。
   第一版刻意不包含：点赞、评论、投稿、登录、Supabase 云端调用（旧版仍保留在根目录）。
   依赖：data.js（须在本文件之前引入，提供 SITE / CATEGORIES / ARTICLES）。
   ========================================================================== */

/* 尽早给 html 打 js 标记：滚动渐入等增强样式只在 html.js 下生效，
   脚本被禁用或加载失败时 CSS 不会隐藏任何内容 */
document.documentElement.classList.add('js');

/* ------------------------- 一、通用小工具函数 ------------------------- */

/* 按 id 取元素，写起来短一点 */
function $(id) { return document.getElementById(id); }

/* HTML 特殊字符转义，防止标题/摘要里的 < > & 破坏页面 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* 行内格式：**加粗** 与 [文字](链接)。在 escapeHtml 之后调用，避免注入 */
function inlineFormat(s) {
  return String(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/* '2026-09-05' → '2026.09.05'：卡片用短格式，等宽数字更整齐 */
function formatDateShort(d) {
  var parts = String(d).split('-');
  if (parts.length === 3) return parts.join('.');
  return formatDate(d);
}

/* '2026-09-05' → '2026年9月5日' */
function formatDate(d) {
  var parts = String(d).split('-');
  if (parts.length === 3) return parts[0] + '年' + Number(parts[1]) + '月' + Number(parts[2]) + '日';
  if (parts.length === 2) return parts[0] + '年' + Number(parts[1]) + '月';
  return d;
}

/* 简易防抖：搜索框连续打字时只在停下 250ms 后执行一次 */
function debounce(fn, wait) {
  var timer = null;
  return function () {
    var args = arguments, ctx = this;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(ctx, args); }, wait || 250);
  };
}

/* 图片加载失败的兜底占位（离线或图床不可用时显示，避免裂图）。
   配色用新版冷灰底，不出现彩色投影 */
function imgFallback(label) {
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">'
    + '<rect width="100%" height="100%" fill="#e7e7e3"/>'
    + '<text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" '
    + 'font-family="sans-serif" font-size="28" fill="#9a9a9e">'
    + (label || '图片') + '</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* 按 id 取文章 */
function getArticleById(id) {
  return ARTICLES.filter(function (a) { return a.id === Number(id); })[0] || null;
}

/* 文章按发布时间倒序（新的在前），列表页共用 */
function articlesSortedByDate() {
  return ARTICLES.slice().sort(function (a, b) {
    return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0);
  });
}

/* 取某篇的相关推荐：同分类优先，其次按时间就近，最多 n 篇，排除自身 */
function getRelated(article, n) {
  n = n || 3;
  var same = ARTICLES.filter(function (a) {
    return a.id !== article.id && a.category === article.category;
  });
  var rest = ARTICLES.filter(function (a) {
    return a.id !== article.id && a.category !== article.category;
  });
  var byDate = function (x, y) { return x.date < y.date ? 1 : -1; };
  return same.sort(byDate).concat(rest.sort(byDate)).slice(0, n);
}

/* 读取 URL 查询参数 */
function queryParam(name) {
  return new URLSearchParams(location.search).get(name) || '';
}

/* ------------------------- 二、文章卡片渲染 ------------------------- */
/* 首页 / 列表 / 相关推荐共用同一套卡片结构，改这里全站生效。
   第一版不显示点赞数、评论数、来源、社交热议，只保留封面/分类/标题/摘要/日期。 */
function articleCardHtml(a) {
  return ''
    + '<article class="card" data-href="article.html?id=' + a.id + '">'
    +   '<a class="card-cover" href="article.html?id=' + a.id + '" aria-label="' + escapeHtml(a.title) + '">'
    +     '<img src="' + a.cover + '" alt="' + escapeHtml(a.title) + '" loading="lazy" '
    +       'onerror="this.onerror=null;this.src=imgFallback(\'文章配图\')">'
    +   '</a>'
    +   '<div class="card-body">'
    +     '<a class="card-cat" href="articles.html?category=' + encodeURIComponent(a.category) + '">' + escapeHtml(a.category) + '</a>'
    +     '<h3 class="card-title"><a href="article.html?id=' + a.id + '">' + escapeHtml(a.title) + '</a></h3>'
    +     '<p class="card-excerpt">' + escapeHtml(a.excerpt) + '</p>'
    +     '<div class="card-meta"><time>' + formatDateShort(a.date) + '</time></div>'
    +   '</div>'
    + '</article>';
}

/* ----------------------- 三、正文 Markdown 解析 ----------------------- */
/* 支持：## 小标题 / 空行分段 / ![说明](图片) / > 引用 / - 无序列表 / **加粗** */
function renderArticleContent(raw) {
  return raw.split(/\n{2,}/).map(function (block) {
    var text = block.trim();
    if (!text) return '';

    if (text.indexOf('## ') === 0) {
      return '<h2>' + inlineFormat(escapeHtml(text.slice(3).trim())) + '</h2>';
    }

    var imgMatch = text.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      return '<figure>'
        + '<img src="' + imgMatch[2] + '" alt="' + escapeHtml(imgMatch[1]) + '" loading="lazy" '
        +   'onerror="this.onerror=null;this.src=imgFallback(\'正文配图\')">'
        + '<figcaption>' + inlineFormat(escapeHtml(imgMatch[1])) + '</figcaption>'
        + '</figure>';
    }

    if (text.indexOf('> ') === 0) {
      return '<blockquote>' + inlineFormat(escapeHtml(text.slice(2).trim())) + '</blockquote>';
    }

    var lines = text.split('\n');
    if (lines.length > 0 && lines.every(function (l) { return /^\s*-\s+/.test(l); })) {
      return '<ul>' + lines.map(function (l) {
        return '<li>' + inlineFormat(escapeHtml(l.trim().replace(/^-\s+/, ''))) + '</li>';
      }).join('') + '</ul>';
    }

    return '<p>' + inlineFormat(escapeHtml(text)) + '</p>';
  }).join('');
}

/* ------------------------- 四、增强动效（页面渲染后调用） ------------------------- */
/* 各页面在把动态内容塞进 DOM 之后调用 afterRender()，保证新插入的卡片/图片也能被处理 */
function afterRender() {
  initRevealOnScroll();
  initImgFade();
  autoSpaceText(document.body);
}

/* 滚动渐入：给 .card 与 section 直接子元素加 .reveal-in，进入视口后补 .is-visible。
   不支持 IntersectionObserver 时直接 return，内容始终可见（CSS 只在 html.js 下隐藏） */
function initRevealOnScroll() {
  if (typeof IntersectionObserver !== 'function') return;
  var targets = document.querySelectorAll('.card, .reveal');
  if (!targets.length) return;
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  targets.forEach(function (el, i) {
    el.classList.add('reveal-in');
    el.style.transitionDelay = Math.min(i * 50, 280) + 'ms';
    observer.observe(el);
  });
}

/* 图片加载淡入：加载完成补 .is-loaded；MutationObserver 兜底动态插入的图片 */
function markImgLoaded(img) {
  if (img.complete && img.naturalWidth > 0) { img.classList.add('is-loaded'); return; }
  img.addEventListener('load', function () { img.classList.add('is-loaded'); }, { once: true });
  img.addEventListener('error', function () { img.classList.add('is-loaded'); }, { once: true });
}
function initImgFade() {
  document.querySelectorAll('img').forEach(markImgLoaded);
  if (typeof MutationObserver !== 'function') return;
  new MutationObserver(function (records) {
    records.forEach(function (r) {
      r.addedNodes.forEach(function (node) {
        if (node.nodeType !== 1) return;
        if (node.tagName === 'IMG') markImgLoaded(node);
        else if (node.querySelectorAll) node.querySelectorAll('img').forEach(markImgLoaded);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
}

/* 中英文自动间距：中西文相邻插窄空格，混排更透气（幂等，跳过 code/pre/输入控件） */
function autoSpaceText(root) {
  var reCjkFirst = /([一-龥])([A-Za-z0-9@#$%&])/g;
  var reCjkLast = /([A-Za-z0-9%])([一-龥])/g;
  var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(function (n) {
    var p = n.parentNode;
    if (!p || p.closest('code, pre, script, style, textarea, input')) return;
    var t = n.nodeValue;
    var next = t.replace(reCjkFirst, '$1 $2').replace(reCjkLast, '$1 $2');
    if (next !== t) n.nodeValue = next;
  });
}

/* ------------------------- 五、导航与全局交互（DOMContentLoaded 自启） ------------------------- */

/* 导航栏滚动加深：顶部通透，滚动后加底色与细投影 */
function initHeaderScroll() {
  var header = document.querySelector('.site-header');
  if (!header) return;
  var ticking = false;
  function update() {
    header.classList.toggle('scrolled', window.scrollY > 8);
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
}

/* 手机端折叠菜单 */
function initNavToggle() {
  var btn = $('navToggle');
  var menu = $('navMenu');
  if (!btn || !menu) return;
  btn.addEventListener('click', function () {
    var open = menu.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? '收起菜单' : '打开菜单');
  });
  menu.addEventListener('click', function (e) {
    if (e.target.closest('a')) { menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menu.classList.contains('open')) {
      menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); btn.focus();
    }
  });
}

/* 整卡可点击：点带 data-href 的卡片任意位置跳转（点到内部链接/按钮不拦截） */
function initCardClick() {
  document.addEventListener('click', function (e) {
    if (e.target.closest('a, button, input, textarea, select')) return;
    var card = e.target.closest('[data-href]');
    if (card) location.href = card.getAttribute('data-href');
  });
}

/* 返回顶部按钮 */
function initToTop() {
  var btn = document.createElement('button');
  btn.className = 'to-top';
  btn.type = 'button';
  btn.setAttribute('aria-label', '返回顶部');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  document.body.appendChild(btn);
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      btn.classList.toggle('show', window.scrollY > window.innerHeight);
      ticking = false;
    });
  }, { passive: true });
  btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
}

/* 高亮当前页导航项：根据 pathname 给对应 .nav-link 加 .active */
function initNavActive() {
  var page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-link').forEach(function (a) {
    var href = a.getAttribute('href') || '';
    if (href === page || (page === '' && href === 'index.html')) a.classList.add('active');
  });
}

document.addEventListener('DOMContentLoaded', function () {
  initHeaderScroll();
  initNavToggle();
  initNavActive();
  initCardClick();
  initToTop();
  /* 各页面的渲染脚本也在 DOMContentLoaded 执行，会在动态内容插入后调用 afterRender() */
});
