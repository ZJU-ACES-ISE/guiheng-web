import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationRoute, canonicalRoute, documentURL, prototypePages } from '../node_modules/.cache/prototype-tests/routes.js'

const origin = 'http://localhost:5173'
test('all source pages round-trip through the application router', () => {
  for (const path of Object.keys(prototypePages)) {
    const route = `${path}?project=PRJ-001&role=viewer`
    assert.match(new URL(documentURL(route, origin)).pathname, /^\/prototypes\/[a-z]+(?:-[a-z]+)*\.html$/)
    assert.equal(applicationRoute(documentURL(route, origin), origin), canonicalRoute(route, origin))
  }
})
test('configuration links retain frozen snapshot fragments', () => {
  const route = '/configuration?task=TASK-001&from=tasks#configuration=%7B%22demo%22%3Atrue%7D'
  const url = documentURL(route, origin)
  assert.match(decodeURI(url), /configuration.html/)
  assert.equal(applicationRoute(url, origin), canonicalRoute(route, origin))
})
test('the task hall and project task list resolve to different application routes', () => {
  assert.equal(applicationRoute(documentURL('/workspace', origin), origin), '/workspace')
  assert.equal(applicationRoute(documentURL('/tasks?project=P', origin), origin), '/tasks?project=P')
})
test('V2 home, project setup and testing routes retain their distinct documents', () => {
  assert.equal(applicationRoute(documentURL('/home?role=lead', origin), origin), '/home?role=lead')
  assert.equal(applicationRoute(documentURL('/projects?project=PRJ-DEMO-106&view=setup', origin), origin), '/projects?project=PRJ-DEMO-106&view=setup')
  assert.equal(applicationRoute(documentURL('/testing?run=RUN-SHOW-106&view=diagnosis', origin), origin), '/testing?run=RUN-SHOW-106&view=diagnosis')
})
test('old project-list addresses resolve to the workbench or selected project', () => {
  assert.equal(applicationRoute(documentURL('/projects', origin), origin), '/workspace')
  assert.equal(applicationRoute(documentURL('/projects?expand=PRJ-DEMO-106', origin), origin), '/projects?project=PRJ-DEMO-106&view=setup')
  assert.equal(applicationRoute('/prototypes/project-list.html', origin), '/workspace')
  const old = '/prototypes/05-项目任务列表-高保真原型.html?view=hall&role=lead#list'
  assert.equal(applicationRoute(encodeURI(old), origin), '/workspace?role=lead#list')
})
test('cache revisions do not create duplicate routes', () => {
  assert.equal(canonicalRoute('/workspace?view=hall&ui=revision&role=lead', origin), '/workspace?role=lead')
})
test('malformed URLs, foreign origins, unrecognized documents and traversal cannot select routes', () => {
  for (const value of ['https://other.example/prototypes/execution.html',
    '/prototypes/unknown.html', '/prototypes/%E0%A4%A', '/prototypes/../login', 'javascript:alert(1)']) {
    assert.equal(applicationRoute(value, origin), null)
  }
  assert.equal(documentURL('https://other.example/workspace', origin), null)
  assert.equal(documentURL('/not-a-page', origin), null)
})

// V3 adds a document outside the V2 route set. Preserve comparison context on reload.
test('V3 history and comparison deep links retain project, cases, runs and fragment', () => {
  const route = '/history?project=PRJ-DEMO-106&case=CASE-001&run=RUN-SHOW-106&compare=RUN-002&role=lead#comparison'
  const document = documentURL(route, origin)
  assert.match(decodeURI(document), /history.html/)
  assert.equal(applicationRoute(document, origin), canonicalRoute(route, origin))
  assert.equal(applicationRoute(document + '&ui=v3', 'https://other.example'), null)
})
