'use strict';

const GameContent = {
  format(template, values) {
    return template.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  },

  async load(...files) {
    return Promise.all(files.map(async file => {
      const response = await fetch(file, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.json();
    }));
  },

  applyPage(copy) {
    const markers = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
    const textNodes = [];
    while (markers.nextNode()) {
      const node = markers.currentNode;
      if (node.data.startsWith('text:')) textNodes.push(node);
    }
    for (const node of textNodes) node.replaceWith(document.createTextNode(copy[node.data.slice(5)]));
    for (const attribute of ['aria-label', 'placeholder']) {
      const marker = `data-text-${attribute}`;
      for (const node of document.querySelectorAll(`[${marker}]`)) {
        node.setAttribute(attribute, copy[node.getAttribute(marker)]);
      }
    }
  },

  ready() {
    document.body.removeAttribute('data-content-loading');
  },

  showError(error) {
    console.error(error);
    document.querySelector('#content-error').hidden = false;
  },

  award({ key, days }) {
    try {
      localStorage.setItem(key, String(Date.now() + days * 86400000));
      return true;
    } catch {
      return false;
    }
  },
};

if (typeof module === 'object') module.exports = GameContent;
