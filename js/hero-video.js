/* hero-video.js — 首页 Hero 背景视频的移动端适配
 *
 * 为什么需要单独一套移动端源：
 *   桌面原片是 1924×1076 / 16.2 Mbps / 26.1 MiB 的横屏 MP4。手机上（竖屏
 *   390×844）用 object-fit:cover 装它，两个问题同时出现：
 *     1) 不居中 —— 容器宽高比 0.46，源视频宽高比 1.79，cover 之后横向只能
 *        截到画面 26% 的宽度，主体人物被推到左边 27% 处。
 *     2) 卡在同一帧 —— 26.1 MiB 在移动网络下下不完，元素会一直停在第一帧
 *        （readyState=0、currentTime=0），用户看到的就是一张静止的图。
 *   所以另存一份竖屏裁切版（720×1280 / 1.4 Mbps / 2.2 MiB，主体居中），
 *   移动端直接换源，别让手机去下横屏片。
 *
 *   竖屏版是按容器里的 stts 帧表逐帧定位重编码的（325 帧 / 24fps CFR），
 *   不是抽帧压缩 —— 帧数、时序、首尾帧一致性和原片严格对齐，所以循环
 *   接缝和桌面版一样是无缝的。
 *
 * 为什么必须用 JS 换 src：
 *   <video> 内的 <source media="..."> 在所有浏览器都会被忽略（那是 <picture>
 *   的语法），所以响应式视频只能靠 matchMedia 判定后改写 video.src。
 *
 * 其它细节：
 *   - 模板里刻意不写 <source> 子节点：留着它浏览器会先去下那份 26.1 MiB
 *     的横屏片，JS 换源前的这几秒等于白下。无 JS 时只剩纯色底兜底。
 *   - 换源后不调 load()：iOS Safari 上「刚设完 src 就 load()」会把刚发起
 *     的加载取消掉，视频永远起不来。按规范 src 属性一变就会自动触发
 *     资源选择算法，不需要手动 load。
 *   - iOS 低电量模式 / 用户关过"自动播放"时，play() 会被拒。捕获 rejection，
 *     等第一次用户交互（pointerdown / touchstart / click）再补播一次；
 *     另外在 canplay / loadeddata 时也补一次，覆盖 iOS 上首次 play 被丢掉
 *     的情况。
 *   - 页面从后台切回来时，手机浏览器可能已经把视频暂停了 —— 补一次 play。
 *   - swup 切页：主题会给 inject.head 注入的 <script> 自动加
 *     data-swup-reload-script，本文件每次切页都会重跑 —— 用 AbortController
 *     注销上一轮的监听，并把旧页面的 video 卸干净（与 hero-nav.js 同一套路）。
 */
(function () {
  'use strict';

  /* ---- 1. 上一轮的清理 ------------------------------------------- */
  if (window.__vhHeroVideoCtrl) {
    try { window.__vhHeroVideoCtrl.abort(); } catch (e) {}
  }
  var ctrl = new AbortController();
  window.__vhHeroVideoCtrl = ctrl;
  var signal = ctrl.signal;

  // 老 Safari 的 MediaQueryList 只有 addListener，没法用 signal 注销，
  // 自己维护一份清单，每次重跑脚本时手动摘掉。
  if (!window.__vhHeroVideoLegacy) window.__vhHeroVideoLegacy = [];
  (function clearLegacy() {
    var list = window.__vhHeroVideoLegacy;
    for (var i = 0; i < list.length; i++) {
      try { list[i].mq.removeListener(list[i].fn); } catch (e) {}
    }
    list.length = 0;
  })();

  /* ---- 2. 断点 --------------------------------------------------- */
  // 手机（含横握；932px 是 iPhone Pro Max 的逻辑宽度）：一律竖屏版。
  var MQ_PHONE = '(max-width: 932px)';
  // 竖屏平板 / 竖屏显示器：横屏原片在竖屏容器里 cover 会被裁成一条窄带、
  // 主体跑偏，同样换竖屏版。上限 1400px，免得 4K 竖屏把 720p 源放得太糊。
  var MQ_PORTRAIT = '(orientation: portrait) and (max-width: 1400px)';

  function pickSrc(video) {
    var mobile = video.getAttribute('data-hero-video-mobile');
    var desktop = video.getAttribute('data-hero-video-desktop');
    if (!mobile) return null;
    if (window.matchMedia(MQ_PHONE).matches) return mobile;
    if (window.matchMedia(MQ_PORTRAIT).matches) return mobile;
    return desktop || null;
  }

  /* ---- 3. 播放控制 ----------------------------------------------- */

  // 释放一个 video：暂停 + 断掉媒体资源，避免切走后还在后台解码/下载。
  function release(video) {
    if (!video) return;
    try {
      video.pause();
      video.removeAttribute('src');
    } catch (e) {}
  }

  function start(video) {
    if (!video.paused) return;
    var p;
    try {
      p = video.play();
    } catch (e) {
      return;
    }
    if (p && typeof p.catch === 'function') {
      p.catch(function (err) {
        // AbortError = 被新的 load()/换源打断，不是"被拒播"，不用管。
        if (err && err.name === 'AbortError') return;
        // NotAllowedError = 自动播放被拦（iOS 低电量模式等）：记下来，
        // 等第一次用户交互时补播。
        video.setAttribute('data-hero-video-blocked', '1');
      });
    }
  }

  // 资源就绪后再补一次播放：iOS 上第一次 play() 有时会被丢掉，
  // 等 canplay / loadeddata 之后再试一次成功率更高。
  function retryOnReady(video) {
    var done = function () {
      video.removeEventListener('canplay', done);
      video.removeEventListener('loadeddata', done);
      start(video);
    };
    video.addEventListener('canplay', done);
    video.addEventListener('loadeddata', done);
  }

  // 交互补播：只在元素确实被标记为"自动播放被拒"时才动手。
  function onGesture() {
    var videos = document.querySelectorAll('.vh-hero__video');
    for (var i = 0; i < videos.length; i++) {
      var v = videos[i];
      if (v.getAttribute('data-hero-video-blocked') !== '1') continue;
      v.removeAttribute('data-hero-video-blocked');
      var p;
      try { p = v.play(); } catch (e) { continue; }
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          v.setAttribute('data-hero-video-blocked', '1');
        });
      }
    }
  }

  // 从后台切回前台：手机浏览器可能已经把视频暂停了，补一次播放。
  function onVisibility() {
    if (document.hidden) return;
    var videos = document.querySelectorAll('.vh-hero__video');
    for (var i = 0; i < videos.length; i++) start(videos[i]);
  }

  function apply(video, force) {
    var url = pickSrc(video);
    if (!url) return;
    if (!force && video.getAttribute('data-hero-video-current') === url) {
      // 源没变，别重新换源（会把已经播到一半的视频打回第一帧）
      start(video);
      return;
    }
    video.setAttribute('data-hero-video-current', url);
    // 换源。不要再调 load() —— iOS Safari 会把刚发起的加载取消掉。
    video.src = url;
    retryOnReady(video);
    start(video);
  }

  /* ---- 4. 初始化 / 切页 ------------------------------------------ */

  function init() {
    var video = document.querySelector('.vh-hero__video');
    if (!video) {
      // 当前页没有 Hero（比如文章页）：把上一个视频卸干净。
      release(window.__vhHeroVideoEl);
      window.__vhHeroVideoEl = null;
      return;
    }
    var prev = window.__vhHeroVideoEl;
    if (prev && prev !== video) release(prev);
    window.__vhHeroVideoEl = video;
    apply(video);
  }

  // 断点变化（转屏 / 折叠屏展开 / 拖窗口）：换源后重新起播。
  function onBreakpointChange() {
    var video = document.querySelector('.vh-hero__video');
    if (!video) return;
    var url = pickSrc(video);
    if (!url) return;
    if (video.getAttribute('data-hero-video-current') !== url) {
      apply(video, true);
    }
  }

  var mqs = [window.matchMedia(MQ_PHONE), window.matchMedia(MQ_PORTRAIT)];
  mqs.forEach(function (mq) {
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onBreakpointChange, { signal: signal });
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(onBreakpointChange);
      window.__vhHeroVideoLegacy.push({ mq: mq, fn: onBreakpointChange });
    }
  });

  // 交互补播的监听
  var gestureOpts = { passive: true, signal: signal };
  document.addEventListener('pointerdown', onGesture, gestureOpts);
  document.addEventListener('touchstart', onGesture, gestureOpts);
  document.addEventListener('click', onGesture, gestureOpts);
  document.addEventListener('visibilitychange', onVisibility, { signal: signal });

  // swup 切页后重新接管新的 video 元素
  document.addEventListener('swup:page:view', function () {
    window.requestAnimationFrame(init);
  }, { signal: signal });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { signal: signal });
  } else {
    init();
  }
})();
