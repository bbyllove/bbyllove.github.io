/* ================================================================
 * 设置面板开关 / 重置（面板与底部提示、缩放条联动）
 * ================================================================ */
import { $ } from './dom.js';
import { CONFIG_KEY, saveConfig, registerConfig } from './config.js';
import { clearGalleryBrowserData } from './gallery.js';

const panel = $('panel');
const panelToggle = $('panelToggle');
const setPanelOpen = (open) => {
  panel.classList.toggle('open', open);
  document.body.classList.toggle('panel-open', open);
  panelToggle.setAttribute('aria-label', open ? '收起面板' : '打开设置');
};
panelToggle.addEventListener('click', () =>
  setPanelOpen(!panel.classList.contains('open'))
);
$('panelClose').addEventListener('click', () => setPanelOpen(false));
const panelReset = $('panelReset');
let panelResetRunning = false;
if (panelReset) {
  panelReset.addEventListener('click', async () => {
    if (panelResetRunning) return;
    const ok = window.confirm(
      '重置会清空当前设置、首访提示、导入的相册照片与内置相册删除记录，并刷新页面。确定继续？'
    );
    if (!ok) return;
    panelResetRunning = true;
    try {
      await clearGalleryBrowserData();           // 主界面重置也要能清陈列室
      try {
        localStorage.removeItem(CONFIG_KEY);
        localStorage.removeItem('heart3d-first-hint-shown'); // 重置后重新展示首访引导
      } catch (err) {
        /* 隐私模式等场景下忽略 */
      }
    } finally {
      window.location.reload();
    }
  });
}
// 小屏与触控设备默认收起面板：手机横屏宽度可能超过 720px，但仍属于移动端，
// 不应让右侧设置面板先遮住画面（尤其影响点击四周触发放烟花）。
const isTouchLikeViewport =
  window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
if (window.innerWidth >= 720 && !isTouchLikeViewport) setPanelOpen(true);

/* ---------- 分组折叠（<details>）状态保存 ---------- */
const groupDetails = Array.from(document.querySelectorAll('details.group[data-group]'));
groupDetails.forEach((d) =>
  d.addEventListener('toggle', () => saveConfig())
);

/* ---------- 全部展开 / 全部收起（逐个触发 toggle → 状态自动保存） ---------- */
const setAllGroups = (open) => groupDetails.forEach((d) => { d.open = open; });
if ($('panelExpandAll')) $('panelExpandAll').addEventListener('click', () => setAllGroups(true));
if ($('panelCollapseAll')) $('panelCollapseAll').addEventListener('click', () => setAllGroups(false));
registerConfig({
  save: () => ({
    groups: Object.fromEntries(groupDetails.map((d) => [d.dataset.group, d.open])),
  }),
  load: (cfg) => {
    if (cfg.groups) {
      groupDetails.forEach((d) => {
        const v = cfg.groups[d.dataset.group];
        if (typeof v === 'boolean') d.open = v;
      });
    }
  },
});

export { panel, setPanelOpen };
