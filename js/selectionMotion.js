import { isBack, isConfirm } from './menuNav.js';

const travel = { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' };

function flash(el) {
  return el.animate([
    { opacity: 1, offset: 0, easing: 'steps(1, end)' },
    { opacity: 0, offset: .5, easing: 'steps(1, end)' },
    { opacity: 1, offset: 1 },
  ], { fill: 'both', duration: 120, iterations: 3 });
}

function capture({ segments, band }) {
  const frames = new Map();
  for (const { el, start } of segments) {
    const style = getComputedStyle(el);
    frames.set(el, Object.fromEntries(Object.keys(start).map((key) => [key, style.getPropertyValue(key)])));
  }
  return { frames, band: frames.get(band), paint: frames.get(band?.firstElementChild) };
}

function parts(screen, name) {
  if (name === 'mode') return [...screen.querySelectorAll('.mode-btn')];
  if (name === 'difficulty') return [...screen.querySelectorAll('.diff-btn')];
  if (name === 'player') return [...screen.querySelectorAll('.player-portrait, .current-player h3, .current-player p')];
  return [];
}

function prepareMotion(transition, snapshot) {
  const { from, to, fromName, toName, direction } = transition;
  const animate = (el, start, end) => {
    const captured = snapshot?.frames.get(el)
      || (el === transition.band ? snapshot?.band : el === transition.band?.firstElementChild ? snapshot?.paint : null);
    const animation = el.animate([captured ? { ...start, ...captured } : start, end], travel);
    transition.animations.push(animation);
    transition.segments.push({ el, start, end });
  };
  const backdrop = document.createElement('div');
  backdrop.className = 'selection-transition-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  document.getElementById('app').appendChild(backdrop);
  transition.backdrop = backdrop;
  from.classList.add('selection-in-motion');
  to.classList.add('selection-in-motion');
  const sourceBand = from.querySelector('.selection-focus-band');
  const targetBand = to.querySelector('.selection-focus-band');
  if (sourceBand && targetBand) {
    const geometry = (el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const matrix = new DOMMatrixReadOnly(style.transform);
      return { left: `${rect.x + rect.width / 2}px`, top: `${rect.y + rect.height / 2}px`,
        width: style.width, height: style.height,
        angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI };
    };
    const source = geometry(sourceBand);
    const target = geometry(targetBand);
    const correction = ((target.angle - source.angle + 540) % 360) - 180;
    const band = document.createElement('div');
    band.className = 'selection-transition-band';
    band.setAttribute('aria-hidden', 'true');
    const paint = document.createElement('div');
    band.appendChild(paint);
    document.getElementById('app').appendChild(band);
    transition.band = band;
    sourceBand.classList.add('selection-band-hidden');
    targetBand.classList.add('selection-band-hidden');
    animate(band,
      { left: source.left, top: source.top, width: source.width, height: source.height },
      { left: target.left, top: target.top, width: target.width, height: target.height });
    animate(paint, { rotate: `${source.angle}deg` }, { rotate: `${source.angle + direction * 360 + correction}deg` });
  }
  to.classList.remove('selection-preparing');
  for (const el of parts(from, fromName)) {
    const rect = el.getBoundingClientRect();
    const opacity = rect.right <= 0 || rect.left >= innerWidth || rect.bottom <= 0 || rect.top >= innerHeight
      ? 0 : getComputedStyle(el).opacity;
    const x = direction > 0 ? -rect.right - 40 : innerWidth - rect.left + 40;
    animate(el,
      { translate: '0px 0px', opacity },
      { translate: `${x}px ${innerHeight / 2 - rect.y - rect.height / 2}px`, opacity });
  }
  const title = from.querySelector('.panel-title');
  if (title) animate(title, { opacity: 1, translate: '0px' }, { opacity: 0, translate: -direction * 180 + 'px' });
  for (const el of parts(to, toName)) {
    const rect = el.getBoundingClientRect();
    const y = direction < 0 ? innerHeight / 2 - rect.y - rect.height / 2 : 0;
    animate(el, { translate: `${direction * (innerWidth + 240)}px ${y}px` }, { translate: '0px 0px' });
  }
  const targetTitle = to.querySelector('.panel-title');
  if (targetTitle) animate(targetTitle, { opacity: 0, translate: direction * 180 + 'px' }, { opacity: 1, translate: '0px' });
}

/** 预览页仅参与布局，直到落点确定才由 UI 激活。 */
export class SelectionMotion {
  constructor(screens, prepare, activate) {
    this.screens = screens;
    this.prepare = prepare;
    this.activate = activate;
    this.current = null;
    this.playerFlash = null;
  }

  get busy() {
    return !!(this.current || this.playerFlash);
  }

  async confirmPlayer(card, start) {
    if (this.busy) return;
    const animation = flash(card);
    this.playerFlash = animation;
    try {
      await animation.finished;
      if (this.playerFlash !== animation) return;
    } catch (error) {
      if (error.name !== 'AbortError') console.error('[player confirm]', error);
      return;
    } finally {
      if (this.playerFlash === animation) this.cancel();
    }
    start();
  }

  handleKey(e, dispatch, back) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const motion = this.current;
    if (this.playerFlash) {
      if (isBack(e)) { this.cancel(); back(); }
      return;
    }
    const forward = motion.direction > 0;
    if (forward ? isBack(e) : isConfirm(e)) {
      if (!motion.moving) this.cancel();
      else this._reverse(motion);
    } else if (motion.moving) {
      dispatch(motion.destination, e);
    } else if (isConfirm(e)) {
      motion.animations[0].finish();
    }
  }

  _reverse(motion) {
    const { frames } = capture(motion);
    const returning = motion.destination === motion.toName;
    motion.destination = returning ? motion.fromName : motion.toName;
    motion.direction *= -1;
    motion.animations.forEach((animation) => animation.cancel());
    motion.animations = motion.segments.map(({ el, start, end }) =>
      el.animate([frames.get(el), returning ? start : end], travel));
  }

  /** 连续导航先采样，再提交上一段落点。下一段从现场而非静态布局出发。 */
  interrupt() {
    const motion = this.current;
    const snapshot = motion?.moving ? capture(motion) : null;
    this.cancel();
    if (snapshot && motion.destination !== motion.fromName) this.activate(motion.destination);
    return snapshot;
  }

  settle(snapshot, screen, confirming = false) {
    if (!snapshot) return;
    for (const [el, frame] of snapshot.frames) {
      if (!screen.contains(el)) continue;
      if (confirming) {
        el.animate([frame, { translate: '0px 0px', opacity: getComputedStyle(el).opacity }],
          { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' });
      } else el.animate([frame, frame], { duration: 750 });
    }
  }

  cancel() {
    this.playerFlash?.cancel();
    this.playerFlash = null;
    const transition = this.current;
    if (!transition) return;
    this.current = null;
    transition.animations.forEach((animation) => animation.cancel());
    transition.band?.remove();
    transition.backdrop?.remove();
    transition.from.classList.remove('selection-in-motion');
    transition.to.classList.remove('selection-in-motion', 'selection-preparing');
    transition.from.querySelector('.selection-focus-band')?.classList.remove('selection-band-hidden');
    transition.to.querySelector('.selection-focus-band')?.classList.remove('selection-band-hidden');
    transition.to.classList.remove('selection-arriving');
    transition.from.inert = false;
    transition.to.inert = true;
  }

  async run(fromName, toName, direction, snapshot) {
    const from = this.screens[fromName];
    const to = this.screens[toName];
    const motion = { from, to, fromName, toName, direction, destination: toName,
      animations: [], segments: [], moving: false };
    try {
      this.current = motion;
      from.inert = true;
      if (direction > 0 && !snapshot) {
        const chosen = from.querySelector('.mode-btn.selected, .diff-btn.selected');
        const animation = flash(chosen);
        motion.animations.push(animation);
        await animation.finished;
        if (this.current !== motion) return;
        animation.cancel();
        motion.animations.length = 0;
      }
      motion.moving = true;
      to.inert = true;
      to.classList.add('selection-preparing', 'selection-arriving');
      this.prepare(toName);
      prepareMotion(motion, snapshot);
      // 每次反向都替换整组动画。等待旧组的 continuation 不能提交新组。
      for (;;) {
        const animations = motion.animations;
        await Promise.allSettled(animations.map((animation) => animation.finished));
        if (this.current !== motion) return;
        if (animations === motion.animations) break;
      }
    } catch (error) {
      if (this.current === motion) console.error('[selection transition]', error);
      return;
    } finally {
      if (this.current === motion) this.cancel();
    }
    if (motion.destination !== fromName) this.activate(motion.destination);
  }
}
