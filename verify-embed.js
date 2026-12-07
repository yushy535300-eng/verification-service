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
  window.VerificationStudio = Object.freeze({ open });
})();
