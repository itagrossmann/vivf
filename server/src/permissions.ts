export type RoleId =
  | 'admin'
  | 'chair'
  | 'secretary'
  | 'treasurer'
  | 'member'
  | 'deputy'
  | 'auditor';

export type PermissionId =
  | 'meetings:view'
  | 'meetings:manage'
  | 'agenda:edit'
  | 'minutes:view'
  | 'minutes:edit'
  | 'minutes:approve'
  | 'documents:view'
  | 'documents:upload'
  | 'documents:delete'
  | 'documents:restricted'
  | 'users:view'
  | 'users:manage'
  | 'org:manage'
  | 'website:manage';

export interface RoleMeta {
  id: RoleId;
  label: string;
  description: string;
  badgeColor: string;
  defaultPermissions: PermissionId[];
}

export interface PermissionMeta {
  id: PermissionId;
  group: 'Möten & Agenda' | 'Protokoll' | 'Dokument' | 'Användare & Organisation';
  label: string;
  description: string;
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  {
    id: 'meetings:view',
    group: 'Möten & Agenda',
    label: 'Visa möten & dagordningar',
    description: 'Se kommande och genomförda möten, kallelser och dagordningar.',
  },
  {
    id: 'meetings:manage',
    group: 'Möten & Agenda',
    label: 'Skapa & hantera möten',
    description: 'Skapa nya styrelsemöten, redigera detaljer, närvaro och ta bort möten.',
  },
  {
    id: 'agenda:edit',
    group: 'Möten & Agenda',
    label: 'Redigera dagordning',
    description: 'Lägga till, ändra, ta bort och ändra ordning på dagordningspunkter.',
  },
  {
    id: 'minutes:view',
    group: 'Protokoll',
    label: 'Läsa protokoll',
    description: 'Läsa och skriva ut styrelseprotokoll.',
  },
  {
    id: 'minutes:edit',
    group: 'Protokoll',
    label: 'Skriva & redigera protokoll',
    description: 'Skriva protokollstext, beslutsrader, reservationer och skicka för justering.',
  },
  {
    id: 'minutes:approve',
    group: 'Protokoll',
    label: 'Justera protokoll',
    description: 'Digitalt signera/justera protokoll som ordförande, sekreterare eller justerare.',
  },
  {
    id: 'documents:view',
    group: 'Dokument',
    label: 'Visa & ladda ner dokument',
    description: 'Komma åt dokumentarkivet och ladda ner styrelsedokument.',
  },
  {
    id: 'documents:upload',
    group: 'Dokument',
    label: 'Ladda upp dokument',
    description: 'Ladda upp nya filer och koppla underlag till möten.',
  },
  {
    id: 'documents:delete',
    group: 'Dokument',
    label: 'Ta bort dokument',
    description: 'Permanent radera dokument ur arkivet.',
  },
  {
    id: 'documents:restricted',
    group: 'Dokument',
    label: 'Åtkomst till begränsade dokument',
    description: 'Se och ladda upp konfidentiella/begränsade dokument (t.ex. ekonomi, personal, avtal).',
  },
  {
    id: 'users:view',
    group: 'Användare & Organisation',
    label: 'Visa styrelse & användare',
    description: 'Se förteckning över styrelsemedlemmar, roller och kontaktuppgifter.',
  },
  {
    id: 'users:manage',
    group: 'Användare & Organisation',
    label: 'Hantera användare & rättigheter',
    description: 'Bjuda in medlemmar, ändra roller, rättighetsmatris och avaktivera konton.',
  },
  {
    id: 'org:manage',
    group: 'Användare & Organisation',
    label: 'Föreningsinställningar',
    description: 'Ändra föreningens uppgifter, organisationsnummer och generella inställningar.',
  },
  {
    id: 'website:manage',
    group: 'Användare & Organisation',
    label: 'Hantera föreningens hemsida & ärenden',
    description: 'Redigera publik hemsida (nyheter, FAQ, välkomstbrev, årsarkiv, kontakt) och hantera inkomna medlemsärenden.',
  },
];

export const ROLES: RoleMeta[] = [
  {
    id: 'admin',
    label: 'Administratör',
    description: 'Full kontroll över föreningen, användare, rättigheter, möten och dokument.',
    badgeColor: 'emerald',
    defaultPermissions: ALL_PERMISSIONS.map((p) => p.id),
  },
  {
    id: 'chair',
    label: 'Ordförande',
    description: 'Leder styrelsens arbete, kallar till möten, justerar protokoll och har alltid full behörighet.',
    badgeColor: 'teal',
    defaultPermissions: ALL_PERMISSIONS.map((p) => p.id),
  },
  {
    id: 'secretary',
    label: 'Sekreterare',
    description: 'Hanterar dagordningar, skriver protokoll och organiserar mötesdokument.',
    badgeColor: 'sky',
    defaultPermissions: [
      'meetings:view',
      'meetings:manage',
      'agenda:edit',
      'minutes:view',
      'minutes:edit',
      'minutes:approve',
      'documents:view',
      'documents:upload',
      'documents:delete',
      'users:view',
      'website:manage',
    ],
  },
  {
    id: 'treasurer',
    label: 'Kassör',
    description: 'Ansvarar för ekonomi, budgetunderlag och har åtkomst till begränsade dokument.',
    badgeColor: 'amber',
    defaultPermissions: [
      'meetings:view',
      'agenda:edit',
      'minutes:view',
      'minutes:approve',
      'documents:view',
      'documents:upload',
      'documents:restricted',
      'users:view',
    ],
  },
  {
    id: 'member',
    label: 'Styrelseledamot',
    description: 'Ordinarie ledamot som deltar på möten, läser underlag och kan utses till justerare.',
    badgeColor: 'slate',
    defaultPermissions: [
      'meetings:view',
      'minutes:view',
      'minutes:approve',
      'documents:view',
      'documents:upload',
      'users:view',
    ],
  },
  {
    id: 'deputy',
    label: 'Suppleant',
    description: 'Ersättare i styrelsen med läsbehörighet till möten, protokoll och styrelsedokument.',
    badgeColor: 'zinc',
    defaultPermissions: [
      'meetings:view',
      'minutes:view',
      'documents:view',
      'users:view',
    ],
  },
  {
    id: 'auditor',
    label: 'Revisor',
    description: 'Granskande roll med läsbehörighet till protokoll och ekonomiska dokument, utan redigeringsrätt.',
    badgeColor: 'violet',
    defaultPermissions: [
      'meetings:view',
      'minutes:view',
      'documents:view',
      'documents:restricted',
      'users:view',
    ],
  },
];

export const ROLE_MAP: Record<RoleId, RoleMeta> = Object.fromEntries(
  ROLES.map((r) => [r.id, r])
) as Record<RoleId, RoleMeta>;

export interface CustomPermissions {
  grant?: PermissionId[];
  revoke?: PermissionId[];
}

export function getDefaultRoleMatrix(): Record<RoleId, PermissionId[]> {
  return Object.fromEntries(
    ROLES.map((r) => [r.id, [...r.defaultPermissions]])
  ) as Record<RoleId, PermissionId[]>;
}

export function resolveRoleMatrix(orgRolePermissionsJson?: string | null): Record<RoleId, PermissionId[]> {
  const base = getDefaultRoleMatrix();
  if (!orgRolePermissionsJson) return base;
  try {
    const parsed = JSON.parse(orgRolePermissionsJson) as Partial<Record<RoleId, PermissionId[]>>;
    for (const role of ROLES) {
      // Admin and Chair always keep all permissions to prevent accidental lockout
      if (role.id === 'admin' || role.id === 'chair') {
        base[role.id] = ALL_PERMISSIONS.map((p) => p.id);
      } else if (Array.isArray(parsed[role.id])) {
        base[role.id] = parsed[role.id]!;
      }
    }
  } catch {
    // Fallback to defaults
  }
  return base;
}

export function resolveUserPermissions(
  role: RoleId,
  orgRolePermissionsJson?: string | null,
  customPermissionsJson?: string | null,
  isSystemAdmin = false
): PermissionId[] {
  if (isSystemAdmin || role === 'admin' || role === 'chair') {
    return ALL_PERMISSIONS.map((p) => p.id);
  }

  const matrix = resolveRoleMatrix(orgRolePermissionsJson);
  const perms = new Set<PermissionId>(matrix[role] ?? []);

  if (customPermissionsJson) {
    try {
      const custom = JSON.parse(customPermissionsJson) as CustomPermissions;
      if (Array.isArray(custom.grant)) {
        for (const p of custom.grant) perms.add(p);
      }
      if (Array.isArray(custom.revoke)) {
        for (const p of custom.revoke) perms.delete(p);
      }
    } catch {
      // Ignore invalid JSON
    }
  }

  return Array.from(perms);
}

export function canAccessDocument(
  accessLevel: string,
  role: RoleId,
  permissions: PermissionId[]
): boolean {
  if (!permissions.includes('documents:view')) return false;
  if (accessLevel === 'restricted') {
    return permissions.includes('documents:restricted');
  }
  if (accessLevel === 'board') {
    return true;
  }
  return true; // 'all'
}

