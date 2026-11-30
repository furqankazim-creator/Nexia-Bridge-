import test from 'node:test';
import assert from 'node:assert/strict';
import { localAlternative } from '../src/api/client';

test('an old Wi-Fi address falls back to localhost only when the app runs on this computer', () => {
  assert.equal(localAlternative('http://192.168.1.4:4000', 'http://localhost:8082'), 'http://localhost:4000');
  assert.equal(localAlternative('http://10.0.0.7:4000', 'http://127.0.0.1:3005'), 'http://localhost:4000');
  assert.equal(localAlternative('http://172.20.1.2:4000', 'http://localhost'), 'http://localhost:4000');
  // on a phone or a real website nothing is rewritten
  assert.equal(localAlternative('http://192.168.1.4:4000', 'http://nexia-bridge.local'), null);
  assert.equal(localAlternative('http://192.168.1.4:4000', 'https://app.example.com'), null);
  // and public addresses are never touched
  assert.equal(localAlternative('https://api.example.com', 'http://localhost:3005'), null);
  assert.equal(localAlternative('http://172.32.0.1:4000', 'http://localhost:3005'), null);
});
