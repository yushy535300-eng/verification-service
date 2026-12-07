(() => {
  const service = new URL(document.currentScript.src).origin;
  function open({ session, timeoutMs = 300000 }) {
    if (typeof session !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(session)) {
      return Promise.reject(new Error('invalid_session'));
    }
    const channel = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
    const url = new URL('/demo', service);
    url.hash = new URLSearchParams({session, channel, caller:location.origin}).toString();
    const popup = window.open(url, 'verify-'+channel, 'popup,width=720,height=760');
    if (!popup) return Promise.reject(new Error('popup_blocked'));

    return new Promise((resolve, reject) => {
      const closeCheck = setInterval(() => {
        if (popup.closed) finish(new Error('verification_window_closed'));
      }, 500);
      const timeout = setTimeout(() => finish(new Error('verification_timeout')), timeoutMs);
      function finish(error, result) {
        clearTimeout(timeout);
        clearInterval(closeCheck);
        window.removeEventListener('message', receive);
        if (!popup.closed) popup.close();
        if (error) reject(error);
        else resolve(result);
      }
      function receive(event) {
        if (event.origin !== service || event.source !== popup) return;
        const data = event.data;
        if (data?.type !== 'verification_complete' || data.channel !== channel || typeof data.requestId !== 'string') return;
        finish(null, { requestId:data.requestId });
      }
      window.addEventListener('message', receive);
    });
  }
  function mount({ container, session, timeoutMs = 300000 }) {
    if (!(container instanceof HTMLElement) || typeof session !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(session)) {
      return Promise.reject(new Error('invalid_embed_settings'));
    }
    const channel = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16)).join('-');
    const url = new URL('/embed', service);
    url.searchParams.set('parent',location.origin);
    url.hash = new URLSearchParams({session,channel,caller:location.origin}).toString();
    const frame = document.createElement('iframe');
    frame.title = '人機驗證';
    frame.hidden = true;
    frame.style.display = 'none';
    frame.width = '100%';
    frame.height = '440';
    frame.referrerPolicy = 'no-referrer';
    frame.src = url.href;
    return new Promise((resolve,reject) => {
      const timeout = setTimeout(() => finish(new Error('verification_timeout')),timeoutMs);
      function finish(error, result) {
        clearTimeout(timeout);
        window.removeEventListener('message',receive);
        frame.remove();
        if (error) reject(error);
        else resolve(result);
      }
      function receive(event) {
        const data = event.data;
        if (event.origin !== service || event.source !== frame.contentWindow || data?.channel !== channel) return;
        if (data.type === 'verification_interaction') {
          frame.hidden = false;
          frame.style.display = 'block';
          return;
        }
        if (data.type === 'verification_error') return finish(new Error(data.reason ?? 'verification_unavailable'));
        if (data.type === 'verification_complete' && typeof data.requestId === 'string') finish(null,{requestId:data.requestId});
      }
      window.addEventListener('message',receive);
      container.replaceChildren(frame);
    });
  }
  window.VerificationStudio = Object.freeze({ open, mount });
})();
