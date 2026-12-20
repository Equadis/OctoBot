// Character appearance (skin colour, face, hair style and colour, facial hair, markings, piercings, horns, tusks, ...).
// The option lists come from the model library's `charactercustomization/<id>.json`; this module only holds the
// pure helpers so they can be tested without a browser. An appearance is stored as { [optionId]: choiceId }.

const positiveInteger = value => Number.isSafeInteger(value) && value > 0 && value < 1e9;

/** Keep only well-formed { optionId: choiceId } pairs. Anything else is dropped rather than trusted. */
export function sanitiseLook(value) {
  const look = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return look;
  let count = 0;
  for (const [key, choice] of Object.entries(value)) {
    const optionId = Number(key);
    if (!positiveInteger(optionId) || !positiveInteger(choice) || ++count > 16) continue;
    look[optionId] = choice;
  }
  return look;
}

/** Choice ids from here up are donation-shop skins added by the appearance service; they are chosen in the Character Skins panel, not here. */
export const SKIN_CHOICE_FIRST = 9950000;

/** Options that can actually be chosen, in the library's own order, each with its choices in order. Skin choices are kept apart (skinChoiceIds). */
export function visibleOptions(customization) {
  const options = Array.isArray(customization?.Options) ? customization.Options : [];
  return options
    .map(option => {
      const all = (Array.isArray(option.Choices) ? option.Choices : [])
        .map(choice => ({ id: choice.Id, name: String(choice.Name || ''), order: choice.OrderIndex ?? 0 }));
      return {
        id: option.Id,
        name: String(option.Name || 'Option'),
        order: option.OrderIndex ?? 0,
        choices: all.filter(choice => !(choice.id >= SKIN_CHOICE_FIRST)).sort((a, b) => a.order - b.order),
        skinChoiceIds: all.filter(choice => choice.id >= SKIN_CHOICE_FIRST).map(choice => choice.id),
      };
    })
    .filter(option => positiveInteger(option.id) && option.choices.length > 0)
    .sort((a, b) => a.order - b.order);
}

/** The selected choice for an option: the saved one if it still exists, otherwise the first. */
export function selectedChoice(option, look) {
  return option.choices.find(choice => choice.id === look?.[option.id]) || option.choices[0];
}

/** Complete { optionId, choiceId } list for the viewer, filling every unset option with its first choice. A skin choice, when given, replaces the
 * choice of the option it belongs to; it is never substituted by another one. */
export function lookPairs(options, look, skinChoiceId = 0) {
  return options.map(option => ({
    optionId: option.id,
    choiceId: skinChoiceId && option.skinChoiceIds?.includes(skinChoiceId) ? skinChoiceId : selectedChoice(option, look).id,
  }));
}

/** The look after moving one option forwards or backwards, wrapping at both ends. */
export function stepLook(options, look, optionId, delta) {
  const option = options.find(candidate => candidate.id === optionId);
  if (!option) return sanitiseLook(look);
  const current = option.choices.indexOf(selectedChoice(option, look));
  const next = option.choices[(current + delta + option.choices.length) % option.choices.length];
  return { ...sanitiseLook(look), [optionId]: next.id };
}

/**
 * What the library calls "Facial Hair" means something else on some bodies: the Goblins' head features and the High Elf woman's earrings.
 * Character model ids are race * 2 - 1 + gender (Goblin 17 male and 18 female, High Elf 19 male and 20 female).
 */
const FACIAL_HAIR_LABELS = { 17: 'Features', 18: 'Features', 20: 'Earrings' };
// The hair dyes the game sells, in hair colour order. The client names no colour, so this follows the dye vendor's list, checked by eye against the
// hair textures; it has not been confirmed by dyeing a character. Only the Undead names (male 9, female 10) are known.
const UNDEAD_DYES = ['Grave Moss', 'Funereal Rose', 'Plagueland Mud Brown', 'Maggotetic Attraction', 'Ashes to Ashes', 'Banshee Blue',
  'Putrefaction', 'Cyanosis', 'Livor Mortis', 'Shroud Black', 'Ash Black'];
const HAIR_COLOR_NAMES = { 9: UNDEAD_DYES, 10: UNDEAD_DYES };

export function relabelOptions(options, chrModelId) {
  const label = FACIAL_HAIR_LABELS[chrModelId];
  const colours = HAIR_COLOR_NAMES[chrModelId];
  return options.map(option => {
    if (label && option.name === 'Facial Hair') return { ...option, name: label };
    // Named only when the count matches, so a model set with other colours (the library's ten) is left as numbers.
    if (colours && option.name === 'Hair Color' && option.choices.length === colours.length) {
      return { ...option, choices: option.choices.map((choice, index) => ({ ...choice, name: colours[index] })) };
    }
    return option;
  });
}

/** Position text such as "3 / 12", or the choice name when the library provides one. */
export function choiceLabel(option, look) {
  const index = option.choices.indexOf(selectedChoice(option, look));
  const name = option.choices[index].name;
  return `${name ? name + ' · ' : ''}${index + 1} / ${option.choices.length}`;
}
