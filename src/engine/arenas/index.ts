import type { ArenaBoard, Direction, GridPos, SpawnPoint, TileType } from '../types';

export interface ArenaTemplate {
  id: string;
  name: string;
  description: string;
  gridSize: number;
  pitCoords: GridPos[];
  spawnPoints: SpawnPoint[];
}

export const DEFAULT_ARENA_ID = 'compact-7x7';

/**
 * Generates 8 unique perimeter floor spawn points facing inward for any odd gridSize >= 5.
 */
function buildPerimeterSpawns(gridSize: number): SpawnPoint[] {
  const last = gridSize - 1;
  const mid = Math.floor(gridSize / 2);

  return [
    { pos: { x: 0, y: 0 }, facing: 'E' },
    { pos: { x: last, y: 0 }, facing: 'S' },
    { pos: { x: last, y: last }, facing: 'W' },
    { pos: { x: 0, y: last }, facing: 'N' },
    { pos: { x: mid, y: 0 }, facing: 'S' },
    { pos: { x: last, y: mid }, facing: 'W' },
    { pos: { x: mid, y: last }, facing: 'N' },
    { pos: { x: 0, y: mid }, facing: 'E' },
  ];
}

export const ARENA_TEMPLATES: Record<string, ArenaTemplate> = {
  'pocket-5x5': {
    id: 'pocket-5x5',
    name: 'Pocket Scrapyard',
    description: 'Tight 5x5 brawler with a treacherous center pit.',
    gridSize: 5,
    pitCoords: [{ x: 2, y: 2 }],
    spawnPoints: buildPerimeterSpawns(5),
  },
  'compact-7x7': {
    id: 'compact-7x7',
    name: 'Party Pit',
    description: 'Signature 7x7 arena ringed with 4 tactical corner pits.',
    gridSize: 7,
    pitCoords: [
      { x: 2, y: 2 },
      { x: 4, y: 2 },
      { x: 2, y: 4 },
      { x: 4, y: 4 },
    ],
    spawnPoints: buildPerimeterSpawns(7),
  },
  'standard-9x9': {
    id: 'standard-9x9',
    name: 'Foundry Cross',
    description: 'Balanced 9x9 battleground with 5 cross-formation pits.',
    gridSize: 9,
    pitCoords: [
      { x: 4, y: 4 },
      { x: 2, y: 2 },
      { x: 6, y: 2 },
      { x: 2, y: 6 },
      { x: 6, y: 6 },
    ],
    spawnPoints: buildPerimeterSpawns(9),
  },
  'mega-11x11': {
    id: 'mega-11x11',
    name: 'Grand Arena',
    description: 'Sprawling 11x11 stadium with 5 tactical pit islands.',
    gridSize: 11,
    pitCoords: [
      { x: 3, y: 3 },
      { x: 7, y: 3 },
      { x: 5, y: 5 },
      { x: 3, y: 7 },
      { x: 7, y: 7 },
    ],
    spawnPoints: buildPerimeterSpawns(11),
  },
};

export const ARENA_LIST: ArenaTemplate[] = [
  ARENA_TEMPLATES['pocket-5x5'],
  ARENA_TEMPLATES['compact-7x7'],
  ARENA_TEMPLATES['standard-9x9'],
  ARENA_TEMPLATES['mega-11x11'],
];

/**
 * Looks up an ArenaTemplate by ID, falling back to 'compact-7x7'.
 */
export function getArenaTemplate(arenaId?: string): ArenaTemplate {
  if (arenaId && Object.prototype.hasOwnProperty.call(ARENA_TEMPLATES, arenaId)) {
    return ARENA_TEMPLATES[arenaId];
  }
  return ARENA_TEMPLATES[DEFAULT_ARENA_ID];
}

function isCoordInBounds(pos: GridPos, gridSize: number): boolean {
  return pos.x >= 0 && pos.x < gridSize && pos.y >= 0 && pos.y < gridSize;
}

/**
 * Builds and validates a concrete ArenaBoard from a registered ArenaTemplate.
 */
export function buildArenaBoard(arenaId?: string): ArenaBoard {
  const template = getArenaTemplate(arenaId);
  const { gridSize } = template;

  const tiles: TileType[][] = Array.from({ length: gridSize }, () =>
    Array.from({ length: gridSize }, (): TileType => 'FLOOR'),
  );

  for (const pit of template.pitCoords) {
    if (!isCoordInBounds(pit, gridSize)) {
      throw new Error(
        `Arena "${template.id}" has out-of-bounds pit at (${pit.x}, ${pit.y})`,
      );
    }
    tiles[pit.y][pit.x] = 'PIT';
  }

  const seenSpawns = new Set<string>();
  const spawnPoints: SpawnPoint[] = template.spawnPoints.map((sp, index) => {
    if (!isCoordInBounds(sp.pos, gridSize)) {
      throw new Error(
        `Arena "${template.id}" spawn #${index} is out of bounds: (${sp.pos.x}, ${sp.pos.y})`,
      );
    }
    const key = `${sp.pos.x},${sp.pos.y}`;
    if (seenSpawns.has(key)) {
      throw new Error(
        `Arena "${template.id}" has duplicate spawn coordinate at (${key})`,
      );
    }
    seenSpawns.add(key);

    if (tiles[sp.pos.y][sp.pos.x] !== 'FLOOR') {
      throw new Error(
        `Arena "${template.id}" spawn #${index} at (${key}) is not on FLOOR`,
      );
    }

    const facing: Direction = sp.facing;
    return {
      pos: { x: sp.pos.x, y: sp.pos.y },
      facing,
    };
  });

  return {
    arenaId: template.id,
    name: template.name,
    gridSize,
    tiles,
    spawnPoints,
  };
}
