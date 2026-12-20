// Ship liveries (D30): cosmetic paint schemes. They change only how the ship
// looks. Colours come from the 12-colour palette (GDD "Look and feel"): `body`
// paints the hull plates, `trim` the outline. Not the Paint part, which is a
// protective coating that cuts repair bills.

export type LiverySource =
  | { kind: 'free' }
  | { kind: 'rank'; rank: number }
  | { kind: 'buy'; price: number }
  | { kind: 'achievement'; id: string }
  | { kind: 'prestige' };

export interface Livery {
  readonly id: string;
  readonly name: string;
  readonly body: string;
  readonly trim: string;
  readonly source: LiverySource;
}

export const LIVERIES: readonly Livery[] = [
  { id: 'standard', name: 'Yard Grey', body: '#5B6B7C', trim: '#2F3B4A', source: { kind: 'free' } },
  { id: 'rust', name: 'Colony Rust', body: '#A9532C', trim: '#2F3B4A', source: { kind: 'rank', rank: 1 } },
  { id: 'copper', name: 'Burnished Copper', body: '#D9793F', trim: '#A9532C', source: { kind: 'rank', rank: 3 } },
  { id: 'bone', name: 'Bone White', body: '#E6E0D2', trim: '#5B6B7C', source: { kind: 'rank', rank: 5 } },
  { id: 'signal', name: 'Signal Red', body: '#E0453A', trim: '#07090D', source: { kind: 'rank', rank: 8 } },
  { id: 'cyan', name: 'HUD Cyan', body: '#4FD1E8', trim: '#1E2733', source: { kind: 'buy', price: 20_000 } },
  { id: 'void', name: 'Void Black', body: '#1E2733', trim: '#07090D', source: { kind: 'buy', price: 75_000 } },
  { id: 'hazard', name: 'Hazard Amber', body: '#F2A93B', trim: '#07090D', source: { kind: 'achievement', id: 'masterwork' } },
  { id: 'gold', name: 'Prestige Gold', body: '#FFD66B', trim: '#F2A93B', source: { kind: 'prestige' } },
];

const BY_ID = new Map(LIVERIES.map((l) => [l.id, l]));
export const getLivery = (id: string): Livery => BY_ID.get(id) ?? LIVERIES[0]!;
export const isLiveryId = (id: string): boolean => BY_ID.has(id);
