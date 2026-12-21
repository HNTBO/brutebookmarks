const iconUrls = import.meta.glob<string>('../assets/welcome/*.png', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

const COLUMNS = 6;
const TILE_COUNT = COLUMNS * 8;
// White artwork made for dark tiles; the light theme inverts it.
const MONOCHROME = new Set(['amazon', 'chatgpt', 'github', 'x']);
// The tile that starts selected, in view on both desktop and phone.
const START_TILE = 20;

/**
 * Fill the decorative bookmark wall behind the welcome choices. It is built
 * only when the gate opens, so returning users never download its icons.
 */
export function renderWelcomeWall(): void {
  const wall = document.getElementById('welcome-wall');
  if (!wall || wall.childElementCount > 0) return;

  const icons = Object.entries(iconUrls).map(([path, url]) => ({
    name: path.slice(path.lastIndexOf('/') + 1, -'.png'.length),
    url,
  }));

  const grid = document.createElement('div');
  grid.className = 'welcome-wall-grid';
  for (let i = 0; i < TILE_COUNT; i++) {
    // A step that shares no factor with the 15 icons keeps repeats apart.
    const icon = icons[(i * 4 + Math.floor(i / COLUMNS)) % icons.length];
    const tile = document.createElement('div');
    tile.className = 'welcome-tile';
    const img = document.createElement('img');
    img.src = icon.url;
    img.alt = '';
    img.draggable = false;
    if (MONOCHROME.has(icon.name)) img.className = 'monochrome';
    tile.append(img);
    grid.append(tile);
  }

  let selected: Element | null = null;
  const select = (tile: Element) => {
    selected?.classList.remove('selected');
    tile.classList.add('selected');
    selected = tile;
  };
  select(grid.children[START_TILE]);
  grid.addEventListener('pointerover', (event) => {
    const tile = (event.target as Element).closest('.welcome-tile');
    if (tile) select(tile);
  });

  wall.append(grid);
}
