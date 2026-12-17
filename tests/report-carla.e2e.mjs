import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const base = process.env.BASE_URL || 'http://127.0.0.1:5173';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">
  <h1>测试报告</h1><p>内部验证报告</p><section style="height:880px"><h2>1. 报告用途</h2></section>
  <section><h2>8. 证据与可追溯信息</h2><pre>fixed record</pre><h3>运行图片证据</h3>
  <figure><small>original SHA-256</small></figure><figure><small>second SHA-256</small></figure></section></html>`;
const run = { projectId: 'project', runId: 'source', finishedAt: '2026-12-10T00:00:00Z' };
const source = { execution: run, configuration: { caseConfigs: { 'TC-SEN-01': { fields: { assessment: 'sensor-blackout-dataset' } } } } };
const report = { ...run, reportId: 'result', document: { source }, title: '示例报告', range: ['TC-SEN-01'],
  kind: 'result', formats: ['html', 'pdf', 'json', 'docx'], htmlSha256: sha(html) };
const job = { jobId: 'archive', projectId: 'project', caseId: 'brake_camera_blackout', mode: 'compare',
  finishedAt: '2026-12-09T00:00:00Z', status: 'succeeded', collectionStatus: 'ready', videos: { baseline: 'a', perturb: 'b' } };
const skip = [{ projectId: 'other' }, { caseId: 'other' }, { finishedAt: '2026-12-11T00:00:00Z' },
  { status: 'failed' }, { collectionStatus: 'pending' }, { videos: { perturb: 'b' } }].map((item,i) => ({ ...job, ...item, jobId: 'skip'+i }));
const root = '/api/v1/carla-jobs/archive/keyframes';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], calls = [];
  page.on('pageerror', error => errors.push(error.message));
  // Generate two distinct JPEG fixtures locally. No backend records are read or changed.
  const bytes = await page.evaluate(() => ['white','black'].map(color => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0,0,300,150);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }));
  const files = { baseline: Buffer.from(bytes[0],'base64'), perturb: Buffer.from(bytes[1],'base64') };
  let mode;
  await page.route('**/report-test?*', route => route.fulfill({ contentType:'text/html; charset=utf-8', body:`
    <main id="main"></main><dialog id="reportDetailDialog"><h2 id="reportDetailTitle"></h2>
    <div id="reportDetailBody"></div><footer id="reportDetailFooter"></footer></dialog>
    <style>iframe{width:950px;height:500px}</style>` }));
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    calls.push(path+url.search);
    if(path==='/api/v1/v3-reports/result')return route.fulfill({json:{...report,
      ...(mode==='unrelated'?{range:['TC-ACC-02']}:{}),
      ...(mode==='pdf'?{formats:['pdf']}:{}),
    }});
    if(path.endsWith('/preview')||path.endsWith('/downloads/html')){
      if(mode==='forbidden'&&path.includes('/downloads/'))return route.fulfill({status:403,json:{message:'无权限'}});
      return route.fulfill({contentType:'text/html',body:mode==='invalid-report'?html+'x':html});
    }
    if(path==='/api/v1/projects/project/carla-jobs'){
      const pageNumber=Number(url.searchParams.get('page'));
      const items=pageNumber===1?skip:[{...job,jobId:'older',finishedAt:'2026-12-01T00:00:00Z'},job];
      return route.fulfill({json:{items,page:pageNumber,total:mode==='none'?skip.length:skip.length+2,pageSize:skip.length}});
    }
    if(path===root){
      const run=url.searchParams.get('run'), video=sha(run), image=files[run];
      return route.fulfill({json:{jobId:'archive',run,sourceVideoSha256:video,items:[{
        selection:'middle',timeSeconds:run==='baseline'?1.5:3.5,keyframeId:run,imageUrl:root+'/'+run+'/image',
        jobId:'archive',run,sha256:sha(image),sizeBytes:image.length,
        sourceVideoSha256:mode==='mismatch'&&run==='perturb'?sha('other'):video,
      }]}});
    }
    for(const phase of Object.keys(files)){
      if(path===root+'/'+phase+'/image')return route.fulfill({contentType:'image/jpeg',
        body:mode==='invalid-image'&&phase==='perturb'?Buffer.alloc(files[phase].length):files[phase]});
    }
    errors.push(path);
    return route.abort();
  });
  async function open(value){
    mode=value;calls.length=0;
    await page.goto(base+'/report-test?project=project');
    await page.addScriptTag({url:base+'/prototypes/assets/08-reports/report-backend.js'});
    await page.evaluate(async()=>{
      const {api,verifiedFile,download}=await import('/src/features/gateway/api.ts');
      const {request}=await import('/src/features/integration/api.ts');
      window.RegGaugeLive={api,verifiedFile,download,request,role:'lead'};
      window.RegGaugeProjects={esc:String,selectGlobal(){},nav:()=>'',withUIVersion:v=>v};
      window.RegGaugeReports={url:()=>'/'};
      await window.RegGaugeReportBackend.show('result');
    });
  }
  const frame=page.frameLocator('#liveReportPreview');
  const downloads=page.locator('[data-live-detail="download"]');
  const copy=page.locator('[data-live-format="illustrated"]');
  const save=async button=>{
    const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
    return readFile(await file.path());
  };
  await open('ready');
  await frame.locator('#carla-scenes').waitFor();
  assert.equal(await page.locator('#liveReportPreview').getAttribute('sandbox'),'');
  assert.equal(await page.locator('.report-toc a').count(),2);
  await page.locator('.report-toc a').last().click();
  await frame.locator('#carla-scenes').evaluate(e=>{if(e.getBoundingClientRect().top>100)throw Error('chapter jump failed');});
  const shots=frame.locator('#carla-scenes img');
  assert.deepEqual(await shots.evaluateAll(images=>images.map(n=>n.src.split(',')[1])),bytes);
  assert.deepEqual(await frame.locator('.scene-grid figcaption').allTextContents(),['基准轮1.50 秒','黑屏扰动轮3.50 秒']);
  assert.ok((await frame.locator('#carla-scenes').textContent()).includes('不计入本次数据集指标'));
  await shots.first().click();
  assert.ok(await frame.locator('#scene-expand').isChecked());
  await frame.locator('.dataset-figures summary').click();
  assert.equal(await frame.locator('.dataset-figures figure:visible').count(),2);
  assert.equal(await frame.locator('pre').innerText(),'fixed record');
  console.log('PASS selected the correct project, case and completed comparison before the source run across pages');
  await downloads.click();
  assert.equal(await page.locator('[data-live-format]').count(),5);
  assert.equal(sha(await save(page.locator('[data-live-format="html"]'))),report.htmlSha256);
  const exported=(await save(copy)).toString();
  assert.ok(exported.includes('original SHA-256')&&exported.includes('second SHA-256'));
  const offline=await browser.newPage({javaScriptEnabled:false});
  await offline.context().setOffline(true);
  await offline.setContent(exported);
  assert.deepEqual(await offline.locator('#carla-scenes img').evaluateAll(nodes=>nodes.map(n=>n.naturalWidth)),[300,300]);
  await offline.close();
  console.log('PASS sandbox, zoom, original evidence, unchanged original HTML and offline illustrated copy');
  for(const scenario of ['none','unrelated','mismatch','invalid-image']){
    await open(scenario);
    await frame.getByText('运行图片证据',{exact:true}).waitFor();
    assert.equal(await frame.locator('#carla-scenes').count(),0);
    if(scenario==='unrelated')assert.equal(calls.some(url=>url.includes('carla-jobs')),false);
    if(scenario==='mismatch')assert.equal(calls.includes(root+'/perturb/image'),false);
    if(scenario==='invalid-image'){
      mode='ready';
      await page.getByText('重新加载截图').click();
      await frame.locator('#carla-scenes').waitFor();
    }else{
      await downloads.click();
      assert.equal(await copy.count(),0);
    }
  }
  console.log('PASS missing archive, unrelated report, video mismatch, corrupt bytes, retry');
  await open('invalid-report');
  assert.ok(await page.locator('#liveReportPreview').isHidden());
  assert.equal(calls.some(url=>url.includes('carla-jobs')),false);
  await open('pdf');
  await downloads.click();
  assert.equal(await copy.count(),0);
  await open('forbidden');
  await downloads.click();
  await copy.click();
  await page.getByText('无权限',{exact:false}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS invalid report and format or download permission restrictions');
} finally {
  await browser.close();
}
