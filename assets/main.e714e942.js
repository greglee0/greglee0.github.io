/* ==========================================================
   Greglee Blog 前端脚本
   所有文字来自 window.BLOG_CONFIG.i18n（由主题语言文件生成）
   ========================================================== */
(() => {
  'use strict';

  const CONFIG = window.BLOG_CONFIG || {};
  const FEATURES = CONFIG.features || {};
  const STORE_KEY = 'blog-settings';
  const root = document.documentElement;
  let restoreFocus = null;
  let lockedScrollY = 0;
  let activeOverlay = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  /**
   * 读取前端文案并替换 {name} 占位符。
   * @param {string} key 语言 key（不含 js_ 前缀）
   * @param {object} [vars] 占位符变量
   * @returns {string} 文案
   */
  const t = (key, vars = {}) => String((CONFIG.i18n || {})[`js_${key}`] || key)
    .replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

  /**
   * 读写访客的个性化设置（localStorage），读写失败时静默降级。
   */
  const settings = {
    get() {
      try {
        const value = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      } catch { return {}; }
    },
    set(patch) {
      const next = { ...settings.get(), ...patch };
      try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* 存储不可用时忽略 */ }
      return next;
    },
    clear() {
      try { localStorage.removeItem(STORE_KEY); } catch { /* 忽略 */ }
    },
  };

  /**
   * 显示右上角提示消息。
   * @param {string} text 提示文字
   * @param {{action?: string, onAction?: Function, duration?: number}} [opt] 操作按钮与持续时间
   */
  function toast(text, opt = {}) {
    const wrap = $('#toast-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast';
    const message = document.createElement('span');
    message.className = 'toast-text';
    message.textContent = text;
    el.appendChild(message);
    if (opt.action) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = opt.action;
      btn.addEventListener('click', () => { opt.onAction && opt.onAction(); remove(); });
      el.appendChild(btn);
    }
    function remove() {
      el.classList.add('leave');
      setTimeout(() => el.remove(), 300);
    }
    wrap.appendChild(el);
    setTimeout(remove, opt.duration || 3000);
  }

  /**
   * 复制文本到剪贴板，兼容不支持 Clipboard API 的环境。
   * @param {string} text 要复制的文本
   * @returns {Promise<boolean>} 是否成功
   */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    }
  }

  /* ---------------- 主题：深浅色 / 主题色 / 字号 / 布局 ---------------- */

  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  /**
   * 根据当前设置应用配色模式、主题色、字号、侧栏位置与动画开关。
   */
  function applySettings() {
    const s = settings.get();
    const appearance = CONFIG.appearance || {};
    const mode = s.mode || appearance.mode || 'auto';
    const dark = mode === 'dark' || (mode === 'auto' && darkQuery.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.setProperty('--primary', s.primary || appearance.primary);
    root.style.setProperty('--font-size', `${s.fontSize || appearance.fontSize || 16}px`);
    root.dataset.layout = s.layout || appearance.layout || 'right';
    root.dataset.style = s.style || appearance.style || 'default';
    if (s.effects === 'off') root.dataset.effects = 'off';
    else delete root.dataset.effects;
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = s.primary || appearance.primary;
    syncMusic();
    syncSettingsPanel();
    document.dispatchEvent(new CustomEvent('blog:theme', { detail: { dark } }));
  }

  /** 快捷切换深浅色（覆盖跟随系统） */
  function toggleDark() {
    const dark = root.dataset.theme !== 'dark';
    settings.set({ mode: dark ? 'dark' : 'light' });
    applySettings();
    toast(dark ? t('dark_on') : t('light_on'), { duration: 1500 });
  }

  /** 将当前设置同步到设置面板的控件状态 */
  function syncSettingsPanel() {
    const panel = $('#settings-modal');
    if (!panel) return;
    const s = settings.get();
    const appearance = CONFIG.appearance || {};
    const values = {
      mode: s.mode || appearance.mode || 'auto',
      layout: s.layout || appearance.layout || 'right',
      effects: s.effects || 'on',
      style: s.style || appearance.style || 'default',
      music: musicEnabled() ? 'on' : 'off',
    };
    $$('.segmented', panel).forEach((group) => {
      $$('button', group).forEach((b) => b.classList.toggle('active', b.dataset.value === values[group.dataset.setting]));
    });
    const primary = (s.primary || appearance.primary || '').toLowerCase();
    $$('.swatch[data-color]', panel).forEach((b) => b.classList.toggle('active', b.dataset.color.toLowerCase() === primary));
    const size = s.fontSize || appearance.fontSize || 16;
    $('#font-size', panel).value = size;
    $('#font-size-value', panel).textContent = `${size}px`;
    $('#custom-color', panel).value = /^#[0-9a-f]{6}$/i.test(primary) ? primary : '#49b1f5';
  }

  /** 绑定设置面板中的交互 */
  function initSettingsPanel() {
    const panel = $('#settings-modal');
    if (!panel) return;
    panel.addEventListener('click', (e) => {
      const seg = e.target.closest('.segmented button');
      if (seg) {
        const key = seg.parentElement.dataset.setting;
        if (key === 'music') { setMusic(seg.dataset.value === 'on'); return; }
        settings.set({ [key]: seg.dataset.value });
        applySettings();
        return;
      }
      const swatch = e.target.closest('.swatch[data-color]');
      if (swatch) {
        settings.set({ primary: swatch.dataset.color });
        applySettings();
      }
    });
    $('#custom-color', panel).addEventListener('input', (e) => {
      settings.set({ primary: e.target.value });
      applySettings();
    });
    $('#font-size', panel).addEventListener('input', (e) => {
      settings.set({ fontSize: Number(e.target.value) });
      applySettings();
    });
    darkQuery.addEventListener('change', applySettings);
  }

  /* ---------------- 弹窗 ---------------- */

  /** 更新弹窗高度，跟随移动设备地址栏与软键盘改变后的可视区域。 */
  function updateViewport() {
    const viewport = window.visualViewport;
    root.style.setProperty('--viewport-top', (viewport ? viewport.offsetTop : 0) + 'px');
    root.style.setProperty('--viewport-height', (viewport ? viewport.height : window.innerHeight) + 'px');
  }

  /** 锁住背景页面，并保留打开浮层前的滚动位置。 */
  function lockPage() {
    if (document.body.classList.contains('overlay-open')) return;
    lockedScrollY = window.scrollY;
    root.classList.add('overlay-open');
    document.body.classList.add('overlay-open');
    document.body.style.top = -lockedScrollY + 'px';
  }

  /** 恢复浮层打开前的页面滚动位置。 */
  function unlockPage() {
    if (!document.body.classList.contains('overlay-open')) return;
    document.body.classList.remove('overlay-open');
    root.classList.remove('overlay-open');
    document.body.style.removeProperty('top');
    const previousScrollBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, lockedScrollY);
    root.style.scrollBehavior = previousScrollBehavior;
  }

  /** 打开弹窗或导航抽屉，统一处理焦点、滚动锁与无障碍状态。 */
  function openOverlay(container) {
    if (!container) return;
    if (activeOverlay && activeOverlay !== container) closeAll();
    if (!activeOverlay) restoreFocus = document.activeElement;
    activeOverlay = container;
    updateViewport();
    if (container.id === 'drawer') {
      container.inert = false;
      container.setAttribute('aria-hidden', 'false');
      container.classList.add('open');
      $('#drawer-toggle')?.setAttribute('aria-expanded', 'true');
      document.body.classList.add('drawer-open');
    } else container.hidden = false;
    lockPage();
    const focusable = container.querySelector('input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
    container.tabIndex = -1;
    setTimeout(() => {
      if (activeOverlay === container) (focusable || container).focus({ preventScroll: true });
    }, 0);
  }

  /** 关闭打开中的弹窗或抽屉，恢复背景滚动和原焦点。 */
  function closeAll() {
    const hadOverlay = Boolean(activeOverlay);
    $$('.modal').forEach((modal) => { modal.hidden = true; });
    const drawer = $('#drawer');
    if (drawer) {
      drawer.classList.remove('open');
      drawer.setAttribute('aria-hidden', 'true');
      drawer.inert = true;
    }
    $('#drawer-toggle')?.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('drawer-open');
    const lightbox = $('#lightbox');
    if (lightbox) lightbox.hidden = true;
    activeOverlay = null;
    if (hadOverlay) {
      unlockPage();
      if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus({ preventScroll: true });
    }
    restoreFocus = null;
  }

  /** 打开指定弹窗。 */
  function openModal(modal) {
    openOverlay(modal);
  }

  /* ---------------- 导航与滚动 ---------------- */

  /** 滚动时：导航栏变实色 / 向下滚动隐藏、阅读进度、回到顶部按钮、目录高亮 */
  function initScroll() {
    const nav = $('#site-nav');
    const banner = $('#banner');
    const bar = $('#progress-bar');
    const rightside = $('#rightside');
    const percentEl = $('.to-top-percent');
    const tocPercent = $('.toc-percent');
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      if (activeOverlay) { ticking = false; return; }
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const percent = max > 0 ? Math.min(100, Math.round((y / max) * 100)) : 0;
      const threshold = banner ? banner.offsetHeight - 60 : 0;
      nav.classList.toggle('solid', y > Math.max(10, threshold));
      nav.classList.toggle('hide', y > lastY && y > 400 && !document.querySelector('.has-children:hover'));
      if (bar && FEATURES.reading_progress !== false) bar.style.width = `${percent}%`;
      if (rightside) rightside.classList.toggle('show', y > 200);
      if (percentEl) percentEl.textContent = percent;
      if (tocPercent) tocPercent.textContent = `${percent}%`;
      updateToc();
      lastY = y;
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  let tocLinks = [];
  let headings = [];
  /** 初始化目录：收集标题与目录链接的对应关系 */
  function initToc() {
    tocLinks = $$('#toc-widget .toc a');
    if (!tocLinks.length) tocLinks = $$('#toc-modal .toc a');
    headings = tocLinks.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean);
  }

  /** 高亮当前阅读位置所在的目录项，并让其滚动到目录可视区 */
  function updateToc() {
    if (!headings.length) return;
    const offset = 90;
    let current = 0;
    headings.forEach((h, i) => { if (h.getBoundingClientRect().top - offset <= 0) current = i; });
    tocLinks.forEach((a, i) => a.parentElement.classList.toggle('active', i === current));
    $$('#toc-modal .toc a').forEach((a, i) => a.parentElement.classList.toggle('active', i === current));
    const active = tocLinks[current];
    const box = $('#toc-widget .toc');
    if (active && box) {
      const top = active.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 2;
    }
  }

  /* ---------------- 横幅 ---------------- */

  /** 设置首页副标题，并为未指定封面的横幅加载 Bing 壁纸。 */
  async function initBanner() {
    const banner = $('#banner');
    if (!banner) return;
    if (banner.dataset.bingBackground === 'true') initBing(banner);
    if (banner.dataset.home !== 'true') return;
    const el = $('#subtitle');
    if (!el) return;
    const texts = [el.dataset.text];
    if (CONFIG.banner.hitokoto) {
      try {
        const res = await fetch('https://v1.hitokoto.cn/?encode=json', { cache: 'no-store' });
        const data = await res.json();
        if (data && data.hitokoto) texts.push(data.hitokoto);
      } catch { /* 网络失败时只显示站点副标题 */ }
    }
    if (!CONFIG.banner.typewriter || root.dataset.effects === 'off' || reducedMotion.matches) {
      el.textContent = texts[texts.length - 1];
      return;
    }
    typewriter(el, texts);
  }

  /**
   * 首屏由 HTML 输出；交互时读取索引，切换和当日选择使用同一组 picture 候选。
   * @param {HTMLElement} banner 横幅
   */
  function initBing(banner) {
    const cfg = CONFIG.banner?.bing || {};
    let picture = $('.banner-picture', banner);
    if (!cfg.enable || !cfg.api || !picture) return;
    const bar = $('#bing-bar');
    let current = JSON.parse(picture.dataset.bingImage);
    let list;
    let pending;
    let sequence = 0;
    let candidate;
    const prev = bar && $('[data-bing="prev"]', bar);
    const next = bar && $('[data-bing="next"]', bar);
    const isZh = document.documentElement.lang.startsWith('zh');
    /** 校验远端索引，只保留安全的 Bing 图片和来源链接。 */
    const clean = (raw) => {
      if (!raw || typeof raw.base !== 'string' || !raw.base.startsWith('https://www.bing.com/th?id=')) return null;
      if (typeof raw.title !== 'string' || !raw.title.trim() || typeof raw.copyright !== 'string' || !raw.copyright.trim()) return null;
      try {
        const base = new URL(raw.base);
        const link = new URL(raw.link);
        if (base.origin !== 'https://www.bing.com' || base.pathname !== '/th' || !/^OHR\.[\w.-]+$/.test(base.searchParams.get('id') || '') || [...base.searchParams.keys()].length !== 1 || base.hash) return null;
        if (link.protocol !== 'https:' || !link.hostname || link.username || link.password) return null;
        return { base: base.href, title: raw.title.trim(), copyright: raw.copyright.trim(), link: link.href };
      } catch { return null; }
    };
    /** 列表加载完后同步边界状态，失败时保留当前图片和重试入口。 */
    const updateButtons = () => {
      if (!bar || !list) return;
      const index = list.findIndex((item) => item.base === current.base);
      prev.disabled = index <= 0;
      next.disabled = index >= list.length - 1;
    };
    /** 首次交互才请求列表并合并请求，保留不在新索引里的当日选择。 */
    const loadList = () => {
      if (list) return Promise.resolve(list);
      if (!pending) pending = fetch(cfg.api).then((response) => response.ok ? response.json() : null).then((data) => {
        const images = data?.version === 1 && Array.isArray(data.images) ? data.images.map(clean).filter(Boolean) : [];
        if (!images.length) return null;
        list = images.some((item) => item.base === current.base) ? images : [current, ...images];
        updateButtons();
        return list;
      }).catch(() => null).finally(() => { pending = null; });
      return pending;
    };
    /** 仅保存主动选择的单张图片，不再缓存列表、TTL 或默认选择。 */
    const savePick = () => {
      const date = new Date();
      const day = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
      try { localStorage.setItem('blog-bing-choice', JSON.stringify({ day, image: current })); } catch { /* 忽略存储不可用 */ }
    };
    /** 由 picture 选择尺寸；加载成功后淡入，失败则显示渐变。 */
    const show = (item) => {
      const request = ++sequence;
      if (candidate) candidate.remove();
      const replacement = picture.cloneNode(true);
      replacement.hidden = false;
      replacement.classList.add('is-changing');
      replacement.dataset.bingImage = JSON.stringify(item);
      replacement.querySelectorAll('source').forEach((source) => { source.srcset = item.base + '_' + source.dataset.bingSize + '.jpg'; });
      const img = $('img', replacement);
      img.src = item.base + '_1920x1080.jpg';
      img.onload = () => {
        if (request !== sequence) return;
        const previous = picture;
        const animate = !reducedMotion.matches && root.dataset.effects !== 'off';
        current = item;
        picture = replacement;
        candidate = null;
        if (bar) {
          const link = $('.bing-link', bar);
          link.href = item.link;
          link.title = item.copyright;
          $('.bing-title', bar).textContent = isZh ? item.title : item.copyright;
          bar.hidden = false;
        }
        updateButtons();
        savePick();
        if (animate) {
          requestAnimationFrame(() => replacement.classList.remove('is-changing'));
          setTimeout(() => previous.remove(), 550);
        } else {
          replacement.classList.remove('is-changing');
          previous.remove();
        }
      };
      img.onerror = () => {
        if (request !== sequence) return;
        replacement.remove();
        candidate = null;
        picture.hidden = true;
        if (bar) bar.hidden = true;
      };
      candidate = replacement;
      picture.after(replacement);
    };
    /** 等待列表后切换，连点时只处理最后一次意图。 */
    const move = async (step) => {
      const request = ++sequence;
      const images = await loadList();
      if (!images || request !== sequence) return;
      const index = images.findIndex((item) => item.base === current.base);
      const item = images[index + step];
      if (item) show(item);
    };
    if (bar) {
      bar.addEventListener('pointerenter', loadList, { once: true });
      bar.addEventListener('focusin', loadList, { once: true });
      prev.addEventListener('click', () => move(-1));
      next.addEventListener('click', () => move(1));
    }
  }

  /**
   * 打字机效果：依次打出并删除多段文字，最后一段停留。
   * @param {HTMLElement} el 目标元素
   * @param {string[]} texts 文本列表
   */
  function typewriter(el, texts) {
    let index = 0;
    let pos = 0;
    let deleting = false;
    const tick = () => {
      if (reducedMotion.matches || root.dataset.effects === 'off') {
        el.textContent = texts[texts.length - 1];
        return;
      }
      const text = texts[index];
      el.textContent = text.slice(0, pos);
      if (!deleting && pos < text.length) {
        pos += 1;
        setTimeout(tick, 110);
      } else if (!deleting && index < texts.length - 1) {
        deleting = true;
        setTimeout(tick, 1800);
      } else if (deleting && pos > 0) {
        pos -= 1;
        setTimeout(tick, 45);
      } else if (deleting) {
        deleting = false;
        index += 1;
        setTimeout(tick, 300);
      }
    };
    el.textContent = '';
    tick();
  }

  /* ---------------- 文章内容增强 ---------------- */

  /** 代码块：语言标签、复制按钮、超长折叠 */
  function initCodeBlocks() {
    const maxLines = (CONFIG.appearance && CONFIG.appearance.codeMaxLines) || 0;
    $$('.code-block').forEach((block) => {
      const head = document.createElement('div');
      head.className = 'code-head';
      head.innerHTML = '<span class="dots"><span></span><span></span><span></span></span><span class="code-lang"></span><span class="code-actions"></span>';
      $('.code-lang', head).textContent = block.dataset.lang === 'text' ? '' : block.dataset.lang;
      if (FEATURES.code_copy !== false) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.title = t('copy');
        btn.innerHTML = '<i class="far fa-copy"></i>';
        btn.addEventListener('click', async () => {
          const ok = await copyText($('code', block).innerText);
          toast(ok ? t('copied') : t('copy_failed'), { duration: 1500 });
        });
        $('.code-actions', head).appendChild(btn);
      }
      block.prepend(head);
      if (maxLines > 0 && Number(block.dataset.lines) > maxLines) {
        block.classList.add('collapsed');
        const expand = document.createElement('button');
        expand.type = 'button';
        expand.className = 'code-expand';
        expand.textContent = t('expand');
        expand.addEventListener('click', () => {
          const collapsed = block.classList.toggle('collapsed');
          expand.textContent = collapsed ? t('expand') : t('collapse');
          expand.style.position = collapsed ? '' : 'static';
          expand.style.transform = collapsed ? '' : 'none';
          expand.style.margin = collapsed ? '' : '0 auto 10px';
          expand.style.display = collapsed ? '' : 'block';
        });
        block.appendChild(expand);
      }
    });
  }

  /** 图片灯箱：点击正文图片放大查看 */
  function initLightbox() {
    if (FEATURES.lightbox === false) return;
    const box = $('#lightbox');
    const img = $('img', box);
    document.addEventListener('click', (e) => {
      const target = e.target.closest('.markdown-body img');
      if (!target || target.closest('a')) return;
      img.src = target.currentSrc || target.src;
      img.alt = target.alt;
      openModal(box);
    });
    box.addEventListener('click', closeAll);
  }

  /** 文章分享按钮 */
  function initShare() {
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-share]');
      if (!btn) return;
      const url = encodeURIComponent(location.href);
      const title = encodeURIComponent(document.title);
      const targets = {
        weibo: `https://service.weibo.com/share/share.php?url=${url}&title=${title}`,
        qq: `https://connect.qq.com/widget/shareqq/index.html?url=${url}&title=${title}`,
        x: `https://twitter.com/intent/tweet?url=${url}&text=${title}`,
      };
      if (btn.dataset.share === 'copy') {
        if (await copyText(location.href)) toast(t('link_copied'), { duration: 1500 });
      } else if (targets[btn.dataset.share]) {
        window.open(targets[btn.dataset.share], '_blank', 'noopener,width=720,height=560');
      }
    });
  }

  /** 列表卡片进入视口时的渐入动画 */
  function initReveal() {
    const items = $$('.post-card, .post-nav, .related, .comments, .flink-group, .timeline-year');
    if (!('IntersectionObserver' in window) || root.dataset.effects === 'off' || reducedMotion.matches) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -40px' });
    items.forEach((el) => {
      if (el.getBoundingClientRect().top > window.innerHeight) {
        el.classList.add('reveal');
        io.observe(el);
      }
    });
  }

  /* ---------------- 搜索 ---------------- */

  let searchIndex = null;
  let searchIndexPromise = null;
  let searchSequence = 0;

  /** 懒加载搜索索引；只缓存成功结果，并复用进行中的请求。 */
  function loadSearchIndex() {
    if (searchIndex) return Promise.resolve(searchIndex);
    if (searchIndexPromise) return searchIndexPromise;
    const request = fetch('/search.json').then((response) => {
      if (!response.ok) throw new Error(`search index request failed: ${response.status}`);
      return response.json();
    }).then((index) => {
      if (!Array.isArray(index)) throw new Error('search index format is invalid');
      searchIndex = index;
      return index;
    }).catch((error) => {
      if (searchIndexPromise === request) searchIndexPromise = null;
      throw error;
    });
    searchIndexPromise = request;
    return request;
  }

  /**
   * 转义文本并高亮关键词。
   * @param {string} text 原始文本
   * @param {string[]} words 关键词
   * @returns {string} HTML
   */
  function highlight(text, words) {
    const esc = text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    if (!words.length) return esc;
    const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    return esc.replace(pattern, '<mark>$1</mark>');
  }

  /**
   * 执行搜索：所有关键词都需命中（标题、标签或正文），标题命中优先。
   * @param {string} query 搜索词
   */
  async function runSearch(query, sequence = ++searchSequence) {
    const box = $('#search-result');
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = `<p class="search-tip">${t('search_loading')}</p>`;
    try {
      const index = await loadSearchIndex();
      if (sequence !== searchSequence) return;
      const results = index.map((item) => {
        const title = item.title.toLowerCase();
        const content = (item.content || '').toLowerCase();
        const tags = (item.tags || []).join(' ').toLowerCase();
        let score = 0;
        for (const w of words) {
          if (title.includes(w)) score += 10;
          else if (tags.includes(w)) score += 5;
          else if (content.includes(w)) score += 1;
          else return null;
        }
        const pos = Math.max(0, content.indexOf(words[0]) - 30);
        return { item, score, snippet: (item.content || '').slice(pos, pos + 140) };
      }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 30);

      if (!results.length) {
        box.innerHTML = `<p class="search-tip">${t('search_empty')}</p>`;
        return;
      }
      box.innerHTML = `<p class="search-count">${t('search_count', { count: results.length })}</p>${results.map((r) => `<a class="search-item" href="${r.item.path}"><div class="search-item-title">${highlight(r.item.title, words)}</div><div class="search-item-text">${highlight(r.snippet, words)}</div></a>`).join('')}`;
    } catch {
      if (sequence === searchSequence) showSearchFailure(box);
    }
  }

  /** 搜索索引不可用时显示可重试状态。 */
  function showSearchFailure(box) {
    box.innerHTML = `<p class="search-tip">${t('search_failed')}</p><button type="button" class="btn btn-ghost search-retry">${t('retry')}</button>`;
  }

  /** 初始化搜索弹窗与快捷键 */
  function initSearch() {
    const modal = $('#search-modal');
    if (!modal) return;
    const input = $('#search-input');
    const result = $('#search-result');
    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const sequence = ++searchSequence;
      timer = setTimeout(() => runSearch(input.value, sequence), 180);
    });
    result.addEventListener('click', (e) => {
      if (!e.target.closest('.search-retry')) return;
      const sequence = ++searchSequence;
      const query = input.value;
      if (query.trim()) {
        runSearch(query, sequence);
        return;
      }
      result.innerHTML = `<p class="search-tip">${t('search_loading')}</p>`;
      loadSearchIndex().catch(() => {
        if (sequence === searchSequence) showSearchFailure(result);
      });
    });
    input.addEventListener('keydown', (e) => {
      const items = $$('.search-item', modal);
      if (!items.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      const index = items.findIndex((i) => i.classList.contains('active'));
      if (e.key === 'Enter') {
        (items[index] || items[0]).click();
        return;
      }
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
      items.forEach((i, n) => i.classList.toggle('active', n === next));
      items[next].scrollIntoView({ block: 'nearest' });
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) closeAll(); });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
      }
    });
  }

  /** 打开搜索框并聚焦 */
  function openSearch() {
    const modal = $('#search-modal');
    if (!modal) return;
    openModal(modal);
    setTimeout(() => $('#search-input').focus(), 30);
    const sequence = ++searchSequence;
    loadSearchIndex().catch(() => {
      if (sequence === searchSequence) showSearchFailure($('#search-result'));
    });
  }

  /* ---------------- 评论 ---------------- */

  /**
   * 动态加载外部脚本。
   * @param {string} src 脚本地址
   * @param {object} [attrs] 额外属性
   * @returns {Promise<void>} 加载完成
   */
  function loadScript(src, attrs = {}) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
      s.onload = () => resolve();
      s.onerror = reject;
      document.body.appendChild(s);
    });
  }

  /**
   * 动态加载样式表。
   * @param {string} href 样式地址
   */
  function loadStyle(href) {
    const existing = $$('link[rel="stylesheet"]').find((link) => link.href === href);
    if (existing) return existing.loadPromise || Promise.resolve(true);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.loadPromise = new Promise((resolve) => {
      link.onload = () => resolve(true);
      link.onerror = () => { link.remove(); resolve(false); };
    });
    document.head.appendChild(link);
    return link.loadPromise;
  }

  /* ---------------- 音乐 ---------------- */

  const musicState = { host: null, ap: null, resources: null, observer: null, cancelStart: null, initialized: false, playRequested: false };

  /** 优先使用访客选择，首次来访使用站点的背景音乐默认开关。 */
  function musicEnabled() {
    const music = CONFIG.music || {};
    const value = settings.get().music;
    return Boolean(music.enable && music.id && (value ? value === 'on' : music.defaultOn));
  }

  /** 歌词开关独立保存，重新开启音乐时沿用访客选择。 */
  function musicLyricsEnabled() {
    const value = settings.get().musicLrc;
    return value ? value === 'on' : CONFIG.music?.lrc !== false;
  }

  /** 过滤制作人员、空时间戳与占位文案，保留真实歌词原文。 */
  function cleanMusicLyric(text) {
    const line = String(text || '').replace(/\[\d{1,3}:\d{2}(?:\.\d+)?\]/g, '').trim();
    if (!line || /^(?:作词|作曲|编曲|編曲|作詞|制作人|製作人|制作|製作|词曲|詞曲|词|詞|曲|演唱|歌手|出品|发行|發行|监制|監製|混音|录音|錄音|母带|母帶|和声|和聲|Lyricist|Lyrics?(?:\s+by)?|Composer|Composed\s+by|Arranger|Arranged\s+by|Producer|Produced\s+by)\s*[:：]/i.test(line)) return '';
    if (/^(?:Not available|Loading|暂无歌词|纯音乐(?:[，,。\s].*)?|純音樂(?:[，,。\s].*)?|Instrumental(?:[.\s].*)?)$/i.test(line)) return '';
    return line;
  }

  /** 按真实播放时间更新歌词胶囊，元信息所在的时间段保持隐藏。 */
  function updateMusicLyrics() {
    const { host, ap } = musicState;
    if (!host || !ap) return;
    const capsule = $('.music-lyrics', host);
    const entries = ap.lrc?.current || [];
    const index = ap.lrc?.index || 0;
    const entry = entries[index];
    const current = entry && Number.isFinite(entry[0]) && ap.audio.currentTime >= entry[0] ? cleanMusicLyric(entry[1]) : '';
    const next = current ? entries.slice(index + 1).map((item) => cleanMusicLyric(item[1])).find(Boolean) || '' : '';
    $('.music-lyric-current', capsule).textContent = current;
    $('.music-lyric-next', capsule).textContent = next;
    const visible = Boolean(current && musicLyricsEnabled() && !ap.audio.paused && !ap.audio.ended);
    capsule.classList.toggle('is-visible', visible);
    capsule.setAttribute('aria-hidden', String(!visible));
  }

  /** 同步播放、折叠及无障碍状态，为歌单保留导航与提示条所占的空间。 */
  function updateMusicPlayer() {
    const { host, ap } = musicState;
    if (!host || !ap) return;
    const mini = ap.container.classList.contains('aplayer-narrow');
    const playing = !ap.audio.paused && !ap.audio.ended;
    host.classList.toggle('is-mini', mini);
    const rect = host.getBoundingClientRect();
    const ceiling = Math.max(0, $('.nav-inner')?.getBoundingClientRect().bottom || 0, ...$$('.toast').map((item) => item.getBoundingClientRect().bottom));
    host.style.setProperty('--player-list-height', Math.max(44, Math.floor(rect.top - ceiling - 12)) + 'px');
    host.style.setProperty('--player-side-list-height', Math.max(44, Math.floor(rect.bottom - ceiling - 12)) + 'px');
    ap.container.classList.toggle('is-playing', playing);
    for (const selector of ['.aplayer-button', '.aplayer-icon-play']) {
      $(selector, host).setAttribute('aria-label', t(playing ? 'music_pause' : 'music_play'));
    }
    const switcher = $('.aplayer-miniswitcher > button', host);
    switcher.setAttribute('aria-label', t(mini ? 'music_expand' : 'music_collapse'));
    switcher.setAttribute('aria-expanded', String(!mini));
    const lrc = $('.aplayer-icon-lrc', host);
    lrc.classList.toggle('aplayer-icon-lrc-inactivity', !musicLyricsEnabled());
    lrc.setAttribute('aria-pressed', String(musicLyricsEnabled()));
    $('.aplayer-icon-menu', host).setAttribute('aria-expanded', String(!$('.aplayer-list', host).classList.contains('aplayer-list-hide') && !mini));
    const author = $('.aplayer-author', host);
    if (author.textContent.startsWith(' - ')) author.textContent = author.textContent.slice(3);
    const bar = $('.aplayer-bar-wrap', host);
    bar.setAttribute('aria-valuemax', String(Number.isFinite(ap.audio.duration) ? Math.floor(ap.audio.duration) : 0));
    bar.setAttribute('aria-valuenow', String(Math.floor(ap.audio.currentTime || 0)));
    updateMusicLyrics();
  }

  /** 为原生控件补充键盘操作与本地化名称；捕获音源错误，阻止原生定时切歌反复请求失败音源。 */
  function enhanceMusicPlayer(ap, host) {
    musicState.ap = ap;
    if (!musicLyricsEnabled()) ap.lrc?.hide();
    ap.audio.addEventListener('error', (event) => {
      event.stopImmediatePropagation();
      ap.pause();
      updateMusicPlayer();
      toast(t('music_failed'), { duration: 6000 });
    }, true);
    ap.container.classList.add('blog-player');
    ap.container.id = 'blog-music-player';
    host.dataset.ready = 'true';
    const capsule = document.createElement('div');
    capsule.className = 'music-lyrics';
    capsule.setAttribute('aria-hidden', 'true');
    for (const name of ['current', 'next']) {
      const line = document.createElement('span');
      line.className = 'music-lyric-' + name;
      capsule.appendChild(line);
    }
    host.appendChild(capsule);
    host.addEventListener('transitionend', (event) => { if (event.target === host) updateMusicPlayer(); });
    const labels = {
      '.aplayer-icon-back': 'music_previous', '.aplayer-icon-forward': 'music_next',
      '.aplayer-icon-menu': 'music_playlist', '.aplayer-icon-lrc': 'music_lyrics',
      '.aplayer-icon-order': 'music_order', '.aplayer-icon-loop': 'music_loop',
      '.aplayer-volume-wrap > button': 'music_volume',
    };
    Object.entries(labels).forEach(([selector, key]) => {
      const button = $(selector, host);
      if (!button) return;
      button.setAttribute('aria-label', t(key));
      button.title = t(key);
      if (button.tagName !== 'BUTTON') {
        button.setAttribute('role', 'button');
        button.tabIndex = 0;
        button.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); button.click(); }
        });
      }
    });
    const button = $('.aplayer-button', host);
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); button.click(); }
    });
    const bar = $('.aplayer-bar-wrap', host);
    bar.tabIndex = 0;
    bar.setAttribute('role', 'slider');
    bar.setAttribute('aria-label', t('music_seek'));
    bar.setAttribute('aria-valuemin', '0');
    bar.addEventListener('keydown', (event) => {
      if (!Number.isFinite(ap.audio.duration) || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const time = event.key === 'Home' ? 0 : event.key === 'End' ? ap.audio.duration : ap.audio.currentTime + (event.key === 'ArrowRight' ? 5 : -5);
      ap.audio.currentTime = Math.max(0, Math.min(ap.audio.duration, time));
    });
    for (const name of ['play', 'pause', 'ended', 'error', 'timeupdate', 'loadedmetadata', 'listswitch', 'listshow', 'listhide']) ap.on(name, updateMusicPlayer);
    ap.on('lrcshow', () => { settings.set({ musicLrc: 'on' }); updateMusicPlayer(); });
    ap.on('lrchide', () => { settings.set({ musicLrc: 'off' }); updateMusicPlayer(); });
    musicState.observer = new MutationObserver(updateMusicPlayer);
    musicState.observer.observe(ap.container, { attributes: true, attributeFilter: ['class'] });
    if (ap.template.lrc) musicState.observer.observe(ap.template.lrc, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    updateMusicPlayer();
    if (musicState.playRequested) {
      musicState.playRequested = false;
      Promise.resolve(ap.play()).catch(() => {});
    }
  }

  /** 用普通资源标签按序加载依赖；歌词类型使用数值 3，关闭途中忽略响应，资源失败允许重试。 */
  async function loadMusicPlayer(userAction = false) {
    if (!musicEnabled()) return;
    musicState.cancelStart?.();
    musicState.playRequested ||= userAction;
    if (musicState.ap) {
      if (userAction) {
        musicState.playRequested = false;
        Promise.resolve(musicState.ap.play()).catch(() => {});
      }
      return;
    }
    const music = CONFIG.music;
    const cdn = music.cdn;
    if (!musicState.resources) {
      musicState.resources = (async () => {
        const [styleLoaded] = await Promise.all([
          loadStyle(cdn + '/aplayer@1.10.1/dist/APlayer.min.css'),
          window.APlayer ? Promise.resolve() : loadScript(cdn + '/aplayer@1.10.1/dist/APlayer.min.js'),
        ]);
        if (!styleLoaded) throw new Error('music-css');
        if (!customElements.get('meting-js')) await loadScript(cdn + '/meting@2.0.1/dist/Meting.min.js');
      })().catch(() => { musicState.resources = null; });
    }
    await musicState.resources;
    if (!musicEnabled() || !musicState.resources || musicState.host || !customElements.get('meting-js')) return;
    const host = document.createElement('meting-js');
    host.className = 'music-player';
    host.lock = true;
    const mount = host._loadPlayer;
    host._loadPlayer = function (audios) {
      if (!host.isConnected || musicState.host !== host || !musicEnabled()) return;
      host.config.lrcType = 3;
      mount.call(host, audios);
      if (host.aplayer) {
        if (music.mini !== false) host.aplayer.setMode('mini');
        enhanceMusicPlayer(host.aplayer, host);
      }
    };
    const attributes = {
      server: music.server || 'netease', type: music.type || 'playlist', id: music.id,
      fixed: String(music.fixed !== false), autoplay: String(Boolean(music.autoplay)),
      order: music.order || 'list', preload: 'none', 'list-folded': 'true',
      mini: String(music.mini !== false),
      theme: getComputedStyle(root).getPropertyValue('--primary').trim(),
    };
    Object.entries(attributes).forEach(([key, value]) => host.setAttribute(key, value));
    musicState.host = host;
    document.body.appendChild(host);
  }

  /** 开启后沿用空闲/首次交互加载，关闭时可取消尚未启动的任务。 */
  function scheduleMusic() {
    if (musicState.cancelStart || musicState.host || !musicEnabled()) return;
    let idleId = null;
    let timeoutId = null;
    const events = ['pointerdown', 'keydown', 'scroll'];
    const cleanup = () => {
      window.removeEventListener('load', schedule);
      events.forEach((event) => window.removeEventListener(event, start));
      if (idleId !== null) window.cancelIdleCallback?.(idleId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      musicState.cancelStart = null;
    };
    const start = () => { cleanup(); loadMusicPlayer(); };
    const schedule = () => {
      if (window.requestIdleCallback) idleId = window.requestIdleCallback(start, { timeout: 3000 });
      else timeoutId = window.setTimeout(start, 0);
    };
    musicState.cancelStart = cleanup;
    events.forEach((event) => window.addEventListener(event, start, { once: true, passive: true }));
    window.addEventListener('load', schedule, { once: true });
    if (document.readyState === 'complete') schedule();
  }

  /** 关闭时销毁实例并忽略旧歌单响应，设置入口反映访客的开启选择。 */
  function syncMusic() {
    const on = musicEnabled();
    $$('[data-action="music"]').forEach((button) => {
      button.classList.toggle('music-on', on);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', t(on ? 'music_disable' : 'music_enable'));
      button.title = t(on ? 'music_disable' : 'music_enable');
    });
    if (!on) {
      musicState.cancelStart?.();
      musicState.observer?.disconnect();
      musicState.observer = null;
      musicState.ap?.destroy();
      musicState.ap = null;
      musicState.host?.remove();
      musicState.host = null;
      musicState.playRequested = false;
    } else {
      updateMusicPlayer();
      if (musicState.initialized) scheduleMusic();
    }
  }

  /** 主动开启时立即加载并尝试播放；浏览器限制自动播放时保留可点击的播放键。 */
  function setMusic(on) {
    settings.set({ music: on ? 'on' : 'off' });
    applySettings();
    if (on) loadMusicPlayer(true);
  }

  /** 默认关闭时不注册加载任务，也不请求任何音乐资源。 */
  function initMusic() {
    musicState.initialized = true;
    window.addEventListener('resize', updateMusicPlayer, { passive: true });
    const wrap = $('#toast-wrap');
    if (wrap && 'ResizeObserver' in window) new ResizeObserver(updateMusicPlayer).observe(wrap);
    syncMusic();
  }



  /** 评论区进入视口时才加载评论系统，减少首屏开销 */
  function initComments() {
    const box = $('#comment-box');
    const provider = box && box.dataset.provider;
    const cfg = CONFIG.comments || {};
    const load = async () => {
      try {
        if (provider === 'waline') {
          const w = cfg.waline || {};
          loadStyle('/vendor/@waline/client@3.16.2/dist/waline.css');
          const { init } = await import('/vendor/@waline/client@3.16.2/dist/waline.js');
          init({
            el: box,
            serverURL: w.server_url,
            path: box.dataset.path,
            lang: document.documentElement.lang,
            dark: 'html[data-theme="dark"]',
            emoji: (w.emoji || []).map((item) => new URL(item, location.href).href),
            meta: w.meta,
            login: w.login,
            pageSize: w.page_size,
            pageview: Boolean(w.pageview),
            comment: true,
          });
        } else if (provider === 'giscus') {
          const g = cfg.giscus || {};
          const s = document.createElement('script');
          const attrs = {
            'data-repo': g.repo, 'data-repo-id': g.repo_id, 'data-category': g.category, 'data-category-id': g.category_id,
            'data-mapping': g.mapping || 'pathname', 'data-reactions-enabled': '1', 'data-emit-metadata': '0',
            'data-input-position': 'top', 'data-lang': document.documentElement.lang, 'data-loading': 'lazy', crossorigin: 'anonymous',
            'data-theme': root.dataset.theme === 'dark' ? 'dark' : 'light',
          };
          s.src = 'https://giscus.app/client.js';
          s.async = true;
          Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
          box.appendChild(s);
          document.addEventListener('blog:theme', (e) => {
            const frame = $('iframe.giscus-frame');
            if (frame) frame.contentWindow.postMessage({ giscus: { setConfig: { theme: e.detail.dark ? 'dark' : 'light' } } }, 'https://giscus.app');
          });
        }
      } catch {
        box.textContent = t('comment_failed');
      }
    };
    if (box && provider) {
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            load();
          }
        }, { rootMargin: '400px' });
        io.observe(box);
      } else load();
    }
    // 没有评论区的页面也需要 Waline 统计阅读量
    const counters = $$('.waline-pageview-count');
    if (counters.length && cfg.provider === 'waline' && cfg.waline && cfg.waline.pageview && !box) {
      import('/vendor/@waline/client@3.16.2/dist/pageview.js')
        .then(({ pageviewCount }) => pageviewCount({ serverURL: cfg.waline.server_url, path: location.pathname, update: false }))
        .catch(() => {});
    }
  }

  /* ---------------- 页脚与小功能 ---------------- */

  /** 页脚运行时间、侧栏运行天数与字数彩蛋 */
  function initFooter() {
    const since = new Date(`${CONFIG.since}-01-01T00:00:00`);
    const runtime = $('#runtime');
    const days = $$('.runtime-days');
    const tick = () => {
      let diff = Math.max(0, Math.floor((Date.now() - since.getTime()) / 1000));
      const d = Math.floor(diff / 86400); diff %= 86400;
      const h = Math.floor(diff / 3600); diff %= 3600;
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      if (runtime) runtime.textContent = t('runtime', { d, h, m, s });
      days.forEach((el) => { el.textContent = t('days', { d }); });
    };
    tick();
    if (runtime) setInterval(tick, 1000);

    const words = $('.footer-words');
    if (words) {
      const k = Number(words.dataset.words) / 1000;
      const milestones = CONFIG.wordMilestones || [];
      const hit = milestones.filter((x) => k >= x.k).pop();
      $('.word-milestone', words).textContent = hit ? hit.text : '';
    }
  }

  /** 首次来访欢迎（根据来源站点）与版权协议提示 */
  function initWelcome() {
    const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
    const write = (store, key, v) => { try { store.setItem(key, v); } catch { /* 忽略 */ } };
    if (FEATURES.welcome && !read(localStorage, 'blog-welcomed')) {
      let from = '';
      try {
        const ref = document.referrer ? new URL(document.referrer).host : '';
        if (ref && ref !== location.host) from = ref;
      } catch { /* 忽略非法 referrer */ }
      setTimeout(() => toast(from ? t('welcome_from', { site: from }) : t('welcome'), { duration: 4000 }), 800);
      write(localStorage, 'blog-welcomed', '1');
    }
    if (FEATURES.cookie_notice && !read(sessionStorage, 'blog-cookie')) {
      setTimeout(() => toast(t('cookie'), { action: t('cookie_action'), onAction: () => { location.href = '/license/'; }, duration: 6000 }), 3000);
      write(sessionStorage, 'blog-cookie', '1');
    }
  }

  /** 打开开发者工具时提示遵守协议（快捷键 + 窗口尺寸差检测） */
  function initDevtoolsTip() {
    if (!FEATURES.devtools_tip || window.top !== window.self) return;
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      toast(t('devtools'), { duration: 4000 });
      setTimeout(() => { shown = false; }, 10000);
    };
    window.addEventListener('keydown', (e) => {
      const key = (e.key || '').toLowerCase();
      if (key === 'f12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j'))) setTimeout(show, 50);
    });
    let last = false;
    window.addEventListener('resize', () => {
      const open = window.outerWidth - window.innerWidth > 160 || window.outerHeight - window.innerHeight > 160;
      if (open && !last) show();
      last = open;
    });
  }

  /** 复制正文时提示注明出处 */
  function initCopyTip() {
    if (!FEATURES.copy_tip) return;
    document.addEventListener('copy', (e) => {
      if (e.target.closest && e.target.closest('.markdown-body') && String(window.getSelection()).length > 30) {
        toast(t('copy_tip'), { duration: 2000 });
      }
    });
  }

  /** 鼠标悬停站内链接时预加载页面，加快跳转 */
  function initPrefetch() {
    if (!FEATURES.prefetch) return;
    const done = new Set();
    document.addEventListener('mouseover', (e) => {
      const a = e.target.closest('a[href^="/"]');
      if (!a || done.has(a.pathname) || a.pathname === location.pathname || /\.(xml|json|jpg|png|gif)$/i.test(a.pathname)) return;
      done.add(a.pathname);
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = a.pathname;
      document.head.appendChild(link);
    }, { passive: true });
  }

  /* ---------------- 全局点击动作 ---------------- */

  /** 处理所有 data-action 按钮 */
  function initActions() {
    const actions = {
      theme: toggleDark,
      music: () => setMusic(!musicEnabled()),
      search: openSearch,
      settings: () => openModal($('#settings-modal')),
      'close-modal': closeAll,
      'reset-settings': () => {
        settings.clear();
        applySettings();
        toast(t('settings_reset'), { duration: 1500 });
      },
      drawer: () => {
        const drawer = $('#drawer');
        if (!drawer || drawer.classList.contains('open')) return closeAll();
        openOverlay(drawer);
      },
      more: () => $('#rightside').classList.toggle('expand'),
      aside: () => {
        const current = root.dataset.layout;
        const appearance = CONFIG.appearance || {};
        const next = current === 'none' ? (appearance.layout !== 'none' ? appearance.layout : 'right') : 'none';
        settings.set({ layout: next });
        applySettings();
      },
      top: () => window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' }),
      comment: () => $('#comments') && $('#comments').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' }),
      toc: () => {
        const toc = $('#toc-widget');
        if (!toc || !toc.getClientRects().length) openModal($('#toc-modal'));
        else toc.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
      },
      'scroll-down': () => window.scrollTo({ top: $('#banner').offsetHeight - 50, behavior: reducedMotion.matches ? 'auto' : 'smooth' }),
      reward: () => { const q = $('.reward-qrs'); q.hidden = !q.hidden; },
    };
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (el && actions[el.dataset.action]) actions[el.dataset.action](e);
      if (e.target.classList.contains('modal')) closeAll();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
      if (e.key !== 'Tab') return;
      const container = activeOverlay;
      if (!container) return;
      const focusable = $$('input, button, [href], [tabindex]:not([tabindex="-1"])', container)
        .filter((el) => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      if (!focusable.length) { e.preventDefault(); container.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!container.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    // 抽屉内点击链接后自动关闭
    $$('#drawer a').forEach((a) => a.addEventListener('click', closeAll));
    // 点击浮层目录中的条目后收起
    $$('#toc-modal a').forEach((a) => a.addEventListener('click', closeAll));
    // 移动端二级菜单点击展开
    $$('.has-children > .menu-link').forEach((btn) => btn.addEventListener('click', () => btn.parentElement.classList.toggle('open')));
  }

  /** Material 点击水波纹：仅在 md2 风格且未关闭动画时生效 */
  function initRipple() {
    const selector = '.btn, .float-btn, .icon-btn, .menu-link, .page-btn, .segmented button, .share-btn, .tag-chip, .drawer-link, .count-list a, .category-card, .flink-item, .search-item, .code-actions button, .code-expand, .submenu a';
    document.addEventListener('pointerdown', (e) => {
      if (root.dataset.style !== 'md2' || root.dataset.effects === 'off' || reducedMotion.matches) return;
      const target = e.target.closest(selector);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const wave = document.createElement('span');
      wave.className = 'ripple';
      wave.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px`;
      target.classList.add('ripple-host');
      target.appendChild(wave);
      wave.addEventListener('animationend', () => wave.remove());
    }, { passive: true });
  }

  /** 页面入口 */
  function init() {
    updateViewport();
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.visualViewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', () => {
      updateViewport();
      if (activeOverlay?.id === 'drawer' && window.innerWidth > 1024) closeAll();
    });
    applySettings();
    initSettingsPanel();
    initActions();
    initMusic();
    initToc();
    initScroll();
    initBanner();
    initCodeBlocks();
    initLightbox();
    initShare();
    initReveal();
    initSearch();
    initComments();
    initFooter();
    const deferred = [initWelcome, initDevtoolsTip, initCopyTip, initPrefetch, initRipple];
    deferred.forEach((callback) => {
      if (window.requestIdleCallback) window.requestIdleCallback(callback, { timeout: 2000 });
      else window.setTimeout(callback, 0);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
