// Utilidades compartidas por las funciones del servidor (blog y sitemap).
export const SITE = "https://www.puntacanagoing.com";
const SUPABASE_URL = "https://gqurgezuuytxrcmudnik.supabase.co";
// Clave pública (anon): solo puede leer lo que las reglas de la base de datos permiten.
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxdXJnZXp1dXl0eHJjbXVkbmlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2MTAyMjIsImV4cCI6MjA5MDE4NjIyMn0.1EW73snm3LvXPW0jK-g_-Klze0FyIbXI4dzv0J2XGr4";

export async function db(path) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  return r.json();
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

export const imgUrl = (u) => !u ? "" : /^https?:/.test(u) ? u : `${SITE}/${String(u).replace(/^\.?\//, "")}`;
