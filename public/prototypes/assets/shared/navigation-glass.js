'use strict';
// Figma 标题规范 (286:2164). Routing and selected state stay with each page.
(() => {
  const header = document.querySelector('.app-header');
  const nav = header?.querySelector('.global-nav');
  if (!nav || header.dataset.titleBarReady === 'true') return;
  header.dataset.titleBarReady = 'true';
  const scriptSource = document.currentScript.src;
  const asset = name => new URL(`./title-bar/${name}`, scriptSource).href;
  function image(name, className, size) {
    const img = document.createElement('img');
    img.src = asset(name);
    img.alt = '';
    img.className = className;
    img.width = img.height = size;
    return img;
  }

  header.classList.add('title-spec-header');
  nav.classList.add('liquid-glass-nav');
  const brand = image('brand.png?v=brand-cam-20261130-1', 'title-spec-brand', 120);
  brand.height = 30;
  brand.alt = '规衡AI';
  header.querySelector('.brand').replaceChildren(brand);
  const icons = {'首页': 'home', '工作台': 'workbench', '知识库': 'knowledge', '结果与报告': 'reports', '系统管理': 'system'};
  Object.entries(icons).forEach(([label, file]) => {
    const button = nav.querySelector(`[data-nav="${label}"]`);
    if (!button) return;
    button.type = 'button';
    const text = document.createElement('span');
    text.className = 'title-nav-label';
    text.textContent = label === '结果与报告' ? '报告与结果' : label;
    button.replaceChildren(
      image(`${file}-default.svg`, 'title-nav-icon title-nav-default', 24),
      image(`${file}-selected.svg`, 'title-nav-icon title-nav-selected', 24),
      text,
    );
  });

  const user = header.querySelector('.header-user');
  const avatar = document.getElementById('roleAvatar');
  if (avatar) {
    // Page renderers still update the initials; the shared portrait is decorative.
    avatar.style.backgroundImage = `url("${asset('user-avatar.png')}")`;
    avatar.setAttribute('aria-hidden', 'true');
  }
  const reviewTab = () => document.querySelector('body.is-hall #taskTabs [data-bucket="review"]');
  function showReviewTasks() {
    const tab = reviewTab();
    if (tab) {
      tab.click();
      tab.scrollIntoView({block: 'nearest'});
      tab.focus({preventScroll: true});
    } else {
      const role = document.getElementById('demoRole')?.value || 'lead';
      location.href = window.RegGaugeProjects.hall(role) + '&bucket=review';
    }
  }
  // Keep legacy runtime notifications; configuration replay uses the shared inbox.
  let notification = user.querySelector('.title-notification, [data-action="notifications"]');
  const configurationReplay = document.querySelector('#main[data-configuration-run="true"]');
  if (!notification) {
    notification = document.createElement('button');
    notification.type = 'button';
    user.prepend(notification);
  }
  if (!notification.hasAttribute('data-action') || configurationReplay) {
    notification.removeAttribute('data-action');
    notification.setAttribute('aria-label', '查看待复核项目');
    notification.addEventListener('click', showReviewTasks);
  }
  notification.classList.add('title-notification');
  notification.replaceChildren(image('notification.svg', '', 38));

  const demo = document.getElementById('demoTools');
  const panel = demo?.querySelector('.prototype-bar');
  if (panel && !demo.hidden) {
    panel.id ||= 'demoToolsPanel';
    demo.classList.add('title-spec-tools');
    const userButton = user.querySelector('.title-user-toggle') || document.createElement('button');
    userButton.type = 'button';
    userButton.className = 'title-user-toggle';
    userButton.setAttribute('aria-label', '切换演示角色');
    userButton.setAttribute('aria-controls', panel.id);
    userButton.setAttribute('aria-expanded', String(demo.open));
    userButton.replaceChildren(image('chevron.svg', '', 16));
    user.append(userButton);
    userButton.addEventListener('click', event => {
      event.stopPropagation();
      demo.open = !demo.open;
      if (demo.open) document.getElementById('demoRole')?.focus({preventScroll: true});
    });
    demo.addEventListener('toggle', () => userButton.setAttribute('aria-expanded', String(demo.open)));
    demo.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      demo.open = false;
      userButton.focus({preventScroll: true});
    });
  } else if (!window.RegGaugeLive) {
    user.querySelector('.title-user-toggle')?.remove();
  }
  if (new URLSearchParams(location.search).get('bucket') === 'review' && reviewTab()) {
    requestAnimationFrame(showReviewTasks);
  }
})();
