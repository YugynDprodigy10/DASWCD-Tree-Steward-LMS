import test from 'node:test';
import assert from 'node:assert/strict';
import { courseNotOpen, courseNotOpenCopy, showCourseNotOpen } from '../src/course/notOpen.js';

test('a signed-in person with no modules gets the course-not-open screen', () => {
  assert.equal(courseNotOpen({ signedIn: true, ready: true, moduleCount: 0 }), true);
  assert.equal(courseNotOpen({ signedIn: true, ready: true, moduleCount: 1 }), false);
  assert.equal(courseNotOpen({ signedIn: true, ready: false, moduleCount: 0 }), false, 'not while still loading');
  assert.equal(courseNotOpen({ signedIn: false, ready: true, moduleCount: 0 }), false, 'demo views keep sample modules');
});

test('the empty screen replaces Home, and a load error replaces every page', () => {
  assert.equal(showCourseNotOpen({ notOpen: true, page: 'Home', error: '' }), true);
  assert.equal(showCourseNotOpen({ notOpen: true, page: 'My progress', error: '' }), false);
  assert.equal(showCourseNotOpen({ notOpen: true, page: 'My progress', error: 'Service unavailable.' }), true);
  assert.equal(showCourseNotOpen({ notOpen: false, page: 'Home', error: '' }), false);
});

test('wording fits students, instructors, admins and load errors', () => {
  assert.equal(courseNotOpenCopy('student').title, 'Your course hasn’t opened yet');
  assert.equal(courseNotOpenCopy('student').action, 'Check again');
  assert.equal(courseNotOpenCopy('instructor').title, 'No modules are available to you yet');
  assert.equal(courseNotOpenCopy('admin').title, 'There are no active modules');
  const failed = courseNotOpenCopy('student', 'Service unavailable.');
  assert.equal(failed.title, 'We couldn’t load your course');
  assert.equal(failed.action, 'Try again');
});
