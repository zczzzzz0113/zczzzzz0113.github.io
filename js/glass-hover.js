/* glass-hover.js — 液态玻璃按钮的指针交互
 *
 * 做什么：把鼠标在玻璃按钮内的实时位置写进 CSS 变量 --cl-mx / --cl-my，
 * 让 velorah.css 里的聚光高光（radial-gradient）跟着光标走。
 *
 * 为什么不用 JS 直接改背景：渐变里没法做"跟着鼠标"的过渡，
 * 交给 CSS 变量 + 事件委托最省事，也不用给每个按钮挂监听。
 *
 * 事件委托的原因：swup 切页会换掉整棵 #swup 的 DOM，按钮是重建的。
 * 监听挂在 document 上，元素换了也不用重新绑。
 *
 * 注意：本脚本经 inject.head 注入，主题会给 <script> 自动加上
 * data-swup-reload-script —— 每次 swup 切页都会重新执行本文件。
 * 因此用 window.__clGlassHover 单例保证只初始化一次。
 */
(function () {
  if (window.__clGlassHover) return;
  window.__clGlassHover = true;

  var SEL = '.liquid-glass, .navbar-list .navbar-item';
  var current = null; // 当前被照亮的那一个玻璃元件
  var raf = 0;
  var pending = null;

  function setXY(el, x, y) {
    el.style.setProperty('--cl-mx', x + 'px');
    el.style.setProperty('--cl-my', y + 'px');
  }

  function reset(el) {
    if (!el) return;
    // 挪到画面外：聚光层随即消失（CSS 里默认就是 -240px）
    el.style.setProperty('--cl-mx', '-240px');
    el.style.setProperty('--cl-my', '-240px');
  }

  function onMove(e) {
    pending = e;
    if (raf) return;
    raf = window.requestAnimationFrame(function () {
      raf = 0;
      var ev = pending;
      if (!ev) return;
      var t = ev.target;
      var el = t && t.closest ? t.closest(SEL) : null;
      if (el !== current) {
        reset(current); // 换到别的元件了，先把上一个的灯关掉
        current = el;
      }
      if (!el) return;
      var r = el.getBoundingClientRect();
      setXY(el, ev.clientX - r.left, ev.clientY - r.top);
    });
  }

  document.addEventListener('pointermove', onMove, { passive: true });
  // 指针整个离开文档时收灯
  document.addEventListener('pointerleave', function (e) {
    if (e.relatedTarget === null) {
      reset(current);
      current = null;
    }
  }, { passive: true });
})();
