export function getColumns(width: number, gap: number, maxColumns: number) {
  const count = Math.max(1, Math.min(Math.floor(width / 240), maxColumns));
  return { count, columnWidth: (width - gap * (count - 1)) / count };
}

export function layoutSkyline(
  items: readonly { id: string; height: number }[],
  { count, columnWidth }: ReturnType<typeof getColumns>,
  gap: number,
) {
  const columns = Array<number>(count).fill(0);
  let height = 0;
  const positions = items.map((item) => {
    const y = Math.min(...columns);
    const column = columns.indexOf(y);
    const bottom = y + item.height;
    columns[column] = bottom + gap;
    height = Math.max(height, bottom);
    return { id: item.id, x: column * (columnWidth + gap), y };
  });
  return { positions, height };
}
