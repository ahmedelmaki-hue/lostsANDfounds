// Arabic is written in the HTML; English lives in data-en (text) and data-en-<attr> (attributes).
// The choice is kept in localStorage, the same key the admin dashboard uses.
(() => {
  const root = document.documentElement;
  const KEY = 'lang';
  const attrNames = (el) => [...el.attributes].map((a) => a.name).filter((n) => n.startsWith('data-en-'));

  function apply(lang) {
    const en = lang === 'en';
    root.lang = en ? 'en' : 'ar';
    root.dir = en ? 'ltr' : 'rtl';
    document.querySelectorAll('[data-en]').forEach((el) => {
      if (!el.hasAttribute('data-ar')) el.setAttribute('data-ar', el.textContent);
      el.textContent = en ? el.getAttribute('data-en') : el.getAttribute('data-ar');
    });
    document.querySelectorAll('*').forEach((el) => {
      for (const name of attrNames(el)) {
        const target = name.slice('data-en-'.length);
        const keep = 'data-ar-' + target;
        if (!el.hasAttribute(keep)) el.setAttribute(keep, el.getAttribute(target) ?? '');
        el.setAttribute(target, en ? el.getAttribute(name) : el.getAttribute(keep));
      }
    });
    document.querySelectorAll('[data-lang-toggle]').forEach((b) => {
      b.textContent = en ? 'العربية' : 'English';
      b.setAttribute('lang', en ? 'ar' : 'en');
      b.setAttribute('aria-label', en ? 'التبديل إلى العربية' : 'Switch to English');
    });
  }

  // ?lang=en or ?lang=ar in the link wins, so a link can open the page in either language
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'en' || asked === 'ar') localStorage.setItem(KEY, asked);
  const saved = localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  if (saved === 'en') apply('en');

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang-toggle]');
    if (!b) return;
    const next = root.lang === 'en' ? 'ar' : 'en';
    localStorage.setItem(KEY, next);
    apply(next);
  });
})();
