// A deliberately simple reference for the previous search behaviour. For each
// match, walk backwards to its ancestors and stop at the first closed branch.
export function referenceSearch(rows, start, end, query, editing = null) {
  const include = new Set();
  for (let i = start; i < end; i++) {
    if (rows[i].id !== editing && !rows[i].text.toLowerCase().includes(query)) continue;
    const path = [i];
    let level = rows[i].level;
    for (let j = i - 1; j >= start && level > 0; j--) {
      if (rows[j].level < level) {
        level = rows[j].level;
        if (rows[j].collapsed && rows[i].id !== editing) path.length = 0;
        path.push(j);
      }
    }
    for (const index of path) include.add(index);
  }
  return [...include].sort((a, b) => a - b);
}
