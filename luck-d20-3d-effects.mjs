const FAILURE_TINT = [0.07, 0.07, 0.07];
const SUCCESS_TINT = [26, 1.25, 1.1];
const TINT_FADE_MS = 1000;
const TINT_FRAME_MS = 1000 / 30;

export function registerLuckDiceEffects(dice3d, systemId) {
  const factory = dice3d.DiceFactory;
  const system = factory?.systems.get(systemId);
  const resultEvent = system?.constructor.DICE_EVENT_TYPE?.RESULT;
  if (resultEvent === undefined) return;

  const darkMaterials = new WeakMap();
  const brightMaterials = new WeakMap();
  system.on(resultEvent, ({dice}) => {
    const result = dice.options?.luckD20Critical;
    try {
      if (result === 1) {
        fadeDiceTint(dice3d.box, dice, darkMaterials, FAILURE_TINT);
        showFieldEffect(dice3d, dice, "luck-d20-field-puddle", 5500);
      }
      if (result === 20) {
        fadeDiceTint(dice3d.box, dice, brightMaterials, SUCCESS_TINT);
        showFieldEffect(dice3d, dice, "luck-d20-field-ring", 2700);
      }
    } catch (error) {
      Hooks.onError(systemId, error, {log: "warn"});
    }
  });
}

function fadeDiceTint(box, dice, materials, tint) {
  const original = dice.material;
  if (!box?.scene || !original?.color || typeof original.clone !== "function") return;

  let target = materials.get(original);
  if (!target) {
    target = cloneDiceMaterial(original);
    multiplyTint(target.color, tint);
    multiplyTint(target.emissive, tint);
    materials.set(original, target);
  }

  // Animate a separate material so concurrent dice can share the settled colors.
  const fading = cloneDiceMaterial(original);
  dice.material = fading;
  const start = performance.now();
  let lastFrame = start;

  function update(now) {
    let parent = dice;
    while (parent && parent !== box.scene) parent = parent.parent;
    if (!parent || dice.material !== fading) {
      if (dice.material === fading) dice.material = original;
      fading.dispose();
      return;
    }

    const progress = Math.min((now - start) / TINT_FADE_MS, 1);
    if (progress === 1) {
      dice.material = target;
      fading.dispose();
      box.renderScene?.();
      return;
    }

    if (now - lastFrame >= TINT_FRAME_MS) {
      fading.color.copy(original.color).lerp(target.color, progress);
      fading.emissive?.copy(original.emissive).lerp(target.emissive, progress);
      box.renderScene?.();
      lastFrame = now;
    }
    requestAnimationFrame(update);
  }

  requestAnimationFrame(update);
}

function cloneDiceMaterial(original) {
  const material = original.clone();
  material.onBeforeCompile = original.onBeforeCompile;
  return material;
}

function multiplyTint(color, [red, green, blue]) {
  color?.setRGB(color.r * red, color.g * green, color.b * blue);
}

function getDiceScreenPosition(dice3d, dice) {
  // Project the spot on the ground directly below the die.
  const {camera, renderer} = dice3d.box ?? {};
  const rect = renderer?.domElement?.getBoundingClientRect();
  if (!camera || !rect || rect.width < 2 || rect.height < 2) {
    return dice3d.getScreenPosition?.(dice) ?? null;
  }

  const point = dice.getWorldPosition(dice.position.clone());
  point.z = 0;
  point.project(camera);
  return {
    x: rect.left + (point.x + 1) * rect.width / 2,
    y: rect.top + (1 - point.y) * rect.height / 2
  };
}

function showFieldEffect(dice3d, dice, effectClass, cleanupMs) {
  const container = dice3d.box?.container;
  if (!container?.isConnected) return;

  const point = getDiceScreenPosition(dice3d, dice);
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;

  const rect = container.getBoundingClientRect();
  if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom) return;

  const effect = document.createElement("span");
  effect.className = `luck-d20-field-effect ${effectClass}`;
  effect.setAttribute("aria-hidden", "true");
  effect.style.left = `${point.x}px`;
  effect.style.top = `${point.y}px`;
  effect.style.zIndex = getComputedStyle(container).zIndex;

  const timeout = setTimeout(() => effect.remove(), cleanupMs);
  effect.addEventListener("animationend", () => {
    clearTimeout(timeout);
    effect.remove();
  }, {once: true});
  // Keep the effect below the WebGL canvas and visible through the die's auto-hide.
  container.before(effect);
}
