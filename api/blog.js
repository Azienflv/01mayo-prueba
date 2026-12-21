// Blog renderizado en el servidor: Google y los buscadores de IA (ChatGPT, Perplexity…)
// reciben el HTML completo sin tener que ejecutar JavaScript.
//   /blog         -> lista de artículos
//   /blog/:slug   -> artículo
import { marked } from "marked";
import { SITE, db, esc, imgUrl } from "./_shared.js";

const fecha = (d) => new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

function layout({ title, description, canonical, image, jsonLd, body, type = "website" }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}"/>
  <link rel="canonical" href="${esc(canonical)}"/>
  <meta property="og:type" content="${type}"/>
  <meta property="og:site_name" content="PCG Tours"/>
  <meta property="og:title" content="${esc(title)}"/>
  <meta property="og:description" content="${esc(description)}"/>
  <meta property="og:url" content="${esc(canonical)}"/>
  <meta property="og:image" content="${esc(image || `${SITE}/assets/imagines/tours/saona/saona-1.jpg`)}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  ${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
  <link rel="stylesheet" href="/styles.css?v=60"/>
  <style>
    .blog{max-width:820px;margin:0 auto;padding:120px 20px 72px;line-height:1.75;color:#1f2937}
    .blog h1{font-size:2.2rem;line-height:1.2;margin:0 0 8px}
    .blog .meta{color:#6b7280;font-size:.92rem;margin-bottom:22px}
    .blog .cover{width:100%;max-height:440px;object-fit:cover;border-radius:16px;margin-bottom:26px}
    .blog article h2{font-size:1.45rem;margin:34px 0 10px}
    .blog article h3{font-size:1.15rem;margin:26px 0 8px}
    .blog article img{max-width:100%;border-radius:12px}
    .blog article a{color:#0284c7}
    .blog ul,.blog ol{padding-left:22px}
    .post-list{display:grid;gap:22px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));margin-top:26px}
    .post-card{border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;background:#fff;text-decoration:none;color:inherit;display:flex;flex-direction:column}
    .post-card img{width:100%;height:160px;object-fit:cover;background:#f1f5f9}
    .post-card div{padding:14px 16px}
    .post-card h2{font-size:1.1rem;margin:0 0 6px;line-height:1.3}
    .post-card p{margin:0;color:#4b5563;font-size:.95rem}
    .related{margin-top:48px;border-top:1px solid #e5e7eb;padding-top:24px}
    .related-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
    .related-card{border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;text-decoration:none;color:inherit;background:#fff}
    .related-card img{width:100%;height:130px;object-fit:cover;background:#f1f5f9}
    .related-card div{padding:12px 14px}
  </style>
  <script src="/analytics.js?v=2" defer></script>
</head>
<body>
<header class="site-header">
  <div class="container header-container">
    <a href="/" class="logo">
      <img src="/assets/imagines/logo.png" class="site-logo" alt="PCG Logo">
      <span class="logo-text">Punta Cana Going Tours</span>
    </a>
    <nav class="main-nav" id="mainNav">
      <a href="/">Home</a>
      <a href="/excursions.html">Excursions</a>
      <a href="/blog">Blog</a>
    </nav>
    <button class="menu-toggle" id="menuToggle">☰</button>
  </div>
</header>
<main class="blog">
${body}
</main>
<footer class="site-footer">
  <div class="container"><p>© 2026 PCG Tours · <a href="/terms.html">Terms</a> · <a href="/cancellation-policy.html">Cancellation policy</a> · <a href="/privacy-policy.html">Privacy</a></p></div>
</footer>
<a href="https://wa.me/18293319938" class="whatsapp-float" target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp">💬</a>
<script>
const t=document.getElementById("menuToggle"),n=document.getElementById("mainNav");
if(t&&n)t.addEventListener("click",()=>n.classList.toggle("active"));
</script>
</body>
</html>`;
}

async function lista() {
  const posts = await db("posts?select=slug,titulo,resumen,portada_url,publicado_at&publicado=eq.true&order=publicado_at.desc");
  const body = `
  <h1>Punta Cana Travel Blog</h1>
  <p class="meta">Tips, guides and honest advice from our local team in Punta Cana.</p>
  ${posts.length ? `<div class="post-list">${posts.map(p => `
    <a class="post-card" href="/blog/${esc(p.slug)}">
      ${p.portada_url ? `<img src="${esc(imgUrl(p.portada_url))}" alt="${esc(p.titulo)}" loading="lazy">` : ""}
      <div>
        <h2>${esc(p.titulo)}</h2>
        <p>${esc(p.resumen)}</p>
      </div>
    </a>`).join("")}</div>` : `<p>New articles are coming soon.</p>`}`;
  return layout({
    title: "Punta Cana Travel Blog | PCG Tours",
    description: "Travel tips and guides for Punta Cana: excursions, beaches, transportation and what to know before your trip.",
    canonical: `${SITE}/blog`,
    jsonLd: { "@context": "https://schema.org", "@type": "Blog", name: "Punta Cana Travel Blog", url: `${SITE}/blog`,
      publisher: { "@type": "Organization", name: "PCG Tours", url: SITE } },
    body
  });
}

async function articulo(slug) {
  const [p] = await db(`posts?select=*&publicado=eq.true&slug=eq.${encodeURIComponent(slug)}&limit=1`);
  if (!p) return null;

  const tours = Array.isArray(p.tours) && p.tours.length
    ? await db(`productos?select=slug,nombre,adulto,en_promocion,precio_promo_adulto,precio_grupo,imagen_url,imagenes_urls&activo_web=eq.true&slug=in.(${p.tours.map(encodeURIComponent).join(",")})`)
    : [];
  const canonical = `${SITE}/blog/${p.slug}`;
  const cover = imgUrl(p.portada_url);

  const body = `
  <nav class="meta"><a href="/">Home</a> › <a href="/blog">Blog</a></nav>
  <h1>${esc(p.titulo)}</h1>
  <p class="meta">PCG Tours · ${esc(fecha(p.publicado_at))}${p.updated_at && fecha(p.updated_at) !== fecha(p.publicado_at) ? ` · Updated ${esc(fecha(p.updated_at))}` : ""}</p>
  ${cover ? `<img class="cover" src="${esc(cover)}" alt="${esc(p.titulo)}">` : ""}
  <article>${marked.parse(p.contenido || "")}</article>
  ${tours.length ? `
  <section class="related">
    <h2>Book these excursions</h2>
    <div class="related-grid">${tours.map(t => {
      const img = imgUrl(t.imagen_url || (Array.isArray(t.imagenes_urls) && t.imagenes_urls[0]) || "");
      return `
      <a class="related-card" href="/tour/${esc(t.slug)}">
        ${img ? `<img src="${esc(img)}" alt="${esc(t.nombre)}" loading="lazy">` : ""}
        <div><strong>${esc(t.nombre)}</strong><br>From $${esc(t.en_promocion && t.precio_promo_adulto > 0 ? t.precio_promo_adulto : t.adulto)} ${t.precio_grupo ? `per group (up to ${esc(t.precio_grupo.personas)} people)` : "per person"}</div>
      </a>`;
    }).join("")}</div>
  </section>` : ""}`;

  return layout({
    title: `${p.titulo} | PCG Tours`,
    description: p.resumen,
    canonical,
    image: cover,
    type: "article",
    jsonLd: {
      "@context": "https://schema.org", "@type": "BlogPosting",
      headline: p.titulo, description: p.resumen, image: cover || undefined,
      datePublished: p.publicado_at, dateModified: p.updated_at || p.publicado_at,
      mainEntityOfPage: canonical, url: canonical,
      author: { "@type": "Organization", name: "PCG Tours", url: SITE },
      publisher: { "@type": "Organization", name: "PCG Tours", url: SITE, logo: { "@type": "ImageObject", url: `${SITE}/assets/imagines/logo.png` } }
    },
    body
  });
}

export default async function handler(req, res) {
  const slug = String(req.query.slug || "").toLowerCase();
  try {
    if (slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw Object.assign(new Error("bad slug"), { notFound: true });
    const html = slug ? await articulo(slug) : await lista();
    if (!html) throw Object.assign(new Error("not found"), { notFound: true });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
    res.status(200).send(html);
  } catch (err) {
    if (!err.notFound) console.error(err);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(err.notFound ? 404 : 500).send(layout({
      title: "Article not found | PCG Tours", description: "", canonical: `${SITE}/blog`,
      body: `<h1>Article not found</h1><p><a href="/blog">See all articles</a></p>`
    }));
  }
}
