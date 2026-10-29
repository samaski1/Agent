// HTTP/1 browsers have a small connection pool per origin. Background tabs
// must release their stream so they cannot block login, assets, or API calls.
export function openVisibleEventStream(url, { onMessage, onNotification, onReconnect } = {}) {
  let source = null;
  let closed = false;
  let openedBefore = false;

  const disconnect = () => {
    if (!source) return;
    source.onopen = null;
    source.onmessage = null;
    if (onNotification) source.removeEventListener('notification', onNotification);
    source.close();
    source = null;
  };
  const connect = () => {
    if (closed || source || document.visibilityState === 'hidden' || typeof EventSource !== 'function') return;
    source = new EventSource(url, { withCredentials: true });
    source.onmessage = onMessage || null;
    if (onNotification) source.addEventListener('notification', onNotification);
    source.onopen = () => {
      if (openedBefore) onReconnect?.();
      openedBefore = true;
    };
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') disconnect();
    else connect();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', disconnect);
  window.addEventListener('pageshow', connect);
  connect();

  return {
    get readyState() { return source?.readyState ?? 2; },
    close() {
      closed = true;
      disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('pageshow', connect);
    }
  };
}
