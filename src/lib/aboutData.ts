import { BRAND_ASSETS } from './assets';
import type { AboutSettings, AboutShowcaseItem } from './types';

export const DEFAULT_SHOWCASE_ITEMS: AboutShowcaseItem[] = [
  {
    label: 'Slam & Spoken Word',
    category: 'Slam & Spoken Word',
    imageUrl: BRAND_ASSETS.slamPoetry,
    caption: 'Youth spoken-word performances, poetry nights, and stage recitals across Burundi.',
  },
  {
    label: 'Heritage Dance',
    category: 'Heritage Dance',
    imageUrl: BRAND_ASSETS.danceTroupe,
    caption: 'Traditional Burundian rhythm fused with contemporary stage choreography.',
  },
  {
    label: 'Music Production',
    category: 'Music Production',
    imageUrl: BRAND_ASSETS.musicStudio,
    caption: 'Acoustic vocals, percussion tracking, and youth collective studio releases.',
  },
  {
    label: 'Visual Exhibitions',
    category: 'Visual Exhibitions',
    imageUrl: BRAND_ASSETS.artGallery,
    caption: 'Contemporary painting, photography, and community art promenades.',
  },
];

export const DEFAULT_ABOUT_SETTINGS: Omit<AboutSettings, 'updatedBy' | 'updatedAt'> = {
  orgName: 'UMURUNDI ART TEAM',
  locationLabel: 'Ngozi, Burundi · Performance Artists',
  tagline: 'Empowering Young Talents Through Art, Creativity and Culture.',
  heroImageUrl: BRAND_ASSETS.heroStage,
  logoUrl: BRAND_ASSETS.logo,
  missionTitle: 'Our Mission',
  missionBody:
    'UMURUNDI ART TEAM is a youth-centered Burundian cultural collective uniting poets, slam performers, musicians, traditional and contemporary dancers, theatre actors, filmmakers, and visual artists under one structured creative ecosystem.\n\nWe believe creative expression builds civic leadership, preserves heritage, and opens sustainable pathways for emerging artists across Burundi and East Africa.',
  philosophyTitle: 'Core Philosophy',
  philosophyItems: [
    { title: 'Art', description: 'Craftsmanship across stage, sound, and visual media.' },
    { title: 'Culture', description: 'Honoring Burundian heritage with modern voice.' },
    { title: 'Community', description: 'Mutual mentorship and inclusive belonging.' },
    { title: 'Innovation', description: 'Digital tools and bold storytelling formats.' },
    { title: 'Excellence', description: 'Disciplined rehearsal, governance, and impact.' },
  ],
  showcaseItems: DEFAULT_SHOWCASE_ITEMS,
  footerNote: 'Official Digital Platform · UMURUNDI ART MANAGER',
};

/** Maps legacy short category names to the 4 curated gallery showcase labels. */
export function matchesGalleryCategory(itemCategory: string, selectedFilter: string): boolean {
  if (selectedFilter === 'All') return true;
  const norm = (itemCategory || '').trim().toLowerCase();
  const sel = selectedFilter.trim().toLowerCase();
  if (norm === sel) return true;
  if (sel === 'slam & spoken word') return norm === 'slam' || norm === 'poetry' || norm.includes('slam');
  if (sel === 'heritage dance') return norm === 'dance' || norm.includes('dance');
  if (sel === 'music production') return norm === 'music' || norm.includes('music');
  if (sel === 'visual exhibitions') return norm === 'visual arts' || norm === 'visual' || norm.includes('exhibition') || norm.includes('painting');
  return false;
}

export const GALLERY_FILTER_CATEGORIES = [
  'All',
  'Slam & Spoken Word',
  'Heritage Dance',
  'Music Production',
  'Visual Exhibitions',
  'Theatre',
] as const;

export const GALLERY_CATEGORY_PRESET_KEY = 'umurundi_gallery_filter_preset';

export function setGalleryPresetFilter(category: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(GALLERY_CATEGORY_PRESET_KEY, category);
  } catch {
    // ignore storage errors
  }
}

export function consumeGalleryPresetFilter(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.sessionStorage.getItem(GALLERY_CATEGORY_PRESET_KEY);
    if (value) window.sessionStorage.removeItem(GALLERY_CATEGORY_PRESET_KEY);
    return value;
  } catch {
    return null;
  }
}
