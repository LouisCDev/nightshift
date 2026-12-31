import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, shift } from '../src/shift.mjs';

const svc = (desired, tags = { nightshift: 'true' }) => ({ name: 'api', desired, tags });

test('only tagged services are touched', () => {
  assert.equal(plan('park', svc(3, {})), null);
  assert.equal(plan('park', svc(3, { nightshift: 'false' })), null);
});

test('parking remembers the size and is safe to repeat', () => {
  assert.deepEqual(plan('park', svc(3)), { desired: 0, save: 3 });
  assert.equal(plan('park', svc(0)), null);
});

test('waking restores the size without overriding a manual change', () => {
  const tags = { nightshift: 'true', 'nightshift-desired': '3' };
  assert.deepEqual(plan('wake', svc(0, tags)), { desired: 3 });
  assert.equal(plan('wake', svc(1, tags)), null);
  assert.equal(plan('wake', svc(0)), null);
});

test('the size is saved before scaling, and one failure does not stop the rest', async () => {
  const calls = [];
  const result = await shift('park', {
    list: async () => [svc(2), { ...svc(1), name: 'worker' }],
    save: async (s) => { if (s.name === 'api') throw new Error('denied'); calls.push('save'); },
    scale: async () => calls.push('scale'),
  });
  assert.deepEqual(calls, ['save', 'scale']);
  assert.equal(result.failed[0].service, 'api');
  await assert.rejects(shift('destroy', { list: async () => [] }));
});
