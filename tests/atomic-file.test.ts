import test from 'node:test';
import assert from 'node:assert/strict';
import { renameWithRetry } from '../gateway/atomic-file.ts';

test('Windows atomic replacement retries transient file locks and then succeeds', async () => {
  let attempts = 0;
  await renameWithRetry('temporary.json', 'job.json', async () => {
    attempts++;
    if (attempts < 3) throw Object.assign(new Error('File is temporarily locked'), { code: 'EPERM' });
  }, 'win32');
  assert.equal(attempts, 3);
});

test('Windows atomic replacement propagates permanent errors and non-Windows errors immediately', async () => {
  let attempts = 0;
  const permissionError = Object.assign(new Error('Access denied'), { code: 'EACCES' });
  await assert.rejects(renameWithRetry('temporary.json', 'job.json', async () => {
    attempts++;
    throw permissionError;
  }, 'win32'), error => error === permissionError);
  assert.equal(attempts, 6);

  attempts = 0;
  await assert.rejects(renameWithRetry('temporary.json', 'job.json', async () => {
    attempts++;
    throw permissionError;
  }, 'linux'), error => error === permissionError);
  assert.equal(attempts, 1);
});
