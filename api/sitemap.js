// sitemap.xml generado al momento: incluye solo excursiones activas y artículos publicados.
import { SITE, db } from "./_shared.js";

const FIJAS = ["/", "/excursions.html", "/transportation.html", "/blog",
  "/terms.html", "/cancellation-policy.html", "/privacy-policy.html"];
const CATEGORIAS = ["bavaro-adventure", "buggies", "cocobongo", "dolphin", "domitai", "lakepark", "monkeyland", "samana", "saona"];

export default async function handler(req, res) {
  try {
    const [tours, posts] = await Promise.all([
      db("productos?select=slug,contenido&activo_web=eq.true&slug=not.is.null"),
      db("posts?select=slug,updated_at&publicado=eq.true")
    ]);
    const url = (loc, lastmod) => `  <url><loc>${SITE}${loc}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ""}</url>`;
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...FIJAS.map(p => url(p)),
      ...CATEGORIAS.map(f => url(`/excursions/${f}`)),
      // Sin contenido no hay página que mostrar (p. ej. productos a medio crear).
      ...tours.filter(t => t.contenido && Object.keys(t.contenido).length).map(t => url(`/tour/${t.slug}`)),
      ...posts.map(p => url(`/blog/${p.slug}`, p.updated_at)),
      "</urlset>"
    ].join("\n");
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(xml);
  } catch (err) {
    console.error(err);
    res.status(500).send("sitemap error");
  }
}
