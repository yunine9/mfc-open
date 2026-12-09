/** 在宿主接入层连接演示状态与全屏，保留固定版本的上游文件不变。 */
export function withArchifyPresentation(html: string, nodeDetails = false, compact = false): string {
  const styles = `<style media="screen">
    html:not([data-present="true"]) body { padding: .75rem; }
    html:not([data-present="true"]) .container {
      display: flex; flex-direction: column; max-width: none; height: calc(100dvh - 1.5rem);
    }
    html:not([data-present="true"]) .diagram-container {
      display: flex; flex: 1 1 0; min-height: 0; padding: .75rem;
      padding-bottom: calc(.75rem + var(--archify-nav-reserve));
    }
    html:not([data-present="true"]) .diagram-container > svg { width: 100%; height: 100%; min-width: 0; }
    ${compact ? `
    /* 普通阅读按内容排版，避免 iframe 高度与图内工具条的动态留白互相驱动。 */
    html:not([data-present="true"]) .container { height: auto; }
    html:not([data-present="true"]) .diagram-container { display: block; flex: none; padding-bottom: .75rem; overflow: auto; }
    html:not([data-present="true"]) .container .diagram-container > svg {
      height: auto; min-width: var(--mfc-archify-min-width); min-height: var(--mfc-archify-min-height);
    }
    html:not([data-present="true"]) .diagram-nav {
      position: static; width: fit-content; margin: 12px 0 0 auto; display: flex;
    }
    ` : ''}
  </style>`;
  const detailStyles = nodeDetails ? '<style>.cards{display:none!important}html:not([data-present="true"]) #focus-chip{display:none!important}</style>' : '';
  const bridge = `<script>
(() => {
  const root = document.documentElement;
  const sendNode = event => {
    const node = event.target.closest?.('[data-node-id]');
    if (node) parent.postMessage({type:'mfc:archify-node', id:node.getAttribute('data-node-id')}, '*');
  };
  document.addEventListener('click', sendNode);
  document.addEventListener('keydown', event => { if(event.key==='Enter'||event.key===' ') sendNode(event); });
  const svg = document.querySelector('.diagram-container > svg');
  if (svg && ${compact}) {
    // 与宿主布局预留的文字空间一致，字号属于图的排版，不改变查看倍率。
    for (const label of svg.querySelectorAll('text[data-node-label]')) {
      const node = label.closest('[data-node-id]');
      const box = node.querySelector('rect.c-mask');
      if (!box) continue;
      label.style.fontSize = '20px';
      label.setAttribute('y', box.y.baseVal.value + box.height.baseVal.value / 2 - 6);
      const summary = node.querySelector('text[data-detail="context"]');
      if (summary) {
        summary.style.fontSize = '18px';
        summary.setAttribute('y', box.y.baseVal.value + box.height.baseVal.value / 2 + 22);
      }
    }
    for (const group of svg.querySelectorAll('g[data-edge-id]')) {
      const label = group.querySelector('text');
      const mask = group.querySelector('rect.c-mask');
      if (!label || !mask) continue;
      label.style.fontSize = '18px';
      const bounds = label.getBBox();
      mask.setAttribute('x', bounds.x - 6); mask.setAttribute('y', bounds.y - 3);
      mask.setAttribute('width', bounds.width + 12); mask.setAttribute('height', bounds.height + 6);
    }
    // 以实际字号设下限：模块名至少16px，摘要和连线至少14px。
    // 布局优先在服务端收紧；过宽的原图可以滚动，不能为塞满窗口缩成小字。
    const original = { width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height };
    const canvas = svg.parentElement;
    const minimumScale = Math.max(16 / 20, 14 / 18);
    svg.style.setProperty('--mfc-archify-min-width', Math.ceil(original.width * minimumScale) + 'px');
    svg.style.setProperty('--mfc-archify-min-height', Math.ceil(original.height * minimumScale) + 'px');
    // 高度由内容单向决定，不把 iframe 视口或工具条探测中的临时留白算回去。
    const container = canvas.closest('.container');
    let reportedHeight = 0;
    const resize = () => {
      if (!container || root.getAttribute('data-present') === 'true') return;
      const height = Math.ceil(container.getBoundingClientRect().height +
        parseFloat(getComputedStyle(document.body).paddingTop) + parseFloat(getComputedStyle(document.body).paddingBottom));
      if (height !== reportedHeight) {
        reportedHeight = height;
        parent.postMessage({type:'mfc:archify-size', height}, '*');
      }
    };
    if (container) new ResizeObserver(resize).observe(container);
    resize();
  }
  const view = window.Archify && window.Archify.view;
  if (svg && view) {
    const notifyZoom = () => parent.postMessage({type:'mfc:archify-zoom', scale:view.state().scale}, '*');
    new MutationObserver(notifyZoom).observe(svg, {attributes:true, attributeFilter:['data-view-scale']});
    window.addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'mfc:archify-view') return;
      if (event.data.action === 'in') view.zoomIn();
      else if (event.data.action === 'out') view.zoomOut();
      else if (event.data.action === 'fit') { view.reset(); svg.parentElement.scrollTo(0, 0); }
    });
    requestAnimationFrame(notifyZoom);
  }
  const presentation = window.Archify && window.Archify.presentation;
  if (!presentation) return;
  const active = () => root.getAttribute('data-present') === 'true';
  const notify = value => parent.postMessage({ type: 'mfc:archify-presentation', active: value }, '*');
  let nativeEntered = false;
  const exit = () => {
    presentation.exit();
    notify(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  new MutationObserver(() => {
    if (!active()) { exit(); return; }
    // MutationObserver 仍在点击/F 键的用户激活期内；原生全屏由图所在文档申请。
    if (!root.requestFullscreen || !document.fullscreenEnabled) { notify(true); return; }
    root.requestFullscreen().then(() => {
      if (!active()) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
    }).catch(() => { if (active()) notify(true); });
  }).observe(root, { attributes: true, attributeFilter: ['data-present'] });
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) nativeEntered = true;
    else if (nativeEntered) { nativeEntered = false; exit(); }
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active()) {
      event.preventDefault(); event.stopImmediatePropagation(); exit();
    } else if (event.key === 'Escape') notify(false);
  }, true);
  window.addEventListener('message', event => {
    if (event.source === parent && event.data && event.data.type === 'mfc:archify-exit') exit();
  });
})();
</script>`;
  return html.replace(/<\/head>/i, styles + detailStyles + '</head>').replace(/<\/body>/i, bridge + '</body>');
}
