export function dragTo(source, selector, apply) {
  let pointer;
  let ghost;
  let target;
  let suppressClick = false;

  function clear() {
    ghost?.remove();
    target?.classList.remove('drop-over');
    ghost = null;
    target = null;
    pointer = null;
  }

  source.addEventListener('click', event => {
    if (suppressClick && event.detail > 0) event.stopImmediatePropagation();
    suppressClick = false;
  }, true);
  source.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    source.setPointerCapture(event.pointerId);
  });
  source.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    if (!ghost) {
      if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) return;
      ghost = source.querySelector('img').cloneNode();
      ghost.className = 'drag-ghost';
      document.body.append(ghost);
    }
    ghost.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0) translate(-50%,-50%)`;
    target?.classList.remove('drop-over');
    target = document.elementFromPoint(event.clientX, event.clientY)?.closest(selector);
    target?.classList.add('drop-over');
  });
  source.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    const destination = ghost && document.elementFromPoint(event.clientX, event.clientY)?.closest(selector);
    suppressClick = Boolean(ghost);
    clear();
    if (destination) apply(destination);
  });
  source.addEventListener('lostpointercapture', clear);
}
