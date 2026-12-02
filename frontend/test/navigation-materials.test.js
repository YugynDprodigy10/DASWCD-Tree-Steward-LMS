import test from 'node:test';
import assert from 'node:assert/strict';
import { readRoute, routeSearch, setAvailableModuleIds } from '../src/navigation/route.js';
import { formatScore } from '../src/quiz/policy.js';
import { fileError, MAX_PDF_BYTES, MAX_VIDEO_BYTES, saveMaterial } from '../src/materials/service.js';
import { apiRequest } from '../src/api/client.js';
import { demoQuizzes, demoSave, submitDemoAttempt } from '../src/quiz/service.js';
import { initialLessonContent, lessonSummary, plainTextHtml, sanitizeLessonHtml, storedLessonContent } from '../src/materials/content.js';

test('URLs preserve module, quiz, builder and preview; invalid routes get safe defaults', () => {
  const route = { moduleId: 4, page: 'Quizzes', quizId: 'quiz/one', builderId: '12', preview: true };
  assert.deepEqual(readRoute(routeSearch(route)), route);
  assert.equal(readRoute('?module=999&page=Anything').moduleId, 1, 'unknown modules open the first module');
  assert.equal(readRoute('?module=2.5&page=Anything').page, 'Home');
});

test('scores are shown as points and a percentage', () => {
  assert.equal(formatScore({ score: 3, maxScore: 4 }), '3 / 4 points (75%)');
  assert.equal(formatScore({ score: 0, maxScore: 0 }), '0 / 0 points');
});

test('file validation rejects empty, unsupported, and oversized files', async () => {
  // pdfs and videos have different limits (100 MB and 500 MB)
  assert.equal(fileError({ type: 'application/pdf', size: MAX_PDF_BYTES }), '');
  assert.equal(fileError({ type: 'video/mp4', size: MAX_VIDEO_BYTES }), '');
  assert.equal(fileError({ type: 'video/webm', size: 10 }), '');
  for (const file of [
    null,
    { type: 'text/html', size: 10 },
    { type: 'video/mp4', size: 0 },
    { type: 'application/pdf', size: MAX_PDF_BYTES + 1 },
    { type: 'application/pdf', size: 200 * 1024 * 1024 }, // a pdf doesn't get the video limit
    { type: 'video/mp4', size: MAX_VIDEO_BYTES + 1 },
  ]) {
    assert.ok(fileError(file));
  }
  await assert.rejects(saveMaterial({ id: 1 }, 2, {}, null, () => {}), /not connected/);
});

test('lesson content retains mixed text and PDF order and removes unsafe markup', () => {
  const source = [
    { id: 'intro', type: 'text', html: '<h2 onclick="bad()">Intro</h2><script>alert(1)</script><p><strong>Read</strong></p>' },
    { id: 'guide', type: 'pdf', name: 'guide.pdf', blob: new Blob(['pdf']) },
    { id: 'notes', type: 'text', html: '<p>After the guide</p>' },
  ];
  const stored = storedLessonContent(source);
  assert.deepEqual(stored.map(({ type }) => type), ['text', 'pdf', 'text']);
  assert.equal(stored[0].html, '<h2>Intro</h2><p><strong>Read</strong></p>');
  assert.equal(stored[1].blob.size, 3);
  assert.equal(lessonSummary(source), 'Intro Read');
});

test('legacy materials can be edited and plain text is safely converted for the lesson view', () => {
  const legacy = initialLessonContent({ description: 'First line\nSecond <line>', resource: { kind: 'pdf', name: 'guide.pdf', url: 'blob:old', blob: new Blob(['pdf']) } });
  assert.deepEqual(legacy.map(({ type }) => type), ['text', 'pdf']);
  assert.match(legacy[0].html, /&lt;line&gt;/);
  assert.equal(legacy[1].blob.size, 3);
  assert.equal(sanitizeLessonHtml('<img src=x onerror=alert(1)><p>safe</p><iframe>bad</iframe>'), '<p>safe</p>');
  assert.match(plainTextHtml('<script>'), /&lt;script&gt;/);
});

test('demo quizzes are taken once, keep the score, and reject stale questions', () => {
  const original = globalThis.localStorage;
  const data = new Map();
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    const quiz = demoSave({ ...demoQuizzes()[0] });
    assert.equal(quiz.questions[0].points, 1);
    const correct = { q1: 'c1' };
    const correctAttempt = submitDemoAttempt(quiz, correct);
    assert.equal(correctAttempt.score, 1);
    assert.equal(correctAttempt.maxScore, 1);
    assert.equal(demoQuizzes()[0].attempts.length, 1);
    assert.throws(() => submitDemoAttempt(quiz, { q1: 'c2' }), /already taken/);
    assert.throws(() => submitDemoAttempt({ ...quiz, questions: [] }, correct), /changed/);
  } finally { globalThis.localStorage = original; }
});

test('401 requests prompt reauthentication; 403 keeps the session and reports permissions', async () => {
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const events = [];
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  try {
    const user = { id: 1, getAccessTokenSilently: async () => 'test-token' };
    let sentHeaders;
    globalThis.fetch = async (url, options) => { sentHeaders = options.headers; return { status: 401, ok: false, json: async () => ({ error: 'Expired' }) }; };
    await assert.rejects(apiRequest(user, '/quizzes/1'), /sign in again/);
    assert.equal(sentHeaders.Authorization, 'Bearer test-token');
    assert.equal('X-User-Id' in sentHeaders, false);
    assert.deepEqual(events, ['session-expired']);
    globalThis.fetch = async () => ({ status: 403, ok: false, json: async () => ({ error: 'Not assigned to module' }) });
    await assert.rejects(apiRequest(user, '/quizzes/1'), /Not assigned/);
    assert.equal(events.length, 1);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.window = previousWindow;
  }
});

test('links to modules beyond the sample list survive while the module list loads', async () => {
  const { setAvailableModuleIds } = await import('../src/navigation/route.js');
  try {
    setAvailableModuleIds('pending');
    assert.equal(readRoute('?module=15&page=Home').moduleId, 15);
    setAvailableModuleIds([1, 15]);
    assert.equal(readRoute('?module=15&page=Home').moduleId, 15);
    assert.equal(readRoute('?module=3&page=Home').moduleId, 1, 'a module not in the list falls back to the first module');
  } finally {
    setAvailableModuleIds(null);
  }
});


test('admin progress counts finished modules and averages module grades', async () => {
  const { summarizeProgress, moduleComplete } = await import('../src/gradebook/summary.js');
  const modules = [
    { moduleId: 1, quizCount: 2, students: [
      { studentId: 7, name: 'Bea', email: 'b@example.com', completedQuizCount: 2, grade: 80 },
      { studentId: 8, name: 'Al', email: 'a@example.com', completedQuizCount: 1, grade: null },
    ] },
    { moduleId: 2, quizCount: 1, students: [
      { studentId: 7, name: 'Bea', email: 'b@example.com', completedQuizCount: 1, grade: 95 },
    ] },
    { moduleId: 3, quizCount: 0, students: [
      { studentId: 8, name: 'Al', email: 'a@example.com', completedQuizCount: 0, grade: null },
    ] },
  ];
  const [al, bea] = summarizeProgress(modules);
  assert.deepEqual([al.name, al.enrolled, al.completed, al.average], ['Al', 2, 0, null]);
  assert.deepEqual([bea.name, bea.enrolled, bea.completed, bea.average], ['Bea', 2, 2, 87.5]);
  assert.equal(moduleComplete(modules[2], modules[2].students[0]), false, 'no quizzes is not complete');
});

test('with no module in the address, people start at the first module they can open', () => {
  try {
    setAvailableModuleIds(null);
    assert.equal(readRoute('').moduleId, 1, 'demo: Week 1');
    setAvailableModuleIds(null, 2);
    assert.equal(readRoute('').moduleId, 2, 'demo instructor: their sample Week 2');
    setAvailableModuleIds([3, 4, 6]);
    assert.equal(readRoute('').moduleId, 3, 'Week 1 hidden: the first module they can see');
    assert.equal(readRoute('?module=1').moduleId, 3, 'a module they cannot open falls back the same way');
    setAvailableModuleIds([1, 4, 6], 4);
    assert.equal(readRoute('').moduleId, 4, 'an instructor starts in the module they teach');
    assert.equal(readRoute('?module=6').moduleId, 6, 'the address still wins');
    setAvailableModuleIds([1, 4], 9);
    assert.equal(readRoute('').moduleId, 1, 'a preferred module they cannot open is ignored');
  } finally {
    setAvailableModuleIds(null);
  }
});
