'use strict';
(() => {
 const P=RegGaugeProjects,$=id=>document.getElementById(id),query=new URLSearchParams(location.search);
 let role=['lead','engineer','viewer'].includes(query.get('role'))?query.get('role'):'lead';
 function render(){P.selectGlobal('首页');document.title='规衡 AI · 首页';$('main').innerHTML='<h1 class="sr-only">首页暂未开发</h1>';$('demoRole').value=role;$('roleName').textContent={lead:'测试负责人 A',engineer:'测试工程师 B',viewer:'只读查看者 C'}[role];}
 $('demoRole').addEventListener('change',event=>{role=event.target.value;render();});
 document.addEventListener('click',event=>{const nav=event.target.closest('[data-nav]');if(!nav)return;const routes={'首页':P.home,'工作台':P.hall,'知识库':P.knowledge,'结果与报告':P.center,'系统管理':P.system};if(routes[nav.dataset.nav])location.href=routes[nav.dataset.nav](role);});
 render();
})();
