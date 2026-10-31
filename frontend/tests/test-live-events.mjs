import assert from 'node:assert/strict';
import { openVisibleEventStream } from '../src/services/liveEvents.js';

const originals = { document: globalThis.document, window: globalThis.window, EventSource: globalThis.EventSource };
const streams = [];
class FakeSource extends EventTarget {
  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.readyState = 0;
    streams.push(this);
  }
  close() { this.readyState = 2; }
  open() { this.readyState = 1; this.onopen?.(); }
}

try {
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  globalThis.window = new EventTarget();
  globalThis.EventSource = FakeSource;
  let notifications = 0;
  let reconnects = 0;
  const messages = [];
  const connection = openVisibleEventStream('/api/data/events?tabId=private-tab', {
    onNotification: () => notifications++,
    onMessage: event => messages.push(event.data),
    onReconnect: () => reconnects++
  });
  assert.equal(streams.length, 0, 'Loading a background tab must not occupy a connection');
  assert.equal(connection.readyState, 2);
  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(streams.length, 1);
  assert.equal(streams[0].url, '/api/data/events?tabId=private-tab');
  assert.equal(streams[0].options.withCredentials, true);
  streams[0].open();
  assert.equal(reconnects, 0, 'First connection needs no extra full refresh');
  assert.equal(connection.readyState, 1);
  streams[0].dispatchEvent(new Event('notification'));
  streams[0].onmessage({ data: 'workspace-revision' });
  assert.equal(notifications, 1);
  assert.deepEqual(messages, ['workspace-revision']);

  document.visibilityState = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(streams[0].readyState, 2, 'Hidden tabs release their live connection');
  assert.equal(streams[0].onmessage, null);
  streams[0].dispatchEvent(new Event('notification'));
  assert.equal(notifications, 1, 'Closed streams cannot dispatch stale notifications');
  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  streams[1].open();
  assert.equal(reconnects, 1, 'Returning to a tab refreshes updates missed while hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(streams.length, 2, 'Visibility events do not create duplicate connections');

  window.dispatchEvent(new Event('pagehide'));
  assert.equal(streams[1].readyState, 2);
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(streams.length, 3, 'Back-forward cache restoration reconnects the page');
  connection.close();
  assert.equal(streams[2].readyState, 2);
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(streams.length, 3, 'Unmounted pages cannot reconnect');

  globalThis.EventSource = undefined;
  const unsupported = openVisibleEventStream('/api/data/events');
  assert.equal(unsupported.readyState, 2, 'Unsupported browsers can use the polling fallback');
  unsupported.close();
  console.log('PASS: background tabs release streams, foreground tabs reconnect, and cleanup preserves tab scope.');
} finally {
  Object.assign(globalThis, originals);
}
