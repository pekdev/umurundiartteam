import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import type { AppView } from '../lib/types';

interface ViewSeoEntry {
  title: { en: string; fr: string; rn: string };
  description: { en: string; fr: string; rn: string };
  label: { en: string; fr: string; rn: string };
  keywords: string;
  noindex?: boolean;
}

const VIEW_SEO: Record<AppView, ViewSeoEntry> = {
  dashboard: {
    label: { en: 'Home', fr: 'Accueil', rn: 'Intango' },
    title: {
      en: 'UMURUNDI ART TEAM – Arts, Slam & Culture in Burundi',
      fr: 'UMURUNDI ART TEAM – Arts, Slam & Culture au Burundi',
      rn: 'UMURUNDI ART TEAM – Ubuhinga, Slam n’Imico mu Burundi',
    },
    description: {
      en: 'Discover Burundian slam poetry, music, dance, events, and artists with UMURUNDI ART TEAM in Ngozi, Burundi. Join our creative community.',
      fr: 'Découvrez UMURUNDI ART TEAM (Ngozi, Burundi) : slam, musique, danse, théâtre, galerie, événements et communauté artistique. Rejoignez-nous !',
      rn: 'Menya UMURUNDI ART TEAM (Ngozi, Burundi): slam, umuziki, intambo, ibikorwa n’abaririmvyi bo mu Burundi. Injira mu muryango wacu.',
    },
    keywords:
      'UMURUNDI ART TEAM, UMURUNDI ARTS TEAM, UMURUNDI ART MANAGER, art Burundi, culture burundaise, slam Burundi, Ngozi, Bujumbura, PEKDEV',
  },
  community: {
    label: { en: 'Community', fr: 'Communauté', rn: 'Umuryango' },
    title: {
      en: 'Community Feed – UMURUNDI ART TEAM Burundi',
      fr: 'Communauté & Actualités – UMURUNDI ART TEAM',
      rn: 'Umuryango & Amakuru – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Follow live updates, slam poetry clips, studio releases, and creative conversations from the Umurundi Art Team community in Burundi.',
      fr: 'Suivez les actualités, vidéos de slam, sorties studio et échanges culturels de la communauté UMURUNDI ART TEAM au Burundi.',
      rn: 'Kurikira amakuru, ivyavuye muri studio n’ibiganiro vy’umuryango wa UMURUNDI ART TEAM.',
    },
    keywords: 'communauté artistique Burundi, actualités slam, UMURUNDI ART TEAM, posts culturels Ngozi',
  },
  activities: {
    label: { en: 'Events & Activities', fr: 'Événements & Activités', rn: 'Ibikorwa & Ibirori' },
    title: {
      en: 'Events & Activities – UMURUNDI ART TEAM Burundi',
      fr: 'Événements & Activités – UMURUNDI ART TEAM Burundi',
      rn: 'Ibikorwa & Ibirori – UMURUNDI ART TEAM Burundi',
    },
    description: {
      en: 'Browse upcoming shows, slam nights, rehearsals, and cultural workshops organized by Umurundi Art Team across Burundi.',
      fr: 'Consultez les spectacles, soirées slam, ateliers culturels et répétitions organisés par UMURUNDI ART TEAM à Ngozi et au Burundi.',
      rn: 'Raba ibiteramo, amajwi ya slam n’imyimenyerezo itegurwa na UMURUNDI ART TEAM mu Burundi.',
    },
    keywords: 'événements Burundi, soirées slam Ngozi, spectacles Bujumbura, ateliers culturels Burundi',
  },
  artists: {
    label: { en: 'Artists & Talents', fr: 'Artistes & Talents', rn: 'Abanyabuhinga' },
    title: {
      en: 'Artists & Talents – UMURUNDI ART TEAM Burundi',
      fr: 'Artistes & Talents – UMURUNDI ART TEAM Burundi',
      rn: 'Abanyabuhinga – UMURUNDI ART TEAM Burundi',
    },
    description: {
      en: 'Meet singers, slam poets, dancers, actors, and visual artists shaping Burundi’s contemporary creative scene.',
      fr: 'Rencontrez les slameurs, chanteurs, danseurs, comédiens et artistes visuels de UMURUNDI ART TEAM au Burundi.',
      rn: 'Menya abaririmvyi, abaslamu, abatamvyi n’abakinyi b’amareresi bo mu Burundi.',
    },
    keywords: 'artistes burundais, slameurs Burundi, chanteurs Ngozi, talents burundais, danseurs Burundi',
  },
  gallery: {
    label: { en: 'Media Gallery', fr: 'Galerie', rn: 'Amafoto' },
    title: {
      en: 'Media Gallery – UMURUNDI ART TEAM',
      fr: 'Galerie Photo & Médias – UMURUNDI ART TEAM',
      rn: 'Amafoto & Amasanamu – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Explore stage photography, exhibition highlights, and behind-the-scenes creative moments from Umurundi Art Team.',
      fr: 'Explorez les photos de scène, expositions, spectacles et coulisses artistiques de UMURUNDI ART TEAM au Burundi.',
      rn: 'Raba amafoto y’ibiteramo n’ibikorwa vy’ubuhinga vya UMURUNDI ART TEAM.',
    },
    keywords: 'galerie photo Burundi, spectacles Ngozi, photos slam Burundi, expositions culturelles',
  },
  music: {
    label: { en: 'Music Production', fr: 'Production Musicale', rn: 'Umuziki' },
    title: {
      en: 'Music Production – UMURUNDI ART TEAM Studio',
      fr: 'Production Musicale – UMURUNDI ART TEAM Studio',
      rn: 'Umuziki & Studio – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Discover recording sessions, beats, spoken word audio tracks, and collaborative music productions by our Burundian artists.',
      fr: 'Écoutez les sessions studio, beats, morceaux spoken word et productions musicales collaboratives des artistes UMURUNDI ART TEAM.',
      rn: 'Raba indirimbo n’ibikorwa vyo muri studio vy’abanyabuhinga bacu.',
    },
    keywords: 'musique burundaise, studio enregistrement Burundi, spoken word audio, beats Ngozi',
  },
  projects: {
    label: { en: 'Projects', fr: 'Projets', rn: 'Imigambi' },
    title: {
      en: 'Creative Projects – UMURUNDI ART MANAGER',
      fr: 'Projets Artistiques – UMURUNDI ART MANAGER',
      rn: 'Imigambi y’Ubuhinga – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Track cultural initiatives, festivals, and artistic productions led by Umurundi Art Team.',
      fr: 'Suivez les initiatives culturelles, festivals et productions artistiques menés par UMURUNDI ART TEAM.',
      rn: 'Kurikira imigambi y’imico n’ubuhinga ikorwa na UMURUNDI ART TEAM.',
    },
    keywords: 'projets culturels Burundi, festivals Ngozi',
    noindex: true,
  },
  support: {
    label: { en: 'Support Us', fr: 'Soutenir l’Équipe', rn: 'Dushigikire' },
    title: {
      en: 'Support Us & Donate – UMURUNDI ART TEAM',
      fr: 'Soutenir l’Équipe – UMURUNDI ART TEAM',
      rn: 'Dushigikire – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Support Burundian youth arts, slam poetry, workshops, and community performances via Lumicash or Bitcoin Lightning.',
      fr: 'Soutenez la jeunesse artistique burundaise, les ateliers slam et les spectacles de UMURUNDI ART TEAM via Lumicash ou Bitcoin Lightning.',
      rn: 'Shigikira urwaruka rw’abanyabuhinga mu Burundi ukoresheje Lumicash canke Bitcoin Lightning.',
    },
    keywords: 'soutenir artistes Burundi, don culture burundaise, Lumicash, Bitcoin Lightning Burundi',
  },
  ai: {
    label: { en: 'UAT AI', fr: 'UAT AI', rn: 'UAT AI' },
    title: {
      en: 'UAT AI – Cultural Assistant | UMURUNDI ART TEAM',
      fr: 'UAT AI – Assistant Culturel UMURUNDI ART TEAM',
      rn: 'UAT AI – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Ask UAT AI about Umurundi Art Team history, Burundian artistic culture, events, and creative writing in English, French, or Kirundi.',
      fr: 'Interrogez UAT AI sur la culture artistique burundaise, l’histoire de UMURUNDI ART TEAM, nos événements et l’écriture créative.',
      rn: 'Baza UAT AI ivyerekeye UMURUNDI ART TEAM, imico y’Uburundi n’ibikorwa vyacu.',
    },
    keywords: 'UAT AI, culture burundaise, assistant culturel Burundi, écriture slam',
  },
  about: {
    label: { en: 'About Us', fr: 'À Propos', rn: 'Ibitwerekeye' },
    title: {
      en: 'About Us – UMURUNDI ART TEAM | Ngozi, Burundi',
      fr: 'À Propos – UMURUNDI ART TEAM | Collectif à Ngozi, Burundi',
      rn: 'Ibitwerekeye – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Learn the story, mission, philosophy, and leadership of Umurundi Art Team, founded in Ngozi, Burundi in 2022.',
      fr: 'Découvrez l’histoire, la mission, la vision et l’équipe dirigeante de UMURUNDI ART TEAM, fondé à Ngozi au Burundi en 2022.',
      rn: 'Menya kahise, intumbero n’indongozi za UMURUNDI ART TEAM yatanguriye i Ngozi mu 2022.',
    },
    keywords: 'à propos UMURUNDI ART TEAM, American Corner Ngozi, collectif culturel Burundi, fondé 2022',
  },
  communications: {
    label: { en: 'Announcements', fr: 'Annonces', rn: 'Amatangazo' },
    title: {
      en: 'Announcements & News – UMURUNDI ART TEAM',
      fr: 'Annonces & Appels – UMURUNDI ART TEAM',
      rn: 'Amakuru & Amatangazo – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Read official announcements, open calls, and community updates from Umurundi Art Team.',
      fr: 'Retrouvez les annonces officielles, appels à talents, castings et nouvelles culturelles de UMURUNDI ART TEAM au Burundi.',
      rn: 'Soma amatangazo n’amakuru yemewe ya UMURUNDI ART TEAM.',
    },
    keywords: 'annonces UMURUNDI ART TEAM, appel à talents Burundi, casting Ngozi',
  },
  departments: {
    label: { en: 'Departments', fr: 'Départements', rn: 'Ibice' },
    title: {
      en: 'Departments – UMURUNDI ART TEAM',
      fr: 'Départements Artistiques – UMURUNDI ART TEAM',
      rn: 'Ibice vy’Ibikorwa – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Explore artistic departments covering slam poetry, theatre, dance, music, visual arts, and digital storytelling.',
      fr: 'Découvrez les départements de UMURUNDI ART TEAM : slam, poésie, musique, danse, théâtre, arts visuels et création numérique.',
      rn: 'Menya ibice vy’ubuhinga vyacu: slam, intambo, umuziki n’ibindi.',
    },
    keywords: 'départements artistiques Burundi, slam poésie, théâtre, danse, arts visuels',
  },
  members: {
    label: { en: 'Our Members', fr: 'Nos Membres', rn: 'Abanywanyi' },
    title: {
      en: 'Our Members & Join – UMURUNDI ART TEAM',
      fr: 'Nos Membres & Adhésion – UMURUNDI ART TEAM',
      rn: 'Abanywanyi – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Meet approved members of Umurundi Art Team and submit your membership application to join the collective.',
      fr: 'Découvrez les membres officiels de UMURUNDI ART TEAM et soumettez votre candidature pour rejoindre le collectif artistique.',
      rn: 'Menya abanywanyi ba UMURUNDI ART TEAM usabe n’uburenganzira bwo kwinjira.',
    },
    keywords: 'membres UMURUNDI ART TEAM, rejoindre collectif artistique Burundi, adhésion',
  },
  partners: {
    label: { en: 'Partnerships', fr: 'Partenariats', rn: 'Abafashanya' },
    title: {
      en: 'Partnerships – UMURUNDI ART TEAM',
      fr: 'Partenariats Culturels – UMURUNDI ART TEAM',
      rn: 'Abafashanya – UMURUNDI ART TEAM',
    },
    description: {
      en: 'Discover cultural partners and institutions collaborating with Umurundi Art Team in Burundi.',
      fr: 'Découvrez les institutions, associations et partenaires culturels qui collaborent avec UMURUNDI ART TEAM au Burundi.',
      rn: 'Menya abafashanya na UMURUNDI ART TEAM mu guteza imbere imico.',
    },
    keywords: 'partenaires culturels Burundi, coopération artistique Ngozi',
  },
  messages: {
    label: { en: 'Messages', fr: 'Messages', rn: 'Ubutumwa' },
    title: {
      en: 'Messages – UMURUNDI ART MANAGER',
      fr: 'Messages – UMURUNDI ART MANAGER',
      rn: 'Ubutumwa – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Private messaging for Umurundi Art Team members.',
      fr: 'Messagerie privée des membres de UMURUNDI ART TEAM.',
      rn: 'Ubutumwa bw’abanywanyi ba UMURUNDI ART TEAM.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
  tasks: {
    label: { en: 'Tasks', fr: 'Tâches', rn: 'Ibikorwa' },
    title: {
      en: 'Tasks & Commissions – UMURUNDI ART MANAGER',
      fr: 'Tâches & Commissions – UMURUNDI ART MANAGER',
      rn: 'Ibikorwa – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal task and commission coordination for Umurundi Art Team.',
      fr: 'Coordination interne des tâches et commissions de UMURUNDI ART TEAM.',
      rn: 'Gutunganya ibikorwa vy’imisi yose vya UMURUNDI ART TEAM.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
  documents: {
    label: { en: 'Documents', fr: 'Documents', rn: 'Inyandiko' },
    title: {
      en: 'Documents – UMURUNDI ART MANAGER',
      fr: 'Documents – UMURUNDI ART MANAGER',
      rn: 'Inyandiko – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal document library for Umurundi Art Team members.',
      fr: 'Bibliothèque interne de documents pour les membres de UMURUNDI ART TEAM.',
      rn: 'Inyandiko z’imbere za UMURUNDI ART TEAM.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
  finances: {
    label: { en: 'Finances', fr: 'Finances', rn: 'Amafaranga' },
    title: {
      en: 'Finances & Donations – UMURUNDI ART MANAGER',
      fr: 'Finances & Dons – UMURUNDI ART MANAGER',
      rn: 'Amafaranga & Imfashanyo – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal financial reporting for authorized Umurundi Art Team officers.',
      fr: 'Suivi financier interne réservé aux responsables autorisés de UMURUNDI ART TEAM.',
      rn: 'Raporo y’amafaranga y’abakozi babifitiye uburenganzira.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
  admin: {
    label: { en: 'Administration', fr: 'Administration', rn: 'Ubuyobozi' },
    title: {
      en: 'Administration – UMURUNDI ART MANAGER',
      fr: 'Administration – UMURUNDI ART MANAGER',
      rn: 'Ubuyobozi – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Administration console for Umurundi Art Team leadership.',
      fr: 'Console d’administration réservée à la direction de UMURUNDI ART TEAM.',
      rn: 'Urwego rw’ubuyobozi bwa UMURUNDI ART TEAM.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
  profile: {
    label: { en: 'Profile', fr: 'Profil', rn: 'Umwirondoro' },
    title: {
      en: 'Profile & Settings – UMURUNDI ART MANAGER',
      fr: 'Profil & Paramètres – UMURUNDI ART MANAGER',
      rn: 'Umwirondoro – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Manage your artistic profile, digital membership card, security, and preferences.',
      fr: 'Gérez votre profil artistique, votre carte membre numérique, la sécurité et vos préférences.',
      rn: 'Tunganya umwirondoro wawe, ikarata y’ubunywanyi n’umutekano.',
    },
    keywords: 'UMURUNDI ART MANAGER',
    noindex: true,
  },
};

function upsertMeta(selector: string, attrs: Record<string, string>, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertBreadcrumbJsonLd(origin: string, view: AppView, label: string, lang: 'en' | 'fr' | 'rn') {
  const id = 'seo-dynamic-breadcrumb';
  let script = document.head.querySelector<HTMLScriptElement>(`#${id}`);
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  const homeLabel = VIEW_SEO.dashboard.label[lang];
  const items = [
    {
      '@type': 'ListItem',
      position: 1,
      name: homeLabel,
      item: `${origin}/`,
    },
  ];
  if (view !== 'dashboard') {
    items.push({
      '@type': 'ListItem',
      position: 2,
      name: label,
      item: `${origin}/?view=${view}`,
    });
  }
  script.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  });
}

export function SeoManager() {
  const { activeView, language, branding } = useApp();

  useEffect(() => {
    const lang: 'en' | 'fr' | 'rn' =
      language === 'fr' ? 'fr' : language === 'rn' ? 'rn' : 'en';
    const entry = VIEW_SEO[activeView] || VIEW_SEO.dashboard;
    const title = entry.title[lang];
    const description = entry.description[lang];
    const origin = window.location.origin;
    const basePath = `${origin}${window.location.pathname}`;
    const canonicalUrl =
      entry.noindex || activeView === 'dashboard'
        ? basePath
        : `${basePath}?view=${encodeURIComponent(activeView)}`;
    const imageUrl = branding.logoUrl?.startsWith('http')
      ? branding.logoUrl
      : `${origin}/assets/aistudio/logo_633961bd.jpg`;

    // Sync ?view= into address bar for shareable, indexable links without breaking deep-link params
    try {
      const params = new URLSearchParams(window.location.search);
      const hasEntityParam =
        params.has('post') || params.has('event') || params.has('member') || params.has('code');
      if (!hasEntityParam) {
        if (activeView === 'dashboard') {
          params.delete('view');
        } else {
          params.set('view', activeView);
        }
        const qs = params.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
          window.history.replaceState(null, '', nextUrl);
        }
      }
    } catch {
      // ignore history errors in restricted frames
    }

    document.documentElement.lang = lang;
    document.title = title;

    upsertMeta('meta[name="description"]', { name: 'description' }, description);
    upsertMeta('meta[name="keywords"]', { name: 'keywords' }, entry.keywords);
    upsertMeta(
      'meta[name="robots"]',
      { name: 'robots' },
      entry.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'
    );
    upsertMeta('meta[property="og:title"]', { property: 'og:title' }, title);
    upsertMeta('meta[property="og:description"]', { property: 'og:description' }, description);
    upsertMeta('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    upsertMeta('meta[property="og:image"]', { property: 'og:image' }, imageUrl);
    upsertMeta(
      'meta[property="og:locale"]',
      { property: 'og:locale' },
      lang === 'fr' ? 'fr_FR' : lang === 'rn' ? 'rn_BI' : 'en_US'
    );
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, title);
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, description);
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, imageUrl);
    upsertCanonical(canonicalUrl);
    if (!entry.noindex) {
      upsertBreadcrumbJsonLd(origin, activeView, entry.label[lang], lang);
    }
  }, [activeView, language, branding.logoUrl]);

  return null;
}
