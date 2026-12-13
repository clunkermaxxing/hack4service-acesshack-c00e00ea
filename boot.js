// ES modules cannot load from file:// in Chromium. If someone opens the page
// directly, explain the one-step local server instead of leaving a blank screen.
if (window.location.protocol === 'file:') {
  window.addEventListener('DOMContentLoaded', () => {
    const home = document.querySelector('#home');
    if (!home) return;
    const notice = document.createElement('p');
    notice.className = 'callout';
    notice.setAttribute('role', 'note');
    notice.textContent = 'Open this project through its local server so the analysis modules can load: run "PORT=4173 node server.mjs" and visit http://localhost:4173. Nothing is uploaded either way.';
    home.prepend(notice);
  });
}
