import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import type { AppView } from '../lib/types';

interface ViewSeoEntry {
  title: { en: string; fr: string; rn: string };
  description: { en: string; fr: string; rn: string };
  noindex?: boolean;
}

const VIEW_SEO: Record<AppView, ViewSeoEntry> = {
  dashboard: {
    title: {
      en: 'UMURUNDI ART MANAGER – Burundi Arts & Community Hub',
      fr: 'UMURUNDI ART MANAGER – Plateforme Artistique du Burundi',
      rn: 'UMURUNDI ART MANAGER – Ihuriro ry’Ubuhinga mu Burundi',
    },
    description: {
      en: 'Discover Burundian slam poetry, music, dance, events, and artists with UMURUNDI ART MANAGER. Join our creative community and support arts in Burundi.',
      fr: 'Découvrez le slam, la musique, la danse, les événements et les artistes du Burundi avec UMURUNDI ART MANAGER. Rejoignez notre communauté créative.',
      rn: 'Menya slam, umuziki, intambo, ibikorwa n’abaririmvyi bo mu Burundi kuri UMURUNDI ART MANAGER. Injira mu muryango w’abanyabuhinga.',
    },
  },
  community: {
    title: {
      en: 'Community Feed – UMURUNDI ART MANAGER',
      fr: 'Communauté – UMURUNDI ART MANAGER',
      rn: 'Umuryango – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Follow live updates, slam poetry clips, studio releases, and creative conversations from the Umurundi Arts Team community.',
      fr: 'Suivez les actualités, créations slam, sorties studio et échanges culturels de la communauté Umurundi Arts Team.',
      rn: 'Kurikira amakuru, ivyavuye muri studio n’ibiganiro vy’umuryango wa Umurundi Arts Team.',
    },
  },
  activities: {
    title: {
      en: 'Events & Activities – UMURUNDI ART MANAGER',
      fr: 'Événements & Activités – UMURUNDI ART MANAGER',
      rn: 'Ibikorwa & Ibirori – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Browse upcoming shows, slam nights, rehearsals, and cultural workshops organized by Umurundi Arts Team across Burundi.',
      fr: 'Consultez les prochains spectacles, soirées slam, répétitions et ateliers culturels organisés par Umurundi Arts Team au Burundi.',
      rn: 'Raba ibiteramo, amajwi ya slam n’imyimenyerezo itegurwa na Umurundi Arts Team mu Burundi.',
    },
  },
  artists: {
    title: {
      en: 'Artists & Talents – UMURUNDI ART MANAGER',
      fr: 'Artistes & Talents – UMURUNDI ART MANAGER',
      rn: 'Abanyabuhinga – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Meet singers, slam poets, dancers, actors, and visual artists shaping Burundi’s contemporary creative scene.',
      fr: 'Rencontrez les chanteurs, slameurs, danseurs, comédiens et artistes visuels qui animent la scène culturelle burundaise.',
      rn: 'Menya abaririmvyi, abaslamu, abatamvyi n’abakinyi b’amareresi bo mu Burundi.',
    },
  },
  gallery: {
    title: {
      en: 'Media Gallery – UMURUNDI ART MANAGER',
      fr: 'Galerie Photo & Médias – UMURUNDI ART MANAGER',
      rn: 'Amafoto & Amasanamu – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Explore stage photography, exhibition highlights, and behind-the-scenes creative moments from Umurundi Arts Team.',
      fr: 'Explorez les photos de scène, expositions et coulisses artistiques de Umurundi Arts Team.',
      rn: 'Raba amafoto y’ibiteramo n’ibikorwa vy’ubuhinga vya Umurundi Arts Team.',
    },
  },
  music: {
    title: {
      en: 'Music Production – UMURUNDI ART MANAGER',
      fr: 'Production Musicale – UMURUNDI ART MANAGER',
      rn: 'Umuziki & Studio – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Discover recording sessions, beats, spoken word audio tracks, and collaborative music productions by our artists.',
      fr: 'Découvrez les sessions studio, instrumentaux et productions musicales collaboratives de nos artistes.',
      rn: 'Raba indirimbo n’ibikorwa vyo muri studio vy’abanyabuhinga bacu.',
    },
  },
  projects: {
    title: {
      en: 'Creative Projects – UMURUNDI ART MANAGER',
      fr: 'Projets Artistiques – UMURUNDI ART MANAGER',
      rn: 'Imigambi y’Ubuhinga – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Track cultural initiatives, festivals, and artistic productions led by Umurundi Arts Team.',
      fr: 'Suivez les initiatives culturelles, festivals et productions artistiques menés par Umurundi Arts Team.',
      rn: 'Kurikira imigambi y’imico n’ubuhinga ikorwa na Umurundi Arts Team.',
    },
    noindex: true,
  },
  support: {
    title: {
      en: 'Support Us & Donate – UMURUNDI ART MANAGER',
      fr: 'Soutenir l’Équipe – UMURUNDI ART MANAGER',
      rn: 'Dushigikire – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Support Burundian youth arts, slam poetry, workshops, and community performances via Lumicash or Bitcoin Lightning.',
      fr: 'Soutenez la jeunesse artistique burundaise, les ateliers slam et nos spectacles via Lumicash ou Bitcoin Lightning.',
      rn: 'Shigikira urwaruka rw’abanyabuhinga mu Burundi ukoresheje Lumicash canke Bitcoin Lightning.',
    },
  },
  ai: {
    title: {
      en: 'UAT AI Assistant – UMURUNDI ART MANAGER',
      fr: 'Assistant UAT AI – UMURUNDI ART MANAGER',
      rn: 'UAT AI – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Ask UAT AI about Umurundi Arts Team history, Burundian artistic culture, events, and creative writing in English, French, or Kirundi.',
      fr: 'Posez vos questions à UAT AI sur Umurundi Arts Team, la culture artistique burundaise, les événements et l’écriture créative.',
      rn: 'Baza UAT AI ivyerekeye Umurundi Arts Team, imico y’Uburundi n’ibikorwa vyacu.',
    },
  },
  about: {
    title: {
      en: 'About Us – UMURUNDI ARTS TEAM',
      fr: 'À Propos – UMURUNDI ARTS TEAM',
      rn: 'Ibitwerekeye – UMURUNDI ARTS TEAM',
    },
    description: {
      en: 'Learn the story, mission, philosophy, and leadership of Umurundi Arts Team, founded in Ngozi, Burundi in 2022.',
      fr: 'Découvrez l’histoire, la mission, la philosophie et l’équipe dirigeante de Umurundi Arts Team, fondé à Ngozi en 2022.',
      rn: 'Menya kahise, intumbero n’indongozi za Umurundi Arts Team yatanguriye i Ngozi mu 2022.',
    },
  },
  communications: {
    title: {
      en: 'Announcements & News – UMURUNDI ART MANAGER',
      fr: 'Annonces & Actualités – UMURUNDI ART MANAGER',
      rn: 'Amakuru & Amatangazo – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Read official announcements, open calls, and community updates from Umurundi Arts Team.',
      fr: 'Consultez les annonces officielles, appels à talents et actualités de Umurundi Arts Team.',
      rn: 'Soma amatangazo n’amakuru yemewe ya Umurundi Arts Team.',
    },
  },
  departments: {
    title: {
      en: 'Departments – UMURUNDI ART MANAGER',
      fr: 'Départements – UMURUNDI ART MANAGER',
      rn: 'Ibice vy’Ibikorwa – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Explore artistic departments covering slam poetry, theatre, dance, music, visual arts, and digital storytelling.',
      fr: 'Explorez nos départements artistiques : slam, théâtre, danse, musique, arts visuels et création numérique.',
      rn: 'Menya ibice vy’ubuhinga vyacu: slam, intambo, umuziki n’ibindi.',
    },
  },
  members: {
    title: {
      en: 'Our Members – UMURUNDI ART MANAGER',
      fr: 'Nos Membres – UMURUNDI ART MANAGER',
      rn: 'Abanywanyi – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Meet approved members of Umurundi Arts Team and submit your membership application to join the collective.',
      fr: 'Découvrez les membres de Umurundi Arts Team et déposez votre demande d’adhésion pour rejoindre le collectif.',
      rn: 'Menya abanywanyi ba Umurundi Arts Team usabe n’uburenganzira bwo kwinjira.',
    },
  },
  partners: {
    title: {
      en: 'Partnerships – UMURUNDI ART MANAGER',
      fr: 'Partenariats – UMURUNDI ART MANAGER',
      rn: 'Abafashanya – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Discover cultural partners and institutions collaborating with Umurundi Arts Team.',
      fr: 'Découvrez les partenaires culturels et institutions collaborant avec Umurundi Arts Team.',
      rn: 'Menya abafashanya na Umurundi Arts Team mu guteza imbere imico.',
    },
  },
  messages: {
    title: {
      en: 'Messages – UMURUNDI ART MANAGER',
      fr: 'Messages – UMURUNDI ART MANAGER',
      rn: 'Ubutumwa – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Private messaging for Umurundi Arts Team members.',
      fr: 'Messagerie privée des membres de Umurundi Arts Team.',
      rn: 'Ubutumwa bw’abanywanyi ba Umurundi Arts Team.',
    },
    noindex: true,
  },
  tasks: {
    title: {
      en: 'Tasks & Commissions – UMURUNDI ART MANAGER',
      fr: 'Tâches & Commissions – UMURUNDI ART MANAGER',
      rn: 'Ibikorwa – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal task and commission coordination for Umurundi Arts Team.',
      fr: 'Coordination interne des tâches et commissions de Umurundi Arts Team.',
      rn: 'Gutunganya ibikorwa vy’imisi yose vya Umurundi Arts Team.',
    },
    noindex: true,
  },
  documents: {
    title: {
      en: 'Documents – UMURUNDI ART MANAGER',
      fr: 'Documents – UMURUNDI ART MANAGER',
      rn: 'Inyandiko – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal document library for Umurundi Arts Team members.',
      fr: 'Bibliothèque interne de documents pour les membres de Umurundi Arts Team.',
      rn: 'Inyandiko z’imbere za Umurundi Arts Team.',
    },
    noindex: true,
  },
  finances: {
    title: {
      en: 'Finances & Donations – UMURUNDI ART MANAGER',
      fr: 'Finances & Dons – UMURUNDI ART MANAGER',
      rn: 'Amafaranga & Imfashanyo – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Internal financial reporting for authorized Umurundi Arts Team officers.',
      fr: 'Suivi financier interne réservé aux responsables autorisés de Umurundi Arts Team.',
      rn: 'Raporo y’amafaranga y’abakozi babifitiye uburenganzira.',
    },
    noindex: true,
  },
  admin: {
    title: {
      en: 'Administration – UMURUNDI ART MANAGER',
      fr: 'Administration – UMURUNDI ART MANAGER',
      rn: 'Ubuyobozi – UMURUNDI ART MANAGER',
    },
    description: {
      en: 'Administration console for Umurundi Arts Team leadership.',
      fr: 'Console d’administration réservée à la direction de Umurundi Arts Team.',
      rn: 'Urwego rw’ubuyobozi bwa Umurundi Arts Team.',
    },
    noindex: true,
  },
  profile: {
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

export function SeoManager() {
  const { activeView, language, branding } = useApp();

  useEffect(() => {
    const lang: 'en' | 'fr' | 'rn' =
      language === 'fr' ? 'fr' : language === 'rn' ? 'rn' : 'en';
    const entry = VIEW_SEO[activeView] || VIEW_SEO.dashboard;
    const title = entry.title[lang];
    const description = entry.description[lang];
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const imageUrl = branding.logoUrl?.startsWith('http')
      ? branding.logoUrl
      : `${window.location.origin}/pwa-512x512.png`;

    document.documentElement.lang = lang;
    document.title = title;

    upsertMeta('meta[name="description"]', { name: 'description' }, description);
    upsertMeta(
      'meta[name="robots"]',
      { name: 'robots' },
      entry.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'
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
  }, [activeView, language, branding.logoUrl]);

  return null;
}
