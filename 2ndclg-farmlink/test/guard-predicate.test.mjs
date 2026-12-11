import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessRole, landingForRole, normaliseRole } from '../src/system/guardPredicate.js';

test('a role can enter its own zone', () => {
  assert.equal(canAccessRole('FARMER', 'FARMER'), true);
  assert.equal(canAccessRole('buyer', 'BUYER'), true);
});

test('a role cannot enter another role zone', () => {
  assert.equal(canAccessRole('BUYER', 'FARMER'), false);
  assert.equal(canAccessRole('FPO', 'ADMIN'), false);
});

test('ADMIN is oversight and may read every zone', () => {
  for (const zone of ['FARMER', 'FPO', 'BUYER', 'ADMIN']) {
    assert.equal(canAccessRole('ADMIN', zone), true);
  }
});

test('unknown or missing roles are denied and land on login', () => {
  assert.equal(normaliseRole(''), null);
  assert.equal(canAccessRole(null, 'FARMER'), false);
  assert.equal(canAccessRole('hacker', 'FARMER'), false);
  assert.equal(landingForRole('hacker'), '/login');
});

test('bounced users land on their own dashboard', () => {
  assert.equal(landingForRole('fpo'), '/fpo/dashboard');
  assert.equal(landingForRole('ADMIN'), '/admin/dashboard');
});
