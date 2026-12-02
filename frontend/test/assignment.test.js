import test from 'node:test';
import assert from 'node:assert/strict';
import { readOnlyNotice } from '../src/course/assignment.js';

const modules = [{ id: 1 }, { id: 2 }, { id: 3, assigned: true }, { id: 5, assigned: true }, { id: 7 }];

test('the read-only note names the modules the instructor actually teaches', () => {
  assert.deepEqual(readOnlyNotice([{ id: 1 }, { id: 4, assigned: true }]), {
    text: 'This module is read-only. You teach Week 4.', target: 4, action: 'Open my module →',
  });
  assert.deepEqual(readOnlyNotice(modules), {
    text: 'This module is read-only. You teach Weeks 3 and 5.', target: 3, action: 'Open Week 3 →',
  });
  assert.equal(readOnlyNotice([...modules, { id: 9, assigned: true }]).text, 'This module is read-only. You teach Weeks 3, 5 and 9.');
});

test('instructors with no module get no button; the demo instructor teaches Week 2', () => {
  assert.equal(readOnlyNotice([{ id: 1 }, { id: 2 }]).target, null);
  assert.match(readOnlyNotice([{ id: 1 }]).text, /aren't assigned to a module yet/);
  assert.equal(readOnlyNotice([{ id: 1 }, { id: 2 }, { id: 3 }], { demo: true }).text, 'This module is read-only. You teach Week 2.');
});
