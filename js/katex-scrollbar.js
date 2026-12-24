/* katex-scrollbar.js — 长公式的横向滚动指示条
 *
 * 为什么不用浏览器原生滚动条：
 *   Chromium 的 ScrollbarThemeAura 不允许用 CSS 单独隐藏
 *   ::-webkit-scrollbar-button —— display / width / height 全部无效，
 *   两端的系统箭头按钮一定会露出来（display:none、单按钮选择器、
 *   透明化、把所有子伪元素列一遍，四种写法逐一实测过，全都不生效）。
 *   scrollbar-width:none 是唯一能把箭头连同外框一起消掉的手段。
 *   代价是没有了系统滚动条，于是自己画一条：公式块底部一条极细的轨道，
 *   上面一颗胶囊滑块，位置随滚动同步，hover 时转成站点的古铜金。
 *
 * 为什么指示条只做"提示 + 进度"、不做成可拖动的：
 *   桌面端浏览器默认不允许拖动溢出内容（要 Shift+滚轮或触控板），
 *   触摸滑动只在移动端天然可用。做成可拖动就得自己接管指针事件、
 *   反向驱动 scrollLeft，反而容易和公式的文本选择打架。
 *   真正怎么滚，交给滚轮 / 触控板 / 手指，指示条只负责说明"还有内容"。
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
        })(el, host);
      }
      update(host, el);
    }
  }

  /* ---- 3. 初始化 / 切页 ------------------------------------------- */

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
