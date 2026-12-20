// Screen-only state (not saved): which screen is open and form choices.

export type Route = 'map' | 'mining' | 'refining' | 'crafting' | 'stall' | 'city' | 'inventory' | 'hangar' | 'settings' | 'queue' | 'records';
export type CityTab = 'mission' | 'tasks' | 'present' | 'works';
export type TradeTab = 'stall' | 'broker' | 'kits';
/** Sites on the asteroid map: the three colonies, the oil fields and the abandoned colony. */
export type MapSite = 'authority' | 'union' | 'corporate' | 'oil' | 'abandoned';

export const ui = {
  route: 'map' as Route,
  cityTab: 'mission' as CityTab,
  tradeTab: 'stall' as TradeTab,
  /** Site highlighted in the map's side panel (defaults to where you are). */
  mapSite: null as MapSite | null,
  /** Action bar drop-down that's open. */
  panel: null as 'log' | null,
  /** Workshop tab. */
  craftTab: 'items' as 'items' | 'parts',
  /** Show every locked craftable instead of the next two. */
  showAllCraft: false,
  /** Ship parts showing all three tiers. */
  openTiers: {} as Record<string, boolean>,
  /** Part or system selected in the hangar. */
  hangarSlot: 'hull' as string,
  /** Item picked in the stall's inventory grid. */
  stallItem: null as string | null,
  /** Spot picked on the stall picture (0–5): shows that ware's price, or what to put there. */
  stallSpot: 0,
  /** Action whose "+ Queue" is asking how long (`kind:target`). */
  queuePick: null as string | null,
  /** Amounts typed into cash-out rows, by item id. */
  amounts: {} as Record<string, number>,
  /** Inventory item whose quality stacks are expanded. */
  openItem: null as string | null,
  toast: '' as string,
  /** Settings screen: the shown export code, the pasted import code, and the two-tap reset. */
  exportText: '',
  importText: '',
  resetArmed: false,
  /** The return screen has been tapped to skip its animation. */
  rsSkipped: false,
  /** The private preview build (enables save-rewriting dev shortcuts). */
  preview: false,
  /** Dev tools (?dev=1 or dev build). Never touch offline time (PLAN.md A2). */
  dev: false,
};
