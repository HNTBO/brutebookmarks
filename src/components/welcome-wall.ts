const iconUrls = import.meta.glob<string>('../assets/welcome/*.png', {
  eager: true,
  query: '?no-inline',
  import: 'default',
});

const COLUMNS = 6;
// The icons repeat every 3 rows (see the step below), so with 3 spare rows the
// wall can roll forever: after 3 rows it jumps back unseen.
const REPEAT_ROWS = 3;
const ROWS = 8 + REPEAT_ROWS;
const TILE_COUNT = COLUMNS * ROWS;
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
  // Rows rolled past, and the selected tile's index as if none had been.
  let rolledRows = 0;
  let selectedSpot = START_TILE;
  const select = (tile: Element | undefined) => {
    if (!tile || tile === selected) return;
    selected?.classList.remove('selected');
    tile.classList.add('selected');
    selected = tile;
  };
  /** Select the tile under the pointer, if there is one. */
  const point = (target: Element | null) => {
    const tile = target?.closest('.welcome-tile');
    if (!tile) return false;
    selectedSpot = [...grid.children].indexOf(tile) - rolledRows * COLUMNS;
    select(tile);
    return true;
  };
  select(grid.children[START_TILE]);
  grid.addEventListener('pointerover', (event) => point(event.target as Element));

  wall.append(grid);

  const gate = document.getElementById('welcome-gate');
  if (gate) {
    let mouse: PointerEvent | null = null;
    gate.addEventListener('pointermove', (event) => { mouse = event.pointerType === 'mouse' ? event : null; });
    gate.addEventListener('pointerleave', () => { mouse = null; });
    rollOnScroll(gate, (distance) => {
      const first = grid.children[0] as HTMLElement;
      const last = grid.children[TILE_COUNT - 1] as HTMLElement;
      const rowHeight = (last.offsetTop - first.offsetTop) / (ROWS - 1);
      if (!rowHeight) return;
      const loop = rowHeight * REPEAT_ROWS;
      const offset = ((distance % loop) + loop) % loop;
      grid.style.setProperty('--wall-roll', `${-offset}px`);
      // The highlight stays under the mouse. With no mouse on the wall, it keeps
      // its place and moves on to the tile arriving there.
      rolledRows = Math.round(offset / rowHeight);
      if (mouse && point(document.elementFromPoint(mouse.clientX, mouse.clientY))) return;
      select(grid.children[selectedSpot + rolledRows * COLUMNS]);
    });
  }
}

/**
 * The welcome page fits on one screen, so the wheel or a swipe rolls the wall
 * instead. Only listens: a window too short for the page still scrolls.
 */
function rollOnScroll(gate: HTMLElement, roll: (distance: number) => void): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let target = 0;
  let current = 0;
  let lastFrame = 0;
  const step = (now: number) => {
    // Ease toward the target at the same speed on every refresh rate.
    current += (target - current) * (1 - Math.exp(-(now - lastFrame) / 110));
    lastFrame = now;
    const moving = Math.abs(target - current) > 0.3;
    if (!moving) current = target;
    roll(current);
    if (moving) requestAnimationFrame(step);
    else lastFrame = 0;
  };
  const move = (distance: number) => {
    target += distance;
    if (lastFrame) return;
    lastFrame = performance.now();
    requestAnimationFrame(step);
  };

  gate.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return; // zooming
    move(event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 30 : event.deltaY);
  }, { passive: true });

  let touchY = 0;
  gate.addEventListener('touchstart', (event) => { touchY = event.touches[0].clientY; }, { passive: true });
  gate.addEventListener('touchmove', (event) => {
    const y = event.touches[0].clientY;
    move((touchY - y) * 1.5);
    touchY = y;
  }, { passive: true });
}
