'use strict';
// Figma 工作台-01 (263:27). Presentation only; the existing task store owns all data.
(() => {
  if (!document.body.classList.contains('is-hall')) return;
  const asset = name => `assets/05-tasks/figma-workbench/${name}`;
  document.querySelector('.skip-link').textContent = '跳到工作台';
  document.getElementById('summary').setAttribute('aria-label', '全部项目摘要');
  document.querySelector('.task-table caption').textContent = '全部项目。项目状态与顶部分类一致，技术判定和复核状态按各用例最新运行汇总。';
  document.querySelector('.task-table th:nth-child(5)').textContent = '项目状态';
  document.getElementById('tableWrap').setAttribute('aria-label', '工作台项目配置表，可横向滚动');

  const cols = [21.61, 9, 10, 12.27, 10.13, 9, 9, 10, 9];
  document.querySelectorAll('.task-table col').forEach((col, i) => { col.style.width = `${cols[i]}%`; });
  const searchIcon = document.querySelector('.search-field svg');
  const search = document.createElement('img');
  search.src = asset('search.svg');
  search.alt = '';
  search.width = search.height = 16;
  search.className = 'workbench-search-icon';
  searchIcon.replaceWith(search);

  const ownerImages = {'测试负责人 A':'owner-a.png','测试工程师 B':'owner-b.png','算法工程师 C':'owner-c.png','数据工程师 D':'owner-d.png'};
  const runImages = {'TASK-DEMO-001':'owner-a-run.png','TASK-DEMO-002':'owner-b-run.png'};
  const rows = document.getElementById('taskRows');
  function decorateOwners() {
    rows.querySelectorAll('.mini-avatar').forEach(element => {
      const file = runImages[element.closest('tr').dataset.taskRow || element.closest('tr').dataset.projectRow] || ownerImages[element.title];
      if (!file) return;
      const image = document.createElement('img');
      image.src = asset(file);
      image.alt = '';
      image.width = image.height = 26;
      element.replaceChildren(image);
      element.classList.add('has-image');
      element.setAttribute('aria-hidden', 'true');
    });
  }
  decorateOwners();
  new MutationObserver(decorateOwners).observe(rows, {childList:true});
})();
