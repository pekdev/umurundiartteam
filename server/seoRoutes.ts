import type { Express, Request } from 'express';

const DEFAULT_PUBLIC_ORIGIN = 'https://ais-pre-fuzzagsds3tsf3bodlkbhz-883129116117.europe-west2.run.app';

export interface PublicSeoPage {
  view: string;
  priority: string;
  changefreq: string;
  title: string;
  description: string;
}

export const PUBLIC_SEO_PAGES: PublicSeoPage[] = [
  {
    view: 'dashboard',
    priority: '1.0',
    changefreq: 'daily',
    title: 'UMURUNDI ART TEAM – Arts, Slam & Culture au Burundi',
    description:
      'Découvrez UMURUNDI ART TEAM (Ngozi, Burundi) : slam, musique, danse, théâtre, galerie, événements et communauté artistique. Rejoignez-nous !',
  },
  {
    view: 'about',
    priority: '0.9',
    changefreq: 'weekly',
    title: 'À Propos – UMURUNDI ART TEAM | Collectif à Ngozi, Burundi',
    description:
      "Découvrez l'histoire, la mission, la vision et l'équipe dirigeante de UMURUNDI ART TEAM, collectif artistique fondé à Ngozi au Burundi en 2022.",
  },
  {
    view: 'artists',
    priority: '0.9',
    changefreq: 'daily',
    title: 'Artistes & Talents – UMURUNDI ART TEAM Burundi',
    description:
      'Rencontrez les slameurs, chanteurs, danseurs, comédiens et artistes visuels qui façonnent la scène culturelle burundaise avec UMURUNDI ART TEAM.',
  },
  {
    view: 'activities',
    priority: '0.9',
    changefreq: 'daily',
    title: 'Événements & Activités – UMURUNDI ART TEAM Burundi',
    description:
      'Consultez les spectacles, soirées slam, ateliers culturels et répétitions organisés par UMURUNDI ART TEAM à Ngozi et partout au Burundi.',
  },
  {
    view: 'community',
    priority: '0.8',
    changefreq: 'daily',
    title: 'Communauté & Actualités – UMURUNDI ART TEAM',
    description:
      'Suivez les publications, vidéos de slam, sorties studio et échanges culturels de la communauté UMURUNDI ART TEAM au Burundi.',
  },
  {
    view: 'gallery',
    priority: '0.8',
    changefreq: 'weekly',
    title: 'Galerie Photo & Médias – UMURUNDI ART TEAM',
    description:
      'Explorez les photos de scène, expositions, spectacles et coulisses artistiques de UMURUNDI ART TEAM au Burundi.',
  },
  {
    view: 'music',
    priority: '0.8',
    changefreq: 'weekly',
    title: 'Production Musicale – UMURUNDI ART TEAM Studio',
    description:
      'Écoutez les sessions studio, beats, morceaux spoken word et productions musicales collaboratives des artistes de UMURUNDI ART TEAM.',
  },
  {
    view: 'communications',
    priority: '0.7',
    changefreq: 'daily',
    title: 'Annonces & Appels – UMURUNDI ART TEAM',
    description:
      'Retrouvez les annonces officielles, appels à talents, castings et nouvelles culturelles de UMURUNDI ART TEAM au Burundi.',
  },
  {
    view: 'departments',
    priority: '0.7',
    changefreq: 'monthly',
    title: 'Départements Artistiques – UMURUNDI ART TEAM',
    description:
      'Découvrez les départements de UMURUNDI ART TEAM : slam, poésie, musique, danse, théâtre, arts visuels et création numérique.',
  },
  {
    view: 'members',
    priority: '0.7',
    changefreq: 'weekly',
    title: 'Nos Membres & Adhésion – UMURUNDI ART TEAM',
    description:
      'Découvrez les membres officiels de UMURUNDI ART TEAM et soumettez votre candidature pour rejoindre le collectif artistique.',
  },
  {
    view: 'partners',
    priority: '0.6',
    changefreq: 'monthly',
    title: 'Partenariats Culturels – UMURUNDI ART TEAM',
    description:
      'Découvrez les institutions, associations et partenaires culturels qui collaborent avec UMURUNDI ART TEAM au Burundi.',
  },
  {
    view: 'support',
    priority: '0.8',
    changefreq: 'monthly',
    title: 'Soutenir l’Équipe – UMURUNDI ART TEAM',
    description:
      'Soutenez la jeunesse artistique burundaise, les ateliers slam et les spectacles de UMURUNDI ART TEAM via Lumicash ou Bitcoin Lightning.',
  },
  {
    view: 'ai',
    priority: '0.6',
    changefreq: 'monthly',
    title: 'UAT AI – Assistant Culturel UMURUNDI ART TEAM',
    description:
      'Interrogez UAT AI sur la culture artistique burundaise, l’histoire de UMURUNDI ART TEAM, nos événements et l’écriture créative.',
  },
];

const PRIVATE_VIEWS = new Set(['admin', 'profile', 'messages', 'tasks', 'documents', 'finances', 'projects']);

function resolvePublicOrigin(req: Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured.startsWith('https://')) {
    return configured;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (host && !host.includes('localhost') && !host.startsWith('127.0.0.1') && !host.includes('ais-dev-')) {
    return `${forwardedProto === 'http' ? 'https' : forwardedProto}://${host}`;
  }
  return configured || DEFAULT_PUBLIC_ORIGIN;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Injects live canonical URL, OpenGraph absolute image URLs, and per-view SEO metadata into index.html. */
export function injectSeoIntoHtml(html: string, req: Request): string {
  const origin = resolvePublicOrigin(req);
  const rawView = typeof req.query.view === 'string' ? req.query.view.trim().toLowerCase() : 'dashboard';
  const page = PUBLIC_SEO_PAGES.find((p) => p.view === rawView) || PUBLIC_SEO_PAGES[0];
  const isPrivate = PRIVATE_VIEWS.has(rawView);
  const canonicalUrl =
    rawView && rawView !== 'dashboard' && PUBLIC_SEO_PAGES.some((p) => p.view === rawView)
      ? `${origin}/?view=${encodeURIComponent(rawView)}`
      : `${origin}/`;
  const ogImageUrl = `${origin}/assets/aistudio/logo_633961bd.jpg`;
  const safeTitle = escapeHtmlAttr(page.title);
  const safeDesc = escapeHtmlAttr(page.description);
  const robots = isPrivate ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1';

  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="${robots}" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />`
    )
    .replaceAll(DEFAULT_PUBLIC_ORIGIN, origin);
}

export function registerSeoRoutes(app: Express): void {
  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n');
    res.type('text/plain; charset=utf-8').send(body);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const lastmod = new Date().toISOString().slice(0, 10);
    const urls = PUBLIC_SEO_PAGES.map((p) => {
      const loc = p.view === 'dashboard' ? `${origin}/` : `${origin}/?view=${p.view}`;
      const escapedLoc = escapeXml(loc);
      return [
        '  <url>',
        `    <loc>${escapedLoc}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${p.changefreq}</changefreq>`,
        `    <priority>${p.priority}</priority>`,
        `    <xhtml:link rel="alternate" hreflang="fr" href="${escapedLoc}" />`,
        `    <xhtml:link rel="alternate" hreflang="en" href="${escapedLoc}" />`,
        `    <xhtml:link rel="alternate" hreflang="rn" href="${escapedLoc}" />`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapedLoc}" />`,
        '  </url>',
      ].join('\n');
    }).join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
      urls,
      '</urlset>',
      '',
    ].join('\n');

    res.type('application/xml; charset=utf-8').send(xml);
  });
}
