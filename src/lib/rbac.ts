import type { PermissionDef, RoleDefinition } from './types';

export const PERMISSION_CATALOG: PermissionDef[] = [
  // Users & Membership
  { slug: 'users.read', name: 'View Users', module: 'Users', action: 'read', scope: 'all', description: 'View user accounts, statuses, and membership directory.' },
  { slug: 'users.create', name: 'Create Users', module: 'Users', action: 'create', scope: 'all', description: 'Create or invite member accounts.' },
  { slug: 'users.update', name: 'Update Users', module: 'Users', action: 'update', scope: 'all', description: 'Edit member profile details and departments.' },
  { slug: 'users.delete', name: 'Delete Users', module: 'Users', action: 'delete', scope: 'all', description: 'Remove member records.' },
  { slug: 'users.suspend', name: 'Suspend Users', module: 'Users', action: 'manage', scope: 'all', description: 'Suspend or reactivate user accounts.' },
  { slug: 'users.approve', name: 'Approve Memberships', module: 'Users', action: 'approve', scope: 'all', description: 'Approve or reject membership applications.' },
  { slug: 'users.manage_status', name: 'Activate / Suspend Accounts', module: 'Users', action: 'manage', scope: 'all', description: 'Activate or suspend user accounts.' },
  { slug: 'users.manage_roles', name: 'Assign User Roles', module: 'Users', action: 'manage', scope: 'all', description: 'Change user roles and multi-role assignments.' },

  // Roles & Permissions
  { slug: 'roles.read', name: 'View Roles', module: 'Roles', action: 'read', scope: 'all', description: 'Inspect system and custom role definitions.' },
  { slug: 'roles.assign', name: 'Assign Roles', module: 'Roles', action: 'manage', scope: 'all', description: 'Assign dynamic roles to authorized users.' },
  { slug: 'roles.manage', name: 'Manage Roles & Matrix', module: 'Roles', action: 'manage', scope: 'all', description: 'Create, edit, delete custom roles and modify permission matrix.' },

  // Posts & Community
  { slug: 'posts.read', name: 'Read Posts', module: 'Posts', action: 'read', scope: 'public', description: 'Read published posts visible to the user.' },
  { slug: 'posts.read_public', name: 'Read Public Posts', module: 'Posts', action: 'read', scope: 'public', description: 'View public community publications.' },
  { slug: 'posts.read_private', name: 'Read Internal Posts', module: 'Posts', action: 'read', scope: 'all', description: 'View member-only publications.' },
  { slug: 'posts.create', name: 'Create Posts', module: 'Posts', action: 'create', scope: 'own', description: 'Publish new posts in the community feed.' },
  { slug: 'content.submit', name: 'Submit Content for Review', module: 'Posts', action: 'create', scope: 'own', description: 'Submit artwork, music, or posts for moderation review.' },
  { slug: 'posts.update_own', name: 'Edit Own Posts', module: 'Posts', action: 'update', scope: 'own', description: 'Edit publications authored by the user.' },
  { slug: 'posts.update_any', name: 'Edit Any Post', module: 'Posts', action: 'update', scope: 'all', description: 'Edit any community publication.' },
  { slug: 'posts.delete_own', name: 'Delete Own Posts', module: 'Posts', action: 'delete', scope: 'own', description: 'Delete publications authored by the user.' },
  { slug: 'posts.delete_any', name: 'Delete Any Post', module: 'Posts', action: 'delete', scope: 'all', description: 'Delete any community publication.' },
  { slug: 'posts.publish', name: 'Publish Publicly', module: 'Posts', action: 'publish', scope: 'public', description: 'Publish official content visible to all visitors.' },
  { slug: 'posts.approve', name: 'Approve Submissions', module: 'Posts', action: 'approve', scope: 'all', description: 'Approve or reject user-submitted content.' },
  { slug: 'posts.moderate', name: 'Moderate Posts', module: 'Posts', action: 'manage', scope: 'all', description: 'Review and moderate community content.' },

  // Comments
  { slug: 'comments.create', name: 'Post Comments', module: 'Comments', action: 'create', scope: 'own', description: 'Comment on community posts.' },
  { slug: 'comments.update_own', name: 'Edit Own Comments', module: 'Comments', action: 'update', scope: 'own', description: 'Edit comments written by the user.' },
  { slug: 'comments.delete_own', name: 'Delete Own Comments', module: 'Comments', action: 'delete', scope: 'own', description: 'Delete comments written by the user.' },
  { slug: 'comments.moderate', name: 'Moderate Comments', module: 'Comments', action: 'manage', scope: 'all', description: 'Remove or moderate any comment.' },

  // Activities & Events
  { slug: 'activities.read', name: 'Read Activities', module: 'Activities', action: 'read', scope: 'public', description: 'View public events, workshops, and meetings.' },
  { slug: 'activities.create', name: 'Create Activities', module: 'Activities', action: 'create', scope: 'all', description: 'Schedule new events, rehearsals, and meetings.' },
  { slug: 'activities.update', name: 'Update Activities', module: 'Activities', action: 'update', scope: 'all', description: 'Edit event details and schedules.' },
  { slug: 'activities.delete', name: 'Delete Activities', module: 'Activities', action: 'delete', scope: 'all', description: 'Delete scheduled events or meetings.' },
  { slug: 'activities.report', name: 'Manage Reports & Attendance', module: 'Activities', action: 'manage', scope: 'all', description: 'Record attendance sheets and post-event outcome reports.' },
  { slug: 'events.create', name: 'Create Events', module: 'Activities', action: 'create', scope: 'all', description: 'Create official organizational events.' },
  { slug: 'events.update', name: 'Update Events', module: 'Activities', action: 'update', scope: 'all', description: 'Modify event schedules and participants.' },
  { slug: 'events.delete', name: 'Delete Events', module: 'Activities', action: 'delete', scope: 'all', description: 'Cancel or remove scheduled events.' },

  // Finances
  { slug: 'finances.read', name: 'Read Finances', module: 'Finances', action: 'read', scope: 'all', description: 'View FBu financial ledger, donations, and balances.' },
  { slug: 'finances.create', name: 'Create Entries', module: 'Finances', action: 'create', scope: 'all', description: 'Record income, donations, contributions, and expenses.' },
  { slug: 'finances.update', name: 'Update Entries', module: 'Finances', action: 'update', scope: 'all', description: 'Modify financial ledger entries.' },
  { slug: 'finances.delete', name: 'Delete Entries', module: 'Finances', action: 'delete', scope: 'all', description: 'Delete financial ledger entries.' },
  { slug: 'finances.export', name: 'Export Financial Reports', module: 'Finances', action: 'export', scope: 'all', description: 'Export CSV and printable PDF financial reports.' },

  // Communications & Notifications
  { slug: 'communications.read_public', name: 'Read Public News', module: 'Communications', action: 'read', scope: 'public', description: 'Read public announcements and news.' },
  { slug: 'communications.read_internal', name: 'Read Internal Dispatches', module: 'Communications', action: 'read', scope: 'all', description: 'Read member-only internal announcements.' },
  { slug: 'communications.create', name: 'Create Announcements', module: 'Communications', action: 'create', scope: 'all', description: 'Draft official announcements and articles.' },
  { slug: 'communications.update', name: 'Update Announcements', module: 'Communications', action: 'update', scope: 'all', description: 'Edit official announcements.' },
  { slug: 'communications.delete', name: 'Delete Announcements', module: 'Communications', action: 'delete', scope: 'all', description: 'Delete announcements.' },
  { slug: 'communications.publish', name: 'Publish Official Notices', module: 'Communications', action: 'publish', scope: 'public', description: 'Publish official presidential/urgent dispatches.' },
  { slug: 'notifications.send', name: 'Send Notifications', module: 'Communications', action: 'manage', scope: 'all', description: 'Dispatch platform alerts and official push notices.' },

  // Documents
  { slug: 'documents.public.read', name: 'Read Public Documents', module: 'Documents', action: 'read', scope: 'public', description: 'View publicly shared organizational documents.' },
  { slug: 'documents.internal.read', name: 'Read Internal Documents', module: 'Documents', action: 'read', scope: 'all', description: 'Access confidential and internal archive files.' },
  { slug: 'documents.read', name: 'Read Documents', module: 'Documents', action: 'read', scope: 'all', description: 'Access organizational archive documents.' },
  { slug: 'documents.create', name: 'Create Documents', module: 'Documents', action: 'create', scope: 'all', description: 'Add new organizational archive documents.' },
  { slug: 'documents.upload', name: 'Upload Documents', module: 'Documents', action: 'create', scope: 'all', description: 'Upload minutes, reports, and archive records.' },
  { slug: 'documents.update', name: 'Update Documents', module: 'Documents', action: 'update', scope: 'all', description: 'Edit document metadata.' },
  { slug: 'documents.delete', name: 'Delete Documents', module: 'Documents', action: 'delete', scope: 'all', description: 'Remove archive documents.' },
  { slug: 'documents.export', name: 'Export Documents', module: 'Documents', action: 'export', scope: 'all', description: 'Download or export official documents.' },

  // Artists, Portfolios & Studio
  { slug: 'artists.read', name: 'Read Artist Profiles', module: 'Artists', action: 'read', scope: 'public', description: 'View authorized public artist portfolios.' },
  { slug: 'artists.create', name: 'Create Artist Profiles', module: 'Artists', action: 'create', scope: 'all', description: 'Add artist entries to the talent directory.' },
  { slug: 'artists.update', name: 'Update Artists & Projects', module: 'Artists', action: 'update', scope: 'all', description: 'Edit artist portfolios, projects, and productions.' },
  { slug: 'artists.delete', name: 'Delete Artists', module: 'Artists', action: 'delete', scope: 'all', description: 'Remove artist profiles.' },
  { slug: 'portfolio.manage', name: 'Manage Personal Portfolio', module: 'Artists', action: 'manage', scope: 'own', description: 'Upload artworks, music, and creations to personal portfolio.' },
  { slug: 'studio.manage', name: 'Manage Studio & Productions', module: 'Artists', action: 'manage', scope: 'all', description: 'Coordinate studio bookings, recordings, and production tasks.' },

  // Gallery, Tasks, Messaging
  { slug: 'gallery.read', name: 'View Public Gallery', module: 'Gallery', action: 'read', scope: 'public', description: 'View public photo and video galleries.' },
  { slug: 'gallery.manage', name: 'Manage Gallery', module: 'Gallery', action: 'manage', scope: 'all', description: 'Upload and curate official photo/video albums.' },
  { slug: 'tasks.manage', name: 'Manage Commission Tasks', module: 'Tasks', action: 'manage', scope: 'commission', description: 'Create, assign, and track department/commission tasks.' },
  { slug: 'messages.internal', name: 'Internal Messaging', module: 'Messages', action: 'create', scope: 'own', description: 'Join department channels and send direct messages.' },

  // Governance, Settings & AI
  { slug: 'audit.read', name: 'View Audit Logs', module: 'Governance', action: 'read', scope: 'all', description: 'Inspect immutable audit logs and access history.' },
  { slug: 'settings.manage', name: 'Manage Branding & Settings', module: 'Governance', action: 'manage', scope: 'all', description: 'Update official logo, name, and club settings.' },
  { slug: 'system.settings', name: 'System Configuration', module: 'Governance', action: 'manage', scope: 'all', description: 'Manage protected system configuration and backups.' },
  { slug: 'ai.use_public', name: 'Use Public UAT AI', module: 'UAT AI', action: 'read', scope: 'public', description: 'Ask UAT AI about public club information and navigation.' },
  { slug: 'ai.use_internal', name: 'Use Role-Aware UAT AI', module: 'UAT AI', action: 'read', scope: 'own', description: 'Query authorized internal club data via UAT AI.' },
];

export const ALL_PERMISSION_SLUGS = PERMISSION_CATALOG.map((p) => p.slug);

export const DEFAULT_SYSTEM_ROLES: RoleDefinition[] = [
  {
    name: 'Super Administrator',
    slug: 'super_admin',
    description: 'Complete unrestricted control over roles, permissions, users, finances, branding, security logs, and system settings.',
    permissions: [...ALL_PERMISSION_SLUGS],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Administrator',
    slug: 'admin',
    description: 'Operational administrator managing members, content moderation, events, communications, and reports.',
    permissions: [
      'users.read', 'users.create', 'users.update', 'users.approve', 'users.suspend', 'users.manage_status',
      'roles.read',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'content.submit',
      'posts.update_own', 'posts.update_any', 'posts.delete_own', 'posts.delete_any', 'posts.publish', 'posts.approve', 'posts.moderate',
      'comments.create', 'comments.update_own', 'comments.delete_own', 'comments.moderate',
      'activities.read', 'activities.create', 'activities.update', 'activities.delete', 'activities.report',
      'events.create', 'events.update', 'events.delete',
      'communications.read_public', 'communications.read_internal', 'communications.create', 'communications.update', 'communications.delete', 'communications.publish', 'notifications.send',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.create', 'documents.upload', 'documents.update', 'documents.export',
      'artists.read', 'artists.create', 'artists.update', 'portfolio.manage', 'studio.manage',
      'gallery.read', 'gallery.manage', 'tasks.manage', 'messages.internal',
      'audit.read', 'settings.manage', 'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'President',
    slug: 'president',
    description: 'Executive leadership overseeing official content, members, departments, strategic projects, and reports.',
    permissions: [
      'users.read', 'users.approve', 'roles.read',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own', 'posts.publish', 'posts.approve', 'posts.moderate',
      'comments.create', 'comments.update_own', 'comments.delete_own', 'comments.moderate',
      'activities.read', 'activities.create', 'activities.update', 'activities.report',
      'events.create', 'events.update',
      'finances.read', 'finances.export',
      'communications.read_public', 'communications.read_internal', 'communications.create', 'communications.update', 'communications.publish', 'notifications.send',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.create', 'documents.upload', 'documents.export',
      'artists.read', 'gallery.read', 'tasks.manage', 'messages.internal',
      'audit.read', 'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Vice President',
    slug: 'vice_president',
    description: 'Assists the President across activities, projects, department coordination, and delegated validation.',
    permissions: [
      'users.read',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own', 'posts.publish', 'posts.approve',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read', 'activities.create', 'activities.update', 'activities.report',
      'events.create', 'events.update',
      'communications.read_public', 'communications.read_internal', 'communications.create', 'communications.publish', 'notifications.send',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.upload', 'documents.export',
      'artists.read', 'gallery.read', 'tasks.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Secretary General',
    slug: 'secretary_general',
    description: 'Manages official documents, archives, meeting records, membership applications, and announcements.',
    permissions: [
      'users.read', 'users.approve',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read', 'activities.create', 'activities.update', 'activities.report',
      'events.create', 'events.update',
      'communications.read_public', 'communications.read_internal', 'communications.create', 'notifications.send',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.create', 'documents.upload', 'documents.update', 'documents.delete', 'documents.export',
      'artists.read', 'gallery.read', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Treasurer',
    slug: 'treasurer',
    description: 'Manages income, expenses, donation records, and financial reporting.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read',
      'finances.read', 'finances.create', 'finances.update', 'finances.delete', 'finances.export',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.upload', 'documents.export',
      'artists.read', 'gallery.read', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Communication Manager',
    slug: 'communication_manager',
    description: 'Manages official posts, announcements, social media content, galleries, and newsletters.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.update_any', 'posts.delete_own', 'posts.delete_any', 'posts.publish', 'posts.approve', 'posts.moderate',
      'comments.create', 'comments.update_own', 'comments.delete_own', 'comments.moderate',
      'activities.read',
      'communications.read_public', 'communications.read_internal', 'communications.create', 'communications.update', 'communications.delete', 'communications.publish', 'notifications.send',
      'documents.public.read', 'documents.read',
      'artists.read', 'gallery.read', 'gallery.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Artistic Director',
    slug: 'artistic_director',
    description: 'Oversees artistic projects, talent directory, artwork approvals, and creative calendar.',
    permissions: [
      'users.read',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own', 'posts.publish', 'posts.approve',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read', 'activities.create', 'activities.update', 'activities.report',
      'events.create', 'events.update',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.upload',
      'artists.read', 'artists.create', 'artists.update', 'artists.delete', 'portfolio.manage', 'studio.manage',
      'gallery.read', 'gallery.manage', 'tasks.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Studio Manager',
    slug: 'studio_manager',
    description: 'Manages studio bookings, production projects, audio/video assets, and studio tasks.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read', 'documents.read',
      'artists.read', 'studio.manage', 'gallery.read', 'gallery.manage', 'tasks.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Event Manager',
    slug: 'event_manager',
    description: 'Creates and manages events, schedules, registrations, and attendance tracking.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read', 'activities.create', 'activities.update', 'activities.delete', 'activities.report',
      'events.create', 'events.update', 'events.delete',
      'communications.read_public', 'communications.read_internal', 'notifications.send',
      'documents.public.read', 'documents.read',
      'artists.read', 'gallery.read', 'tasks.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Department Manager',
    slug: 'department_manager',
    description: 'Leads assigned departmental tasks, activities, members, and reports.',
    permissions: [
      'users.read',
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read', 'activities.create', 'activities.report',
      'events.create',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read', 'documents.internal.read', 'documents.read', 'documents.upload',
      'artists.read', 'gallery.read', 'tasks.manage', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Moderator',
    slug: 'moderator',
    description: 'Reviews posts, comments, and reports; approves or rejects user submissions.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'posts.update_own', 'posts.delete_own', 'posts.approve', 'posts.moderate',
      'comments.create', 'comments.update_own', 'comments.delete_own', 'comments.moderate',
      'activities.read',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read',
      'artists.read', 'gallery.read', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Member',
    slug: 'member',
    description: 'Approved club member with access to internal resources, posts, tasks, and team collaboration.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'content.submit',
      'posts.update_own', 'posts.delete_own', 'posts.publish',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read', 'documents.internal.read', 'documents.read',
      'artists.read', 'gallery.read', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Artist',
    slug: 'artist',
    description: 'Verified creative artist managing personal portfolio, artworks, music, videos, and submissions.',
    permissions: [
      'posts.read', 'posts.read_public', 'posts.read_private', 'posts.create', 'content.submit',
      'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read',
      'communications.read_public', 'communications.read_internal',
      'documents.public.read',
      'artists.read', 'portfolio.manage', 'gallery.read', 'messages.internal',
      'ai.use_public', 'ai.use_internal',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Authenticated User',
    slug: 'user',
    description: 'Default role after registration: interact with community, customize profile, apply for membership, and submit content for review.',
    permissions: [
      'posts.read', 'posts.read_public', 'content.submit',
      'posts.update_own', 'posts.delete_own',
      'comments.create', 'comments.update_own', 'comments.delete_own',
      'activities.read',
      'communications.read_public',
      'documents.public.read',
      'artists.read', 'gallery.read',
      'ai.use_public',
    ],
    isSystemRole: true,
    isActive: true,
  },
  {
    name: 'Visitor',
    slug: 'visitor',
    description: 'Virtual read-only public visitor without account privileges: browse showcases, share, donate, and use public UAT AI.',
    permissions: [
      'posts.read', 'posts.read_public',
      'activities.read',
      'communications.read_public',
      'documents.public.read',
      'artists.read',
      'gallery.read',
      'ai.use_public',
    ],
    isSystemRole: true,
    isActive: true,
  },
];

// Backward-compatible aliases so existing stored role docs keep their full permissions
const ROLE_ALIASES: Record<string, string> = {
  secretary: 'secretary_general',
  artistic_manager: 'artistic_director',
  commission_leader: 'department_manager',
};

export function resolveEffectivePermissions(
  roleSlugs: string[],
  roles: RoleDefinition[],
  isSuspended: boolean
): Set<string> {
  if (isSuspended) {
    return new Set<string>();
  }
  const activeRoles = roleSlugs.length > 0 ? roleSlugs : ['visitor'];
  const permSet = new Set<string>();
  for (const rawSlug of activeRoles) {
    const slug = ROLE_ALIASES[rawSlug] || rawSlug;
    const def = roles.find((r) => (r.slug === rawSlug || r.slug === slug) && r.isActive);
    if (def) {
      for (const p of def.permissions) {
        permSet.add(p);
      }
    } else {
      const fallback = DEFAULT_SYSTEM_ROLES.find((r) => r.slug === slug || r.slug === rawSlug);
      if (fallback) {
        for (const p of fallback.permissions) {
          permSet.add(p);
        }
      }
    }
  }
  return permSet;
}

export type DashboardPersona =
  | 'suspended'
  | 'super_admin'
  | 'executive'
  | 'manager'
  | 'moderator'
  | 'artist'
  | 'member'
  | 'user'
  | 'visitor';

export function getDashboardPersona(
  roleSlugs: string[],
  isAuthenticated: boolean,
  isSuspended: boolean
): DashboardPersona {
  if (!isAuthenticated) return 'visitor';
  if (isSuspended) return 'suspended';
  const normalized = roleSlugs.map((s) => ROLE_ALIASES[s] || s);
  if (normalized.includes('super_admin')) return 'super_admin';
  if (
    normalized.some((s) =>
      ['admin', 'president', 'vice_president', 'secretary_general', 'treasurer'].includes(s)
    )
  ) {
    return 'executive';
  }
  if (
    normalized.some((s) =>
      ['communication_manager', 'artistic_director', 'studio_manager', 'event_manager', 'department_manager'].includes(s)
    )
  ) {
    return 'manager';
  }
  if (normalized.includes('moderator')) return 'moderator';
  if (normalized.includes('artist')) return 'artist';
  if (normalized.includes('member')) return 'member';
  if (normalized.includes('user')) return 'user';
  return 'visitor';
}

export function slugifyRoleName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function getRoleDisplayName(slug: string, roles: RoleDefinition[]): string {
  const aliased = ROLE_ALIASES[slug] || slug;
  const found = roles.find((r) => r.slug === slug || r.slug === aliased);
  if (found) return found.name;
  const fallback = DEFAULT_SYSTEM_ROLES.find((r) => r.slug === slug || r.slug === aliased);
  if (fallback) return fallback.name;
  return slug.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function groupPermissionsByModule(
  perms: PermissionDef[] = PERMISSION_CATALOG
): Record<string, PermissionDef[]> {
  return perms.reduce<Record<string, PermissionDef[]>>((acc, perm) => {
    if (!acc[perm.module]) acc[perm.module] = [];
    acc[perm.module].push(perm);
    return acc;
  }, {});
}
