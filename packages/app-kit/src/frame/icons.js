function startIcons(icons) {
  const space = 'http://www.w3.org/2000/svg';

  const frame = {
    fill: 'none',
    height: '100%',
    stroke: 'currentColor',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-width': 2,
    viewBox: '0 0 24 24',
    width: '100%',
  };

  const shape = (tag, attributes) => {
    const node = document.createElementNS(space, tag);

    Object.entries(attributes).forEach(([key, value]) =>
      node.setAttribute(key, value)
    );

    return node;
  };

  const draw = (target) => {
    const svg = shape('svg', frame);

    svg.append(
      ...(icons[target.getAttribute('data-lucide')] || []).map(
        ([tag, attributes]) => shape(tag, attributes)
      )
    );

    target.setAttribute('aria-hidden', 'true');
    target.replaceChildren(svg);
  };

  const drawAll = (root) =>
    root.querySelectorAll('[data-lucide]').forEach(draw);

  new MutationObserver((changes) =>
    changes.forEach(({ addedNodes, target, type }) => {
      if (type === 'attributes') {
        draw(target);
      }

      addedNodes.forEach((node) => {
        if (node.nodeType === 1 && node.namespaceURI !== space) {
          if (node.matches('[data-lucide]')) {
            draw(node);
          }

          drawAll(node);
        }
      });
    })
  ).observe(document, {
    attributeFilter: ['data-lucide'],
    childList: true,
    subtree: true,
  });

  window.lucide = { createIcons: () => drawAll(document) };
}
