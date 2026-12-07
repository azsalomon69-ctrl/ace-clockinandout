/* Modeless guide: actual controls remain operable. Only explicit interactions complete action steps. */
window.ACEWalkthrough = (() => {
  let run = null, cleanup = () => {}, frame = 0;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;'
  }[c]));
  function stop() {
    cancelAnimationFrame(frame);
    cleanup();
    cleanup = () => {};
    document.querySelector('.learn-guide')?.remove();
    document.querySelector('.learn-spotlight')?.remove();
    document.querySelectorAll('.learn-target').forEach(e => e.classList.remove('learn-target'));
    run = null;
  }
  async function start(tutorial, index, callbacks) {
    stop();
    run = {
      tutorial: tutorial,
      index: index,
      callbacks: callbacks
    };
    await show();
  }
  async function show() {
    cleanup();
    document.querySelectorAll('.learn-target').forEach(e => e.classList.remove('learn-target'));
    document.querySelector('.learn-guide')?.remove();
    document.querySelector('.learn-spotlight')?.remove();
    const current = run;
    if (!current) return;
    const {tutorial: tutorial, index: index, callbacks: callbacks} = current, step = tutorial.steps[index];
    callbacks.progress(index);
    let target;
    const deadline = Date.now() + 2400;
    do {
      target = document.querySelector(step.target);
      if (target && target.getBoundingClientRect().width && getComputedStyle(target).display !== 'none') break;
      target = null;
      await new Promise(r => setTimeout(r, 100));
    } while (Date.now() < deadline && run === current);
    if (run !== current) return;
    const focusBefore = document.activeElement;
    const card = document.createElement('section');
    card.className = 'learn-guide';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'learnGuideTitle');
    card.innerHTML = '<header><span>Step ' + (index + 1) + ' of ' + tutorial.steps.length + '</span><button class="btn btn-ghost" type="button" data-close aria-label="Close guide">×</button></header><progress max="' + tutorial.steps.length + '" value="' + index + '" aria-label="Guide progress"></progress><h2 id="learnGuideTitle">' + esc(step.title) + '</h2><p>' + esc(target ? step.body : 'This feature is not available in the current view. You can return to the Learning Center and try another guide.') + '</p><p class="learn-guide-hint" role="status">' + (target && step.event ? 'Try the highlighted control to continue.' : '') + '</p><footer>' + (target && step.event ? '<button class="btn btn-outline" type="button" data-focus>Try it</button>' : '') + '<button class="btn btn-ghost" type="button" data-skip>Skip guide</button><button class="btn btn-outline" type="button" data-back ' + (index ? '' : 'disabled') + '>Back</button><button class="btn btn-primary" type="button" data-next ' + (!target || step.event ? 'disabled' : '') + '>' + (index === tutorial.steps.length - 1 ? 'Finish guide' : 'Got it') + '</button></footer>';
    document.body.append(card);
    const spot = document.createElement('div');
    spot.className = 'learn-spotlight';
    spot.setAttribute('aria-hidden', 'true');
    document.body.append(spot);
    const next = () => {
      if (run !== current) return;
      if (index + 1 < tutorial.steps.length) {
        run.index++;
        show();
      } else {
        stop();
        callbacks.complete();
      }
    };
    const restoreFocus = () => {
      const control = focusBefore?.getClientRects().length ? focusBefore : target?.matches('button,input,select,a,[tabindex]') ? target : document.querySelector('.learn-launcher:not([hidden])');
      control?.focus();
    };
    card.querySelector('[data-next]').onclick = next;
    const tryButton = card.querySelector('[data-focus]');
    if (tryButton) tryButton.onclick = () => target?.focus();
    card.querySelector('[data-back]').onclick = () => {
      run.index--;
      show();
    };
    card.querySelector('[data-close]').onclick = () => {
      stop();
      callbacks.pause();
      restoreFocus();
    };
    card.querySelector('[data-skip]').onclick = () => {
      stop();
      callbacks.skip();
      restoreFocus();
    };
    const key = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stop();
        callbacks.pause();
        restoreFocus();
      }
    };
    document.addEventListener('keydown', key);
    let ro, mo, interaction;
    const place = () => {
      if (run !== current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (target && !target.isConnected) {
          target = null;
          card.querySelector('p').textContent = 'This control is no longer available in the current view. Close this guide and return to the Learning Center.';
          card.querySelector('[data-next]').disabled = true;
          card.querySelector('[data-focus]')?.remove();
        }
        const vw = innerWidth, nav = document.querySelector('.employee-bottom-nav'), bottom = nav?.getBoundingClientRect(), vh = Math.min(window.visualViewport?.height || innerHeight, bottom && bottom.height > 0 ? bottom.top - 8 : innerHeight), r = target?.getBoundingClientRect();
        if (r) {
          spot.style.cssText = 'left:' + Math.max(0, r.left - 5) + 'px;top:' + Math.max(0, r.top - 5) + 'px;width:' + Math.min(vw, r.width + 10) + 'px;height:' + (r.height + 10) + 'px';
        } else spot.hidden = true;
        const w = Math.min(360, vw - 24), h = card.offsetHeight;
        let x = vw - w - 16, y = vh - h - 16;
        if (r) {
          const below = r.bottom + 14, above = r.top - h - 14;
          y = below + h < vh - 12 ? below : above > 12 ? above : vh - h - 12;
          x = Math.max(12, Math.min(vw - w - 12, r.left));
        }
        card.style.width = w + 'px';
        card.style.left = x + 'px';
        card.style.top = Math.max(12, y) + 'px';
      });
    };
    if (target) {
      target.classList.add('learn-target');
      target.scrollIntoView({
        block: 'center',
        behavior: 'auto'
      });
      if (step.event) {
        interaction = e => {
          if (!e.isTrusted || step.event === 'input' && !String(target.value || '').trim()) return;
          target.removeEventListener(step.event, interaction);
          card.querySelector('.learn-guide-hint').textContent = 'Done. Your guide is moving to the next step.';
          setTimeout(next, 350);
        };
        target.addEventListener(step.event, interaction);
      }
      if (window.ResizeObserver) {
        ro = new ResizeObserver(place);
        ro.observe(target);
        ro.observe(card);
      }
    }
    mo = new MutationObserver(records => {
      const businessDialog = [...document.querySelectorAll('.modal,dialog[open]')].find(e => !e.classList.contains('learn-dialog') && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
      if (businessDialog) { stop(); callbacks.pause(); return; }
      if (records.some(record => record.type === 'childList')) place();
    });
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class','open','style']
    });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    place();
    card.querySelector('[data-close]').focus({
      preventScroll: true
    });
    cleanup = () => {
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      ro?.disconnect();
      mo?.disconnect();
      if (target) {
        target.classList.remove('learn-target');
        if (interaction) target.removeEventListener(step.event, interaction);
      }
    };
  }
  return {
    start: start,
    stop: stop,
    get active() {
      return !!run;
    }
  };
})();
