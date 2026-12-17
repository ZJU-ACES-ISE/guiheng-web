'use strict';

window.RegGaugeSuiteSteps = {
  mount(root, initial = 1, hooks = {}) {
    const layout = root.querySelector('.flow-layout');
    const body = layout.querySelector('.flow-main-panel');
    const panels = body.querySelectorAll('[data-suite-panel]');
    const nav = document.createElement('nav');
    nav.className = 'flow-stepper';
    nav.setAttribute('aria-label', '测试配置步骤');
    layout.before(nav);
    const footer = document.createElement('div');
    footer.className = 'flow-step-footer';
    footer.innerHTML = '<button type="button" data-suite-back>上一步</button><span role="status"></span><button type="button" class="primary" data-suite-next>下一步 →</button>';
    body.append(footer);

    let steps, current;
    const position = step => steps.findIndex(([id]) => id === step);

    function display(step, focus) {
      const index = Math.max(0, position(step));
      current = steps[index][0];
      for (const panel of panels) panel.hidden = Number(panel.dataset.suitePanel) !== current;
      for (const [i, tab] of [...nav.querySelectorAll('button')].entries()) {
        if (i === index) tab.setAttribute('aria-current', 'step');
        else tab.removeAttribute('aria-current');
      }
      footer.querySelector('[data-suite-back]').disabled = index === 0;
      footer.querySelector('[data-suite-next]').hidden = index === steps.length - 1;
      footer.querySelector('span').textContent = (index + 1) + ' / ' + steps.length;
      if (focus) nav.querySelector('[aria-current="step"]').focus();
    }

    function setSteps(next, step = current) {
      steps = next;
      nav.innerHTML = steps.map(([, label], index) =>
        `<button type="button" data-suite-go="${index + 1}"><span>${index + 1}</span><b>${label}</b></button>`,
      ).join('');
      display(step, false);
    }

    function navigate(index) {
      const next = steps[index]?.[0];
      if (!next || next === current || hooks.beforeChange?.(current, next) === false) return;
      display(next, true);
      hooks.afterChange?.(current);
    }

    nav.addEventListener('click', event => {
      const tab = event.target.closest('[data-suite-go]');
      if (tab) navigate(Number(tab.dataset.suiteGo) - 1);
    });
    footer.addEventListener('click', event => {
      if (event.target.closest('[data-suite-next]')) navigate(position(current) + 1);
      if (event.target.closest('[data-suite-back]')) navigate(position(current) - 1);
    });
    body.addEventListener('invalid', event => {
      const panel = event.target.closest('[data-suite-panel]');
      if (panel) display(Number(panel.dataset.suitePanel), false);
    }, true);
    setSteps(hooks.steps || [[1, '执行方式与模型'], [2, '数据与标注'], [3, '参数与判定'], [4, '检查并启动']], initial);
    return {
      get step() { return current; },
      setSteps,
      show(step) { display(step, true); },
      reveal(control) {
        const panel = control?.closest('[data-suite-panel]');
        if (!panel) return;
        display(Number(panel.dataset.suitePanel), false);
        requestAnimationFrame(() => control.focus());
      },
    };
  },
};
