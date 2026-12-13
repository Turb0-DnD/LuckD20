import {registerLuckDiceEffects} from "./luck-d20-3d-effects.mjs";

const MODULE_ID = "luck-d20";
const ASSETS = `modules/${MODULE_ID}/assets`;
const EMERALD = "#21834c";
const GOLD = "#e5bb62";
const RESULT_SOUNDS = [
  {max: 1, file: "roll-01.ogg"},
  {max: 4, file: "roll-02-04.ogg"},
  {max: 9, file: "roll-05-09.ogg"},
  {max: 14, file: "roll-10-14.ogg"},
  {max: 19, file: "roll-15-19.ogg"},
  {max: 20, file: "roll-20.ogg"}
];
const pendingResults = new WeakSet();
let diceAssetsReady = Promise.resolve();

Hooks.once("diceSoNiceReady", dice3d => {
  dice3d.addSystem({id: MODULE_ID, name: "Luck d20"});
  dice3d.addDicePreset({
    type: "d20",
    system: MODULE_ID,
    atlas: `${ASSETS}/dice/luck-faces.json`,
    labels: Array.from({length: 20}, (_, index) => `face-${index + 1}.png`)
  });
  diceAssetsReady = preloadLuckDice(dice3d).catch(error => {
    Hooks.onError(MODULE_ID, error, {log: "warn"});
  });
  registerLuckDiceEffects(dice3d, MODULE_ID);
});

async function preloadLuckDice(dice3d) {
  if (dice3d.preloadPresets) return dice3d.preloadPresets(MODULE_ID);
  // Dice So Nice 5.x exposes the preload through its factory.
  return dice3d.DiceFactory.preloadPresets(true, null, {d20: {system: MODULE_ID}});
}

function createClover() {
  const clover = document.createElement("span");
  clover.className = "luck-d20-clover";
  clover.setAttribute("aria-hidden", "true");
  clover.style.setProperty("--luck-emerald", EMERALD);
  clover.style.setProperty("--luck-gold", GOLD);
  for (let index = 0; index < 4; index++) clover.append(document.createElement("span"));
  return clover;
}

function addLuckButton(controls) {
  const privacy = controls?.querySelector("#roll-privacy");
  if (!privacy || privacy.querySelector(".luck-d20-button")) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "ui-control icon luck-d20-button";
  const tooltip = game.i18n.localize("LUCK_D20.Roll");
  button.setAttribute("data-tooltip", tooltip);
  button.setAttribute("aria-label", tooltip);
  button.addEventListener("click", rollLuck);

  button.append(createClover());
  privacy.append(button);
}

function getCriticalResult(result) {
  return result === 1 || result === 20 ? result : null;
}

async function rollLuck(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await diceAssetsReady;
    const roll = new Roll("1d20", {}, {
      appearance: {
        system: MODULE_ID,
        systemSettings: {},
        colorset: "custom",
        background: EMERALD,
        foreground: "#f5dda0",
        outline: "#124a30",
        edge: GOLD,
        texture: "none",
        material: "plastic"
      }
    });
    await roll.evaluate({allowInteractive: false});
    const critical = getCriticalResult(roll.total);
    if (critical) roll.dice[0].options.luckD20Critical = critical;
    await roll.toMessage({
      speaker: {alias: game.user.name},
      flavor: game.i18n.localize("LUCK_D20.Label"),
      sound: null,
      flags: {[MODULE_ID]: {luckRoll: true}}
    }, {rollMode: CONST.DICE_ROLL_MODES.PUBLIC});
  } catch (error) {
    Hooks.onError(MODULE_ID, error, {
      log: "error",
      notify: "error",
      msg: game.i18n.localize("LUCK_D20.Error")
    });
  } finally {
    button.disabled = false;
  }
}

Hooks.on("renderChatLog", (_app, element) => {
  addLuckButton(element.querySelector("#chat-controls"));
  addLuckButton(document.querySelector("#chat-notifications #chat-controls"));
});

Hooks.once("ready", () => {
  addLuckButton(document.querySelector("#chat-controls"));
});

function isLuckResult(message) {
  return message.isContentVisible && message.getFlag(MODULE_ID, "luckRoll");
}

Hooks.on("createChatMessage", message => {
  if (isLuckResult(message)) pendingResults.add(message);
});

function revealResult(message, element) {
  const die = element?.querySelector(".luck-d20-die");
  if (!die?.isConnected || element.classList.contains("dsn-hide")) return;
  if (!pendingResults.delete(message)) return;

  die.classList.add("luck-d20-revealed");
  const result = message.rolls[0]?.total;
  if (!Number.isInteger(result) || result < 1) return;
  const sound = RESULT_SOUNDS.find(({max}) => result <= max);
  if (!sound) return;

  void game.audio.play(`${ASSETS}/audio/${sound.file}`, {context: game.audio.interface}).catch(error => {
    Hooks.onError(MODULE_ID, error, {log: "warn"});
  });
}

Hooks.on("diceSoNiceRollComplete", messageId => {
  const message = game.messages.get(messageId);
  if (!message || !pendingResults.has(message)) return;

  // Dice So Nice lifts its chat visibility gate before emitting this hook.
  const selector = `.luck-d20-message[data-message-id="${CSS.escape(messageId)}"]`;
  const card = ui.chat.element?.querySelector(selector);
  revealResult(message, card);
});

Hooks.on("renderChatMessageHTML", (message, element) => {
  if (!isLuckResult(message)) return;
  const total = element.querySelector(".dice-total");
  if (!total) return;

  element.classList.add("luck-d20-message");
  element.style.setProperty("--luck-gold", GOLD);
  const formula = element.querySelector(".dice-roll .dice-formula");
  const label = element.querySelector(".message-header > .flavor-text");
  if (label) label.textContent = game.i18n.localize("LUCK_D20.Label");
  if (formula && label) {
    const banner = document.createElement("div");
    banner.className = "luck-d20-banner";
    formula.before(banner);
    banner.append(label, formula);
  }

  const die = document.createElement("span");
  die.className = "luck-d20-die";
  die.style.setProperty("--luck-emerald", EMERALD);
  const face = document.createElement("span");
  face.className = "luck-d20-die-face";
  face.textContent = total.textContent.trim();
  die.append(face, createClover());

  const critical = getCriticalResult(message.rolls[0]?.total);
  if (critical === 1) die.classList.add("luck-d20-critical-fail");
  if (critical === 20) {
    die.classList.add("luck-d20-critical-win");
    const effect = document.createElement("span");
    effect.className = "luck-d20-critical-effect";
    effect.setAttribute("aria-hidden", "true");
    die.append(effect);
  }

  total.replaceChildren(die);

  // Also covers clients without 3D animation and chat configured to show rolls immediately.
  if (pendingResults.has(message)) requestAnimationFrame(() => revealResult(message, element));
});
