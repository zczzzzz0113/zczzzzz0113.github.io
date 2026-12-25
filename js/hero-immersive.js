/* hero-immersive.js — 首页「3 秒无操作 → 收起顶栏」的沉浸模式
 *
 * 做什么：
 *   在首页、页面处于最顶端、且用户连续 3 秒没有任何动作时，把固定顶栏
 *   向上收起、隐去「开始阅读」按钮，让背景视频和主标题完整露出来（沉浸式）。
 *   用户一动（移动鼠标 / 触摸 / 滚轮 / 按键 / 滚动），顶栏立刻回来。
 *
 * 边界（这三条是刻意的，不是偷懒）：
 *   1) 只在首页生效 —— 页面上必须存在 .vh-hero。
 *   2) 只在页面最顶端生效。**用户只要往下滑过一点点**（哪怕 1px），
 *      本次会话就不再自动收起：用户已经用滚动表明"我想看内容"，
 *      别再自作主张把界面藏起来。
 *   3) prefers-reduced-motion 下不启用 —— 这类"自动改变界面状态"的行为，
 *      正是减弱动效的用户不想要的。
 *
 * 计时方式：用「最后活动时间戳 + 一个 setTimeout」而不是每次活动都重置
 * 定时器。mousemove 在 PC 上每秒能来几十次，每次 clearTimeout + setTimeout
 * 是纯浪费；改成只更新一个时间戳，判定逻辑不变。
 *
 * 本脚本经 inject.head 注入，主题会给 <script> 自动加
 * data-swup-reload-script —— 每次 swup 切页都会重新执行本文件，
 * 所以统一用 AbortController 注销上一轮的监听。
 */
(function () {
  'use strict';

  /* ---- 1. 注销上一轮 --------------------------------------------- */
  if (window.__vhImmersiveCtrl) {
    try { window.__vhImmersiveCtrl.abort(); } catch (e) {}
  }
  var ctrl = new AbortController();
  var signal = ctrl.signal;
  window.__vhImmersiveCtrl = ctrl;

  var IDLE_MS = 3000;     // 判定"无操作"的时长
  var TOP_SLOP = 2;       // 顶部容差：scrollY <= 2 都算"在最顶端"

  var timer = null;
  var lastActivity = 0;   // 最后一次用户活动的时间戳
  var userScrolled = false; // 用户主动滚动过 -> 本次会话不再自动收起
  var immersive = false;

  /* ---- 2. 状态 --------------------------------------------------- */

  function hasHero() {
    return !!document.querySelector('.vh-hero');
  }

  function atTop() {
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    return y <= TOP_SLOP;
  }

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function canTrigger() {
    return hasHero() && atTop() && !userScrolled && !reduceMotion();
  }

  function setImmersive(on) {
    if (immersive === on) return;
    immersive = on;
    if (!document.body) return;
    document.body.classList.toggle('cl-hero-immersive', on);
    // 按钮淡出后就不再该能被 Tab 到
    var cta = document.querySelector('.vh-hero__cta');
    if (cta) {
      if (on) {
        cta.setAttribute('aria-hidden', 'true');
        cta.setAttribute('tabindex', '-1');
      } else {
        cta.removeAttribute('aria-hidden');
        cta.removeAttribute('tabindex');
      }
    }
  }

  /* ---- 3. 计时 --------------------------------------------------- */

  function stop() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function arm() {
    stop();
    if (!canTrigger()) return;
    timer = setTimeout(function () {
      timer = null;
      // 到点了再确认一次：这 3 秒里可能用户已经滚走了
      if (canTrigger() && Date.now() - lastActivity >= IDLE_MS) {
        setImmersive(true);
      }
    }, IDLE_MS);
  }

  /* ---- 4. 事件 --------------------------------------------------- */

  function onActivity() {
    lastActivity = Date.now();
    if (immersive) setImmersive(false);
    arm();
  }

  function onScroll() {
    if (!atTop()) {
      // 往下滑了一点：取消沉浸，并且本次会话不再自动触发
      userScrolled = true;
      setImmersive(false);
      stop();
      return;
    }
    // 回到顶部（但之前没滚动过的话才继续计时）
    onActivity();
  }

  // 指针移动：PC 上的"没有任何动作"就靠它判定
  window.addEventListener('mousemove', onActivity, { passive: true, signal: signal });
  // 触摸：移动端同理
  window.addEventListener('touchstart', onActivity, { passive: true, signal: signal });
  window.addEventListener('touchmove', onActivity, { passive: true, signal: signal });
  window.addEventListener('pointerdown', onActivity, { passive: true, signal: signal });
  window.addEventListener('wheel', onActivity, { passive: true, signal: signal });
  window.addEventListener('keydown', onActivity, { passive: true, signal: signal });
  window.addEventListener('scroll', onScroll, { passive: true, signal: signal });

  /* ---- 5. 初始化 / 切页 ------------------------------------------- */

  function init() {
    if (!hasHero()) {
      // 切到非首页：把顶栏放回来，别把上一个页面留在收起状态
      userScrolled = true;
      setImmersive(false);
      stop();
      return;
    }
    lastActivity = Date.now();
    arm();
  }

  // swup 切页后重新接管
  document.addEventListener('swup:page:view', function () {
    window.requestAnimationFrame(init);
  }, { signal: signal });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { signal: signal });
  } else {
    init();
  }
})();
