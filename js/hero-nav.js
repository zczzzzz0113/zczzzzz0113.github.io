/* hero-nav.js — 首页 Hero 与固定顶栏的联动
 *
 * 职责：
 *   1) Hero 处于视口内时给 <body> 加 .cl-hero-mode —— 顶栏（fixed，落在深色
 *      Hero 之上）切换成深色液态玻璃、站名与导航项转白；样式见
 *      source/css/velorah.css 第 6 节。Hero 滚出视口后移除该类，顶栏恢复
 *      classical.css 的纸感玻璃。
 *   2) Hero 底部的液态玻璃 CTA 点击后平滑滚到文章列表：目标是
 *      .main-content-container（自带 70px padding-top，正好让开固定顶栏）。
 *
 * 注意：本脚本经 inject.head 注入，主题会给 <script> 自动加上
 * data-swup-reload-script —— 每次 swup 切页都会重新执行本文件。
 * 因此统一用 AbortController 注销上一轮的监听，避免重复绑定。
 */
(function () {
  // 注销上一轮（swup 重载脚本后）遗留的监听
  if (window.__vhHeroNavCtrl) {
    try { window.__vhHeroNavCtrl.abort(); } catch (e) {}
  }
  var ctrl = new AbortController();
  window.__vhHeroNavCtrl = ctrl;
  var signal = ctrl.signal;

  var NAV_H = 80; // 固定顶栏高度（classical.css 桌面端 80px / 移动端 64px）

  function update() {
    var hero = document.querySelector('.vh-hero');
    var active = false;
    if (hero) {
      var rect = hero.getBoundingClientRect();
      // Hero 还有一像素留在视口内 => 顶栏仍处在 Hero 阶段。
      //
      // 判定为什么用「下缘 > 0」而不是「上缘是否越过顶栏」：
      // 顶栏是 fixed 的，视口顶边恒为 0，Hero 的上缘也恒在 0 以上（scrollY ≥ 0），
      // 所以「顶栏完整落在 Hero 内」等价于 hero.bottom > 0。
      // 这么判的好处是：顶栏永远不会一半压着深色 Hero、一半压着浅色正文 ——
      // Hero 一旦还在，顶栏整条都是深色（白字）；Hero 全部滑出，顶栏整条翻回
      // 纸色玻璃（深墨字）。中间不存在"半白半黑"的穿帮。
      active = rect.bottom > 0;
    }
    if (document.body) {
      document.body.classList.toggle('cl-hero-mode', active);
    }
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      ticking = false;
      update();
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true, signal: signal });
  window.addEventListener('resize', onScroll, { passive: true, signal: signal });

  // swup 切页后重算（Hero 可能刚被替换或移除）
  document.addEventListener('swup:page:view', function () {
    window.requestAnimationFrame(update);
  }, { signal: signal });

  // Hero CTA：平滑滚到文章列表
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (!t.closest('[data-hero-cta]')) return;
    e.preventDefault();
    var target = document.querySelector('.main-content-container');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, { signal: signal });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', update, { signal: signal });
  } else {
    update();
  }
})();
