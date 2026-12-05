// The short spoken line (es, icon, vocab key) for each mission step kind, keyed by the runner's kind name (AS-0178, AS-0329, AS-0335).
// Moved here from the retired SA.scientistTalk (AS-0717): no game code reads it any more, tests use it to pin the step-kind vocab keys.
export const STEPS = {
  find: { es: '¡Busca!', icon: '🔍', key: 'phrase:busca' },
  help: { es: '¡Ayuda!', icon: '🥢', key: 'phrase:pasoayuda' },
  follow: { es: '¡Sigue!', icon: '👣', key: 'phrase:pasosigue' },
  carry: { es: '¡Lleva!', icon: '🎒', key: 'phrase:pasolleva' },
  deliver: { es: '¡Entrega!', icon: '📬', key: 'phrase:pasoentrega' },
  collect: { es: '¡Recoge!', icon: '🧺', key: 'phrase:pasorecoge' },
  touch: { es: '¡Toca!', icon: '👆', key: 'phrase:pasotoca' },
  fill: { es: '¡Llena!', icon: '💧', key: 'phrase:pasollena' },
  goTo: { es: '¡Ve allí!', icon: '📍', key: 'phrase:pasove' },   // keyed by the runner's kind name (was 'go-to', never matched)
  talk: { es: '¡Habla!', icon: '💬', key: 'phrase:pasohabla' },
  photo: { es: 'Tómale una foto', icon: '📷', key: 'phrase:tomalefoto' },
  recover: { es: '¡Mañana estará mejor!', icon: '🌙', key: 'phrase:pasorecupera' }   // the animal rests until the next session
};
