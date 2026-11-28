// Keyboard, mouse and touch, read once a frame. The game asks for a direction and a few edges;
// nothing here knows what the game is, so the same object drives a walk and a jump without a
// keybinding leaking into the rest of the code.
export const ACTION_CONFIRM = 1 << 0;
export const ACTION_PAUSE = 1 << 1;
export const ACTION_INTERACT = 1 << 2;
export const ACTION_INVENTORY = 1 << 3;
export const ACTION_CRAFT = 1 << 4;
export const ACTION_CROUCH = 1 << 5;
export const ACTION_THROW = 1 << 6;
export const ACTION_JUMP = 1 << 7;
export const ACTION_MAP = 1 << 8;
export const ACTION_HELP = 1 << 9;

const KEY_ACTIONS = {
  Space: ACTION_JUMP,
  Enter: ACTION_CONFIRM,
  Escape: ACTION_PAUSE,
  KeyE: ACTION_INTERACT,
  KeyI: ACTION_INVENTORY,
  KeyC: ACTION_CRAFT,
  KeyQ: ACTION_THROW,
  KeyM: ACTION_MAP,
  KeyH: ACTION_HELP,
  KeyX: ACTION_CROUCH,
};

export function createInput(canvas) {
  const held = new Set();
  let pending = 0;
  let mouseDX = 0;
  let mouseDY = 0;
  let wheel = 0;
  let pointerLocked = false;
  let pointerDown = false;
  let touchX = 0;
  let touchY = 0;
  let touchJump = false;
  let touchRun = false;

  function onKeyDown(event) {
    if (event.repeat) return;
    const action = KEY_ACTIONS[event.code];
    if (action !== undefined) {
      pending |= action;
      // Space and the arrows scroll the page by default; the game owns them.
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    }
    held.add(event.code);
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') held.add('Shift');
    if (event.code === 'ArrowUp' || event.code === 'KeyW') held.add('Forward');
    if (event.code === 'ArrowDown' || event.code === 'KeyS') held.add('Back');
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') held.add('Left');
    if (event.code === 'ArrowRight' || event.code === 'KeyD') held.add('Right');
  }

  function onKeyUp(event) {
    held.delete(event.code);
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') held.delete('Shift');
    if (event.code === 'ArrowUp' || event.code === 'KeyW') held.delete('Forward');
    if (event.code === 'ArrowDown' || event.code === 'KeyS') held.delete('Back');
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') held.delete('Left');
    if (event.code === 'ArrowRight' || event.code === 'KeyD') held.delete('Right');
  }

  function onMouseMove(event) {
    if (pointerLocked) {
      mouseDX += event.movementX;
      mouseDY += event.movementY;
    }
  }

  function requestLock() {
    if (canvas.requestPointerLock && !pointerLocked) canvas.requestPointerLock();
  }

  canvas.addEventListener('pointerdown', (event) => {
    pointerDown = true;
    touchX = event.clientX;
    touchY = event.clientY;
    requestLock();
  });
  window.addEventListener('pointerup', () => { pointerDown = false; });
  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
  });
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('wheel', (event) => { wheel += Math.sign(event.deltaY); event.preventDefault(); }, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Touch: left half is a stick, right half taps to jump, a long press crouches.
  canvas.addEventListener('touchstart', (event) => {
    for (const touch of event.changedTouches) {
      if (touch.clientX < window.innerWidth * 0.5) {
        touchX = touch.clientX;
        touchY = touch.clientY;
      } else {
        touchJump = true;
        pending |= ACTION_JUMP;
      }
    }
    pending |= ACTION_CONFIRM;
    requestLock();
  }, { passive: true });
  canvas.addEventListener('touchmove', (event) => {
    for (const touch of event.changedTouches) {
      if (touch.clientX < window.innerWidth * 0.5) {
        const dx = (touch.clientX - touchX) / 60;
        const dy = (touch.clientY - touchY) / 60;
        if (dx > 0.25) held.add('Right');
        else held.delete('Right');
        if (dx < -0.25) held.add('Left');
        else held.delete('Left');
        if (dy < -0.25) held.add('Forward');
        else held.delete('Forward');
        if (dy > 0.25) held.add('Back');
        else held.delete('Back');
        if (Math.abs(dx) > 0.7) touchRun = true;
      }
    }
  }, { passive: true });
  canvas.addEventListener('touchend', () => {
    for (const code of ['Forward', 'Back', 'Left', 'Right']) held.delete(code);
    touchJump = false;
    touchRun = false;
  }, { passive: true });

  return {
    /** Take the frame's button edges; clears them. */
    takeActions() {
      const value = pending;
      pending = 0;
      return value;
    },
    /** Forward axis: +1 walks forward, -1 backs up. */
    forward() {
      let v = 0;
      if (held.has('Forward')) v += 1;
      if (held.has('Back')) v -= 1;
      return v;
    },
    /** Strafe axis: +1 right. */
    strafe() {
      let v = 0;
      if (held.has('Right')) v += 1;
      if (held.has('Left')) v -= 1;
      return v;
    },
    running() {
      return held.has('Shift') || touchRun;
    },
    crouching() {
      return held.has('KeyX') || held.has('ControlLeft');
    },
    /** Mouse look in radians for this frame, and clears it. */
    takeLook(sensitivity) {
      const look = { yaw: -mouseDX * 0.0022 * sensitivity, pitch: -mouseDY * 0.0019 * sensitivity };
      mouseDX = 0;
      mouseDY = 0;
      return look;
    },
    takeWheel() {
      const value = wheel;
      wheel = 0;
      return value;
    },
    get pointerLocked() {
      return pointerLocked;
    },
    releaseLock() {
      if (pointerLocked && document.exitPointerLock) document.exitPointerLock();
    },
    clear() {
      held.clear();
      pending = 0;
      mouseDX = 0;
      mouseDY = 0;
    },
  };
}
