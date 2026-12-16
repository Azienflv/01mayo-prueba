// Medición (Google Analytics 4 + Píxel de Meta) con aviso de cookies.
// Para activarla basta con rellenar los dos identificadores. Vacíos = no se carga nada.
(function () {
  const GA4_ID = "G-FJ1JGL75DB";        // p. ej. "G-XXXXXXXXXX"
  const META_PIXEL_ID = ""; // p. ej. "123456789012345"

  const KEY = "pcg_cookie_consent"; // "yes" | "no"
  const queue = [];
  let loaded = false;

  // Las páginas llaman a pcgTrack(evento, datos). Sin consentimiento no se envía nada.
  window.pcgTrack = function (event, data) {
    if (loaded) send(event, data); else queue.push([event, data]);
  };

  if (!GA4_ID && !META_PIXEL_ID) return;

  function send(event, d) {
    d = d || {};
    if (event === "begin_checkout") {
      window.gtag && gtag("event", "begin_checkout", { currency: "USD", value: d.value, items: d.items });
      window.fbq && fbq("track", "InitiateCheckout", { currency: "USD", value: d.value });
    } else if (event === "purchase") {
      window.gtag && gtag("event", "purchase", { transaction_id: d.id, currency: "USD", value: d.value, items: d.items });
      window.fbq && fbq("track", "Purchase", { currency: "USD", value: d.value }, { eventID: d.id });
    }
  }

  function load() {
    if (loaded) return;
    if (GA4_ID) {
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA4_ID;
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { dataLayer.push(arguments); };
      gtag("js", new Date());
      gtag("config", GA4_ID);
    }
    if (META_PIXEL_ID) {
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
      n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
      document,"script","https://connect.facebook.net/en_US/fbevents.js");
      fbq("init", META_PIXEL_ID);
      fbq("track", "PageView");
    }
    loaded = true;
    queue.splice(0).forEach(([e, d]) => send(e, d));
  }

  function banner() {
    const box = document.createElement("div");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Cookie consent");
    box.style.cssText = "position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:560px;margin:0 auto;" +
      "background:#fff;color:#1f2937;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.2);padding:16px 18px;" +
      "font:14px/1.5 Inter,system-ui,sans-serif";
    box.innerHTML =
      '<p style="margin:0 0 12px">We use cookies to measure visits and improve our ads. ' +
      'See our <a href="/privacy-policy.html">Privacy Policy</a>.</p>' +
      '<div style="display:flex;gap:10px;justify-content:flex-end">' +
      '<button type="button" data-c="no" style="padding:8px 14px;border-radius:8px;border:1px solid #d1d5db;background:#fff;cursor:pointer">Decline</button>' +
      '<button type="button" data-c="yes" style="padding:8px 14px;border-radius:8px;border:0;background:#0ea5e9;color:#fff;font-weight:600;cursor:pointer">Accept</button>' +
      "</div>";
    box.addEventListener("click", (e) => {
      const c = e.target.getAttribute && e.target.getAttribute("data-c");
      if (!c) return;
      localStorage.setItem(KEY, c);
      box.remove();
      if (c === "yes") load();
    });
    document.body.appendChild(box);
  }

  const choice = localStorage.getItem(KEY);
  if (choice === "yes") load();
  else if (!choice) {
    if (document.body) banner(); else document.addEventListener("DOMContentLoaded", banner);
  }
})();
