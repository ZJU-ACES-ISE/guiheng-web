import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://127.0.0.1:5173';
const email = process.env.AUTH_TEST_EMAIL || 'guiheng-ui-' + randomUUID().slice(0, 8) + '@example.invalid';
const password = process.env.AUTH_TEST_PASSWORD || 'Q7!' + randomBytes(18).toString('hex');
const name = '原页面验收';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const frame = page.frameLocator('iframe.prototype-document');
  const ready = () => frame.locator('html[data-business-ready="true"]').waitFor({ timeout: 45000 });
  const match = (method, path) => response =>
    response.request().method() === method && new URL(response.url()).pathname === path;
  const submit = async (method, path, action, status) => {
    const [response] = await Promise.all([page.waitForResponse(match(method, path)), action()]);
    console.log(method, path, response.status());
    assert.equal(response.status(), status);
    return response;
  };
  const button = page.locator('button[type="submit"]');
  const checkSession = async authenticated => {
    const response = await context.request.get(base + '/api/v1/auth/session');
    assert.equal(response.status(), 200);
    const value = await response.json();
    assert.equal(value.authenticated, authenticated);
    if (authenticated) assert.equal(value.user.email, email);
  };
  try {
    await page.goto(base + '/login');
    if (process.env.EXISTING_ACCOUNT !== '1') {
      await page.getByRole('tab', { name: '注册', exact: true }).click();
      await page.getByPlaceholder('你的姓名或昵称').fill(name);
      await page.getByPlaceholder('name@example.com').fill(email);
      await page.getByPlaceholder('至少 8 位，含字母和数字').fill(password);
      await page.getByPlaceholder('再次输入密码').fill(password);
      await page.getByRole('checkbox').check();
      const registered = await submit('POST', '/api/v1/auth/register', () => button.click(), 201);
      const account = (await registered.json()).user;
      assert.equal(account.email, email);
      console.log('registered email:', email, 'user id:', account.id);
      await page.getByPlaceholder('请输入密码').waitFor();
    }
    await context.clearCookies();
    await checkSession(false);
    await page.getByPlaceholder('name@example.com').fill(email);
    await page.getByPlaceholder('请输入密码').fill(password);
    const list = page.waitForResponse(match('GET', '/api/v1/projects'));
    const loggedIn = await submit('POST', '/api/v1/auth/login', () => button.click(), 200);
    assert.equal((await loggedIn.json()).user.email, email);
    assert.equal(loggedIn.request().postDataJSON().remember, true);
    const projects = await list;
    assert.equal(projects.status(), 200);
    console.log('GET /api/v1/projects', projects.status(), 'initial count:', (await projects.json()).total);
    await ready();
    await frame.locator('#newTask').waitFor();
    assert.equal(await frame.locator('.gateway-app').count(), 0);
    const restored = await submit('GET', '/api/v1/auth/session', () => page.reload(), 200);
    assert.equal((await restored.json()).user.email, email);
    await ready();
    if (process.env.CREATE_PROJECT === '1') {
      const projectName = '原页面验收 ' + randomUUID().slice(0, 8);
      await frame.locator('#newTask').click();
      await frame.locator('#newProjectName').fill(projectName);
      await frame.locator('[data-new-project-case="TC-ACC-02"]').check();
      const planned = page.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/test-cases'));
      const created = await submit('POST', '/api/v1/projects', () => frame.locator('#createProjectConfirm').click(), 201);
      const project = await created.json();
      assert.equal((await planned).status(), 200);
      const readBack = await context.request.get(base + '/api/v1/projects/' + project.id);
      assert.equal(readBack.status(), 200);
      assert.equal((await readBack.json()).name, projectName);
      console.log('project read back:', project.id);
      await page.goto(base + '/workspace');
      await ready();
      await frame.locator('#taskRows').getByText(projectName, { exact: true }).first().waitFor();
      for (const route of ['/projects?project=' + project.id, '/history?project=' + project.id,
        '/reports?project=' + project.id, '/models?project=' + project.id, '/knowledge', '/system']) {
        await page.goto(base + route);
        await ready();
      }
      await page.goto(base + '/workspace');
      await ready();
    }
    await frame.getByRole('button', { name: '账号菜单', exact: true }).click();
    const logout = frame.getByRole('button', { name: '退出登录', exact: true });
    assert.equal(await logout.innerText(), '退出登录');
    await submit('POST', '/api/v1/auth/logout', () => logout.click(), 204);
    await page.getByRole('tab', { name: '登录', exact: true }).waitFor();
    await checkSession(false);
    await page.goto(base + '/workspace');
    await page.getByRole('tab', { name: '登录', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('logout confirmed, workspace requires login');
  } catch (error) {
    const status = await frame.locator('[role="alert"]').allTextContents().catch(() => []);
    console.error('page:', new URL(page.url()).pathname, 'alerts:', status.slice(0, 2), 'errors:', errors);
    throw error;
  }
} finally {
  await browser.close();
}
