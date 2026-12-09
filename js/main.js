import { CONFIG } from './config.js';
import { initSignupForm } from './signup.js';

function setText(selector, value) {
  if (!value) return;
  document.querySelectorAll(selector).forEach((element) => {
    element.textContent = value;
  });
}

function setLink(selector, value) {
  if (!value) return;
  document.querySelectorAll(selector).forEach((element) => {
    element.href = value;
  });
}

setText('[data-brand]', CONFIG.brandName);
setText('[data-tagline]', CONFIG.tagline);
setLink('[data-demo-link]', CONFIG.demoUrl);
setLink('[data-source-link]', CONFIG.sourceUrl);
setLink('[data-contact-email]', CONFIG.contactEmail && `mailto:${CONFIG.contactEmail}`);
setText('[data-contact-email]', CONFIG.contactEmail);
document.querySelectorAll('[data-brand-home]').forEach((element) => {
  element.setAttribute('aria-label', `${CONFIG.brandName} home`);
});
document.title = document.title.replace(/OneBase/g, CONFIG.brandName);
document.documentElement.style.setProperty('--brand-name', JSON.stringify(CONFIG.brandName));
initSignupForm(document.querySelector('#signup-form'));

const menuButton = document.querySelector('.menu-toggle');
const menu = document.querySelector('#site-nav');
if (menuButton && menu) {
  const setOpen = (open) => {
    menu.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  };
  menuButton.addEventListener('click', () => setOpen(!menu.classList.contains('is-open')));
  menu.addEventListener('click', (event) => { if (event.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) {
      setOpen(false);
      menuButton.focus();
    }
  });
}
