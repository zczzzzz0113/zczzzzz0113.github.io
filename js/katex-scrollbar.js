/* katex-scrollbar.js — 长公式的横向滚动指示条
 *
 * 为什么不用浏览器原生滚动条：
 *   Chromium 的 ScrollbarThemeAura 不允许用 CSS 单独隐藏
 *   ::-webkit-scrollbar-button —— display / width / height 全部无效，
 *   两端的系统箭头按钮一定会露出来（display:none、单按钮选择器、
 *   透明化、把所有子伪元素列一遍，四种写法逐一实测过，全都不生效）。
 *   scrollbar-width:none 是唯一能把箭头连同外框一起消掉的手段。
 *   代价是没有了系统滚动条，于是自己画一条：公式块底部一条轨道，
 *   上面一颗胶囊滑块，位置随滚动同步，配色与博客右侧主滚动条一致。
 *
 * 滑块可以按住拖动：
 *   指示条是绝对定位的伪元素，指针事件落在宿主 <p class="katex-block"> 上，
 *   所以按 Y 坐标判断"是否点在条上"，再把指针位移按比例换算成 scrollLeft。
 *   滑块本身的行程 = 轨道宽 - 滑块宽，指针走完全程正好滚到底。
 *   点在轨道空白处则先跳到那个位置再转成相对拖动（和系统滚动条一致）。
 *
 * 指示条画在 <p class="katex-block">（公式块的直接父容器）上，
 * 而不是公式块内部 —— 公式块自己就是滚动容器，挂在它里面的元素
 * 会跟着内容一起横向滚走。
 */
(function () {
  'use strict';

  /* ---- 1. 上一轮的清理 ------------------------------------------- */
  if (window.__vhKSB) {
    try { window.__vhKSB.abort(); } catch (e) {}
  }
  var ctrl = new AbortController();
  var signal = ctrl.signal;
  window.__vhKSB = ctrl;

  var ro = null;   // ResizeObserver：字体/图片加载后公式宽度会变，要重算
  var drag = null; // 正在拖动的滑块

  /* 指示条的几何，必须与 classical.css 里 p.katex-block::after 的
   * height / bottom 对齐，否则"点在条上"和"点在条外"会判错。 */
  var BAR_H = 5;
  var BAR_GAP = 3;

  /* ---- 2. 指示条的绘制 ------------------------------------------- */

  function update(host, el) {
    var max = el.scrollWidth - el.clientWidth;
    if (max <= 1) {
      // 放得下就不显示指示条
      host.classList.remove('vh-k-overflow');
      return;
    }
    host.classList.add('vh-k-overflow');
    var trackW = el.clientWidth;                                  // 轨道宽 = 公式块可见宽
    var thumbW = Math.max(28, Math.round(trackW * el.clientWidth / el.scrollWidth));
    var x = Math.round((el.scrollLeft / max) * (trackW - thumbW));
    // offsetLeft / offsetWidth 相对父容器（父容器被设成 position:relative）
    host.style.setProperty('--vh-k-track-x', el.offsetLeft + 'px');
    host.style.setProperty('--vh-k-track-w', el.offsetWidth + 'px');
    host.style.setProperty('--vh-k-thumb-w', thumbW + 'px');
    host.style.setProperty('--vh-k-thumb-x', x + 'px');
  }

  function attach() {
    var els = document.querySelectorAll('.katex-display');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var host = el.parentElement;
      if (!host || !host.classList.contains('katex-block')) continue;

      if (el.getAttribute('data-vh-ksb') !== '1') {
        el.setAttribute('data-vh-ksb', '1');
        (function (el, host) {
          el.addEventListener('scroll', function () {
            update(host, el);
          }, { passive: true, signal: signal });

          if (window.ResizeObserver) {
            if (!ro) ro = new ResizeObserver(function (entries) {
              for (var j = 0; j < entries.length; j++) {
                var target = entries[j].target;
                var h = target.parentElement;
                if (h) update(h, target);
              }
            });
            ro.observe(el);
          }

          host.addEventListener('pointerdown', function (e) {
            beginDrag(e, host, el);
          }, { signal: signal });
        })(el, host);
      }
      update(host, el);
    }
  }

  // 指针移动 / 抬起：挂在 document 上，拖出公式块也要继续跟手
  document.addEventListener('pointermove', onMove, { passive: false, signal: signal });
  document.addEventListener('pointerup', endDrag, { signal: signal });
  document.addEventListener('pointercancel', endDrag, { signal: signal });

  /* ---- 3. 拖动 ------------------------------------------------- */

  function beginDrag(e, host, el) {
    var max = el.scrollWidth - el.clientWidth;
    if (max <= 1) return;

    // 指示条画在段落底部（绝对定位的 ::after），事件落在宿主 p.katex-block 上。
    // 用公式块自身的矩形判断指针是不是落在条上，避免误伤公式文字的拖选。
    var er = el.getBoundingClientRect();
    var barTop = er.bottom - BAR_GAP - BAR_H;
    if (e.clientY < barTop) return;

    var trackW = el.offsetWidth;
    var thumbW = Math.max(28, Math.round(trackW * el.clientWidth / el.scrollWidth));
    var clickX = e.clientX - er.left;

    // 点在轨道空白处：先跳到那个位置，再转成相对拖动
    if (clickX < 0 || clickX > thumbW) {
      el.scrollLeft = (clickX / trackW) * max;
    }

    drag = {
      host: host,
      el: el,
      max: max,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      // 指针位移 → 滚动位移的换算：滑块在轨道上的行程
      ratio: max / Math.max(1, trackW - thumbW),
    };
    host.classList.add('vh-k-dragging');
    try { host.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
    e.stopPropagation();
  }

  function onMove(e) {
    if (!drag) return;
    var next = drag.startScroll + (e.clientX - drag.startX) * drag.ratio;
    drag.el.scrollLeft = Math.max(0, Math.min(drag.max, next));
    e.preventDefault();
  }

  function endDrag() {
    if (!drag) return;
    drag.host.classList.remove('vh-k-dragging');
    try { drag.host.releasePointerCapture(drag.pointerId); } catch (err) {}
    drag = null;
  }

  /* ---- 4. 初始化 / 切页 ------------------------------------------- */

  function init() {
    attach();
  }

  // 窗口尺寸变化会改变公式块宽度，重算滑块位置
  window.addEventListener('resize', function () {
    var els = document.querySelectorAll('.katex-display');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var host = el.parentElement;
      if (host) update(host, el);
    }
  }, { passive: true, signal: signal });

  // swup 切页后重新接管新页面里的公式块
  document.addEventListener('swup:page:view', function () {
    window.requestAnimationFrame(init);
  }, { signal: signal });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { signal: signal });
  } else {
    init();
  }
})();
