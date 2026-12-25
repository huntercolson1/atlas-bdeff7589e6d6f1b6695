// Where everyone goes in the tree: the starting person at the left, each generation one column further right.
// A father sits above his child’s line and a mother below it. Branches slide together until they almost touch,
// so an incomplete tree of any depth stays compact. Whole families never slide into one another: each has its own field.

/* base       the person at the left
   parents    (id) => the visible parents of a position
   row        least distance between two people in one column
   columns    (depth) => { x, w, hub? }; hub: the joint of someone drawn without a line of their own
   apart      (id) => how far apart the two parents’ whole blocks must stay, or 0 to let them slide together */
export function layoutTree({ base, parents, row, columns, apart }) {
  const nodes = new Map();
  const build = (id) => {
    const above = parents(id).map(build);
    const block = { id, above, shift: 0, top: [0], bottom: [0] };
    if (above.length === 1) {
      block.top.push(...above[0].top);
      block.bottom.push(...above[0].bottom);
    }
    if (above.length === 2) {
      const [father, mother] = above;
      let gap = 0;
      const whole = apart(id);
      if (whole) gap = Math.max(...father.bottom) - Math.min(...mother.top) + whole;
      else
        for (let d = 0; d < Math.min(father.top.length, mother.top.length); d++)
          gap = Math.max(gap, father.bottom[d] - mother.top[d] + row);
      father.shift = -gap / 2;
      mother.shift = gap / 2;
      for (let d = 0; d < Math.max(father.top.length, mother.top.length); d++) {
        block.top.push(father.top[d] == null ? mother.top[d] + mother.shift : father.top[d] + father.shift);
        block.bottom.push(mother.bottom[d] == null ? father.bottom[d] + father.shift : mother.bottom[d] + mother.shift);
      }
    }
    return block;
  };
  const tree = build(base);
  const settle = (block, y, d) => {
    const { x, w, hub } = columns(d);
    let top = y;
    let bottom = y;
    for (const b of block.above) {
      const [t, u] = settle(b, y + b.shift, d + 1);
      top = Math.min(top, t);
      bottom = Math.max(bottom, u);
    }
    nodes.set(block.id, { id: block.id, x, y, w, d, hub, above: block.above.map((b) => b.id), top, bottom });
    return [top, bottom];
  };
  const [top, bottom] = settle(tree, 0, 0);
  return { nodes, top, bottom, depth: Math.max(...[...nodes.values()].map((n) => n.d)) };
}
