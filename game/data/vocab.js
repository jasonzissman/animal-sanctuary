/* Vocabulary manifest: registers kind "vocab" (SA.data) and exposes SA.vocab. Pure data; no THREE, no DOM.
 * Every speakable word/phrase has a key, its Spanish text (what is spoken and, for prompts, shown) and an
 * optional clip path (null until a recorded voice file exists). SA.audio.say(key) (game/speech.js) plays
 * the clip if there is one, else speaks `es` with speechSynthesis.
 *
 * Entry shape (JSON-serialisable):
 *   id, key   '<group>:<name>', e.g. 'part:orejas', 'animal:conejo', 'size:pequeño', 'color:rojo', 'number:3'
 *   es        Spanish text with article/accents exactly as shown on screen
 *   en        optional English scaffold text (shown only when settings.english is on)
 *   pitch     optional speech pitch 0.5..2 (1 = normal); a baby animal's voice is higher. Recorded clips ignore it.
 *   clip      relative path to an audio clip or null
 * Groups: part, animal, biome, size, color, movement, diet, number, phrase, adj.
 * Adjective forms: size:/color: keys speak the masculine singular (base) word. Every size and colour adjective
 * also has all four agreeing forms as 'adj:<form>' keys (adj:blanca, adj:blancos, adj:blancas, adj:grises ...), the
 * same key shape game/data/clues.js uses for largo/larga/largos/largas. SA.vocab.adjKey(base, gender, number) maps a
 * base word ('blanco' / 'marrón'), 'm'|'f' and 'sg'|'pl' to that key, ready for SA.audio.say(). Invariable forms
 * (grande, verde, gris ...) reuse the same key for both genders.
 * test/vocab.test.js fails when any part, animal, biome or trait value in the data has no entry here.
 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var fail = SA.data.fail;

  function validateVocab(v) {
    if (typeof v.key !== 'string' || !/^[a-z]+:\S.*$/.test(v.key)) fail('key', 'must look like "group:name"');
    if (v.key !== v.id) fail('key', 'must equal id');
    if (typeof v.es !== 'string' || !v.es.trim()) fail('es', 'must be a non-empty string');
    if (v.clip !== null && (typeof v.clip !== 'string' || !v.clip)) fail('clip', 'must be a path string or null');
    if (v.pitch !== undefined && (typeof v.pitch !== 'number' || !(v.pitch >= 0.5 && v.pitch <= 2))) fail('pitch', 'must be a number from 0.5 to 2');
    if (v.en !== undefined && (typeof v.en !== 'string' || !v.en.trim())) fail('en', 'must be a non-empty string when present');
    // Biome names are spoken with their article (la selva, el desierto) so the gender is always heard.
    if (/^biome:/.test(v.key) && !/^(el|la|los|las) /i.test(v.es)) fail('es', 'a biome name must start with its article (el/la/los/las)');
  }

  SA.data.defineKind('vocab', validateVocab);

  var items = [];
  function add(group, name, es, en) {
    var key = group + ':' + name;
    var item = { id: key, key: key, es: es, clip: null };
    if (en) item.en = en;
    items.push(item);
    return item;
  }
  var BABY_PITCH = 1.7;   // speechSynthesis pitch of a baby animal's voice (normal is 1)

  [['cabeza', 'la cabeza'], ['cuerpo', 'el cuerpo'], ['orejas', 'las orejas'], ['ojos', 'los ojos'],
    ['hocico', 'el hocico'], ['pico', 'el pico'], ['cola', 'la cola'], ['patas', 'las patas'], ['alas', 'las alas'],
    ['caparazon', 'el caparazón'], ['cuernos', 'los cuernos'], ['aletas', 'las aletas'], ['plumas', 'las plumas'],
    ['nariz', 'la nariz'], ['joroba', 'la joroba'], ['mejillas', 'las mejillas'],
    ['pelo', 'el pelo'], ['barriga', 'la barriga'], ['cresta', 'la cresta'], ['cuello', 'el cuello'],
    ['manchas', 'las manchas'], ['garras', 'las garras']].forEach(function (p) {
    add('part', p[0], p[1]);
    // AS-0649: the bare noun without its article ('patas', 'orejas'), spoken inside clues like "cuatro patas" / "con orejas largas"
    // so the audio matches the on-screen clue text (clues.js bareNoun).
    add('partbare', p[0], p[1].split(' ').slice(1).join(' '));
  });

  [['conejo', 'el conejo'], ['pato', 'el pato'], ['tortuga', 'la tortuga'], ['mono', 'el mono'],
    ['tucan', 'el tucán'], ['rana', 'la rana'], ['camello', 'el camello'], ['serpiente', 'la serpiente'],
    ['zorrodesierto', 'el zorro del desierto'], ['lagartija', 'la lagartija'], ['correcaminos', 'el correcaminos'],
    ['oso', 'el oso'], ['llama', 'la llama'], ['condor', 'el cóndor'],
    ['ciervo', 'el ciervo'], ['ardilla', 'la ardilla'], ['jaguar', 'el jaguar'], ['perezoso', 'el perezoso'],
    ['cabra', 'la cabra'], ['aguila', 'el águila'], ['raton', 'el ratón chispa'],
    ['cerda', 'la cerda'], ['cerdito', 'el cerdito'], ['patito', 'el patito'], ['perrito', 'el perrito'],
    ['ratoncampo', 'el ratón de campo'], ['ratoncito', 'el ratoncito'], ['conejito', 'el conejito'],
    ['buho', 'el búho'], ['murcielago', 'el murciélago']].forEach(function (a) {
    add('animal', a[0], a[1]);
    add('animalbare', a[0], a[1].split(' ').slice(1).join(' '));   // AS-0649: the name after "al" / "a la" in a feed ask ("al conejo")
  });

  // Things a mission carries or visits (AS-0313): spoken when the egg is picked up and when it rests in the nest.
  add('thing', 'huevo', 'el huevo', 'the egg');
  add('thing', 'nido', 'el nido', 'the nest');
  // Day and night (AS-0170): the greetings at each change of the sky and the words that go with them.
  add('phrase', 'buenasnoches', '¡Buenas noches!', 'Good night!');
  add('phrase', 'buenosdias', '¡Buenos días!', 'Good morning!');
  add('phrase', 'esdedia', 'Es de día. Duerme por la noche.', "It is daytime. Sleep at night.");   // AS-0381: using the station bed by day
  add('phrase', 'muycercaestacion', 'Muy cerca de la estación', 'Too close to the station');   // AS-0538: a prop tap beside a building
  add('phrase', 'shh','¡Shh! Está durmiendo', 'Shh! It is sleeping');   // AS-0171: using an animal that is asleep
  add('phrase', 'eligeamigo', '¡Elige un amigo en el tablero!', 'Pick a friend on the board!');   // AS-0469: the scientist points at the Mis amigos board
  add('phrase', 'poraqui', '¡Por aquí!', 'This way!');
  add('phrase', 'untesoro', '¡Un tesoro!', 'A treasure!');   // AS-0174: the chest behind the waterfall
  add('phrase', 'tesoroadivina', 'Detrás del agua que cae... hay algo brillante.', 'Behind the falling water... something shiny.');   // the scientist's whisper
  add('thing', 'noche', 'la noche', 'the night');
  add('thing', 'luna', 'la luna', 'the moon');
  add('thing', 'cielo', 'el cielo', 'the sky');   // AS-0371: Mission 12 (Noche de estrellas)
  add('thing', 'estrellas', 'las estrellas', 'the stars');
  add('thing', 'sol', 'el sol', 'the sun');
  // Mission 3 words (AS-0318): the river the puppy is stranded in, the log you cross it on, and the verb.
  add('thing', 'rio', 'el río', 'the river');
  add('thing', 'tronco', 'el tronco', 'the log');
  add('thing', 'roca', 'la roca', 'the rock');   // AS-0319: the rock the puppy waits on
  add('thing', 'orilla', 'la orilla', 'the bank');   // AS-0320: where the rescued puppy is set down to dry
  // Mission 4 words (AS-0326): the monkey's birthday; uno / dos / tres are the number words below.
  add('thing', 'cumpleanos', 'el cumpleaños', 'the birthday');
  add('thing', 'regalo', 'el regalo', 'the gift');
  add('thing', 'platanos', 'los plátanos', 'the bananas');
  add('thing', 'fiesta', 'la fiesta', 'the party');
  add('thing', 'corona', 'la corona', 'the crown');
  // Mission 5 words (AS-0331): the sick camel by the oasis.
  add('thing', 'cubo', 'el cubo', 'the bucket');
  add('thing', 'agua', 'el agua', 'the water');
  add('thing', 'fiebre', 'la fiebre', 'the fever');
  add('thing', 'frente', 'la frente', 'the forehead');
  add('phrase', 'enfermo', 'enfermo', 'sick');
  add('phrase', 'tienefiebre', 'tiene fiebre', 'has a fever');
  // Mission 5, slice 2 (AS-0332): the medicine from the station and the shade so the camel rests.
  add('thing', 'medicina', 'la medicina', 'the medicine');
  add('thing', 'sombrilla', 'la sombrilla', 'the umbrella');
  add('thing', 'sombra', 'la sombra', 'the shade');
  add('phrase', 'mananamejor', '¡Mañana estaré mejor!', 'Tomorrow I will be better!');
  add('phrase', 'estoysano', '¡Estoy sano!', 'I am healthy!');
  // Mission 6 words (AS-0336): the eagle's nest up the mountain (la pluma is the item word, la montaña the biome word).
  add('thing', 'puente', 'el puente', 'the bridge');
  add('phrase', 'arriba', '¡Arriba!', 'Up!');
  add('phrase', 'volar', 'volar', 'to fly');   // the eagle chick's first flight (AS-0337)
  // Mission 8 words (AS-0346): the strawberry thieves' secret pantry in the hollow tree and the mouse family.
  add('thing', 'ratones', 'los ratones', 'the mice');
  add('thing', 'familia', 'la familia', 'the family');
  add('thing', 'huellas', 'las huellas', 'the footprints');   // AS-0347: the trail to the hollow tree
  add('phrase', 'seguir', 'seguir', 'to follow');
  add('phrase', 'compartir', 'compartir', 'to share');   // AS-0348: sharing the strawberries with the mouse family
  // Mission 9 words (AS-0350): building a home (a nest or burrow) for a new rabbit family.
  add('thing', 'palo', 'el palo', 'the stick');
  add('thing', 'hoja', 'la hoja', 'the leaf');
  add('thing', 'hierba', 'la hierba', 'the grass');
  add('thing', 'casa', 'la casa', 'the house');
  add('phrase', 'abajo', 'abajo', 'below');
  add('phrase', 'encima', 'encima', 'on top');
  add('phrase', 'construir', 'construir', 'to build');
  add('phrase', 'dentro', 'dentro', 'inside');   // AS-0352: the soft grass goes inside the home
  // Mission 10 words (AS-0354): the race to the big tree.
  add('thing', 'carrera', 'la carrera', 'the race');
  add('thing', 'bandera', 'la bandera', 'the flag');
  add('thing', 'arbol', 'el árbol', 'the tree');
  // AS-0355: the spoken countdown "¡Tres, dos, uno, ya!" (tres / dos / uno are the number words), the rabbit's carrot stop and the win.
  // Mission 11 words (AS-0364): the lost message, spoken directions to the lookout tower (cruzar and el puente are above).
  add('thing', 'carta', 'la carta', 'the letter');
  add('thing', 'torre', 'la torre', 'the tower');
  add('phrase', 'izquierda', 'izquierda', 'left');
  add('phrase', 'derecha', 'derecha', 'right');
  add('phrase', 'cerca', 'cerca', 'near');
  add('phrase', 'lejos', 'lejos', 'far');
  add('phrase', 'ya', '¡Ya!', 'Go!');
  add('phrase', 'rapido', 'rápido', 'fast');
  add('phrase', 'lento', 'lento', 'slow');
  add('phrase', 'ganaste', '¡Ganaste!', 'You won!');   // "ganar", to win
  add('phrase', 'pasotoca', '¡Toca!', 'Touch it!');
  add('phrase', 'pasollena', '¡Llena!', 'Fill it!');
  add('phrase', 'cruzar', 'cruzar', 'to cross');
  add('phrase', 'felizcumple', '¡Feliz cumpleaños!', 'Happy birthday!');   // the party at the monkey's tree (AS-0328)
  add('phrase', 'guau', '¡Guau!', 'Woof!').pitch = 1.25;   // el perrito's bark (animal.voice)

  add('biome', 'bosque', 'El bosque y el río');
  add('biome', 'selva', 'La selva');
  add('biome', 'desierto', 'El desierto');
  add('biome', 'montana', 'La montaña');

  ['pequeño', 'mediano', 'grande'].forEach(function (w) { add('size', w, w); });
  ['blanco', 'gris', 'marrón', 'negro', 'verde', 'amarillo', 'naranja', 'rojo', 'azul', 'rosa'].forEach(function (w) { add('color', w, w); });
  ['salta', 'nada', 'vuela', 'trepa', 'camina lento', 'corre', 'repta'].forEach(function (w) { add('movement', w, w); });
  ['herbívoro', 'carnívoro', 'omnívoro', 'insectívoro'].forEach(function (w) { add('diet', w, w); });
  // Agreeing forms of every size/colour adjective: base -> [m.sg, m.pl, f.sg, f.pl]. Accents kept (marrón/marrones).
  var ADJ_FORMS = {
    'pequeño': ['pequeño', 'pequeños', 'pequeña', 'pequeñas'], 'mediano': ['mediano', 'medianos', 'mediana', 'medianas'],
    'grande': ['grande', 'grandes', 'grande', 'grandes'],
    'blanco': ['blanco', 'blancos', 'blanca', 'blancas'], 'gris': ['gris', 'grises', 'gris', 'grises'],
    'marrón': ['marrón', 'marrones', 'marrón', 'marrones'], 'negro': ['negro', 'negros', 'negra', 'negras'],
    'verde': ['verde', 'verdes', 'verde', 'verdes'], 'amarillo': ['amarillo', 'amarillos', 'amarilla', 'amarillas'],
    'naranja': ['naranja', 'naranjas', 'naranja', 'naranjas'], 'rojo': ['rojo', 'rojos', 'roja', 'rojas'],
    'azul': ['azul', 'azules', 'azul', 'azules'], 'rosa': ['rosa', 'rosas', 'rosa', 'rosas']
  };
  var FORM_INDEX = { m: { sg: 0, pl: 1 }, f: { sg: 2, pl: 3 } };
  var seenAdj = {};
  Object.keys(ADJ_FORMS).forEach(function (base) {
    ADJ_FORMS[base].forEach(function (w) {
      if (!seenAdj[w]) { seenAdj[w] = true; add('adj', w, w); }
    });
  });

  // Wet and dry (AS-0318): the puppy is mojado until it is dried off; all four agreeing forms are speakable.
  [['mojado', 'wet'], ['mojada'], ['mojados'], ['mojadas'], ['seco', 'dry'], ['seca'], ['secos'], ['secas']].forEach(function (w) { add('adj', w[0], w[0], w[1]); });

  // 0 covers a snake's legs (animal traits.legs runs 0..8); clue counts of parts start at 1.
  ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'].forEach(function (w, i) { add('number', String(i), w); });

  // Number words that agree with a noun in prompts ("un plátano", "una fresa"), and the "y" of two-food asks.
  add('number', 'un', 'un');
  add('number', 'una', 'una');
  add('phrase', 'y', 'y');
  // AS-0649: the feed ask "Dale <count> <food> al conejo / a la rana" is spoken whole, word by word (care.js startFeed).
  add('phrase', 'dale', 'Dale', 'Give');
  add('phrase', 'al', 'al', 'to the');
  add('phrase', 'ala', 'a la', 'to the');

  // Census phrases (AS-0340): "tres animales grises, dos que nadan y uno que salta". Plural verbs agree with "animales"
  // (the singular verbs are the movement: keys above); diet adjectives get all four agreeing forms under adj:.
  add('phrase', 'animal', 'animal', 'animal');
  add('phrase', 'animales', 'animales', 'animals');
  add('phrase', 'que', 'que', 'that');
  ['saltan', 'nadan', 'vuelan', 'trepan', 'caminan lento', 'corren', 'reptan'].forEach(function (w) { add('movement', w, w); });
  ['herbívor', 'carnívor', 'omnívor', 'insectívor'].forEach(function (stem) {
    ['o', 'os', 'a', 'as'].forEach(function (end) { add('adj', stem + end, stem + end); });
  });

  add('phrase', 'muybien', '¡Muy bien!');
  add('phrase', 'otravez', '¡Otra vez!');
  add('phrase', 'dondeesta', '¿Dónde está?');
  add('phrase', 'busca', '¡Busca!', 'Find it!');
  add('phrase', 'toca', '¡Toca!');
  add('phrase', 'casi', '¡Casi!');
  add('phrase', 'bienotra', '¡Bien! ¡Otra vez!', 'Good! Again!');   // a good tug/rub of a multi-tap care task (SA.needHelp.progress, AS-0542)
  add('phrase', 'despacio', '¡Despacio!', 'Slowly!');   // running or jumping with a fragile thing (AS-0314)
  add('phrase', 'yapuedevolar', '¡Ya puede volar!');
  add('phrase', 'yacaminabien', '¡Ya camina bien!', 'It walks well now!');   // the thorn is out (action quitarespina)
  add('phrase', 'quericaagua', '¡Qué rica el agua!', 'What nice water!');   // the thirsty animal drank (action darbeber)
  add('phrase', 'quebonito', '¡Qué bonito!', 'How pretty!');   // a brushed masculine animal shines (SA.shine, AS-0463)
  add('phrase', 'quebonita', '¡Qué bonita!', 'How pretty!');   // a brushed feminine animal shines
  add('phrase', 'yasecalmo', '¡Ya se calmó!', 'It is calm now!');   // the scared animal is calm (action acariciar; gender-neutral)
  // Encounter hints (SA.encounters): spoken after the animal's own key ('animal:pato' + a predicate), so "el pato tiene hambre".
  // A predicate that changes with gender has an m and an f entry; the others are the same for both.
  add('phrase', 'tienehambre', 'tiene hambre', 'is hungry');
  add('phrase', 'tienesed', 'tiene sed', 'is thirsty');
  add('phrase', 'tieneespina', 'tiene una espina', 'has a thorn');
  add('phrase', 'tienehoja', 'tiene una hoja en el ala', 'has a leaf on its wing');
  add('phrase', 'asustadom', 'está asustado', 'is scared');
  add('phrase', 'asustadaf', 'está asustada', 'is scared');
  // Near-animal help bubble (AS-0540, SA.needHelp): what is wrong, then how to help. Short (<= ~4 words), gender-neutral, said by Replay.
  add('phrase', 'ayuda-hambre', 'Tiene hambre', 'It is hungry');
  add('phrase', 'ayuda-comida', 'Dale comida', 'Give it food');
  add('phrase', 'ayuda-sed', 'Tiene sed', 'It is thirsty');
  add('phrase', 'ayuda-agua', 'Dale agua', 'Give it water');
  add('phrase', 'ayuda-espina', 'Tiene una espina', 'It has a thorn');
  add('phrase', 'estapata', '¡Esta pata!', 'This paw!');   // AS-0701: a tap on another paw during the thorn task points at the thorny one (SA.thornPaw)
  add('phrase', 'ayuda-pinzas', 'Usa las pinzas', 'Use the tweezers');
  add('phrase', 'ayuda-hoja', 'Tiene una hoja', 'It has a leaf');
  add('phrase', 'ayuda-quitahoja', 'Quita la hoja', 'Take the leaf off');
  add('phrase', 'ayuda-miedo', 'Tiene miedo', 'It is scared');
  add('phrase', 'ayuda-barriga', 'Acaríciale la barriga', 'Pet its tummy');
  add('phrase', 'quefoto', '¡Qué foto! Pero busca…');
  add('phrase', 'tomalefoto', 'Tómale una foto', 'Take its photo');   // the photo step of a rescue mission (SA.missionFlow)
  add('phrase', 'estabien', '¡Está bien!', 'It is OK!');   // the rescue proof card stamp (SA.missionFlow)
  add('phrase', 'graciasbien', '¡Gracias! Está bien.', 'Thank you! It is OK.');   // the scientist's cheer for a proof sent to the station (SA.proofs)
  add('phrase', 'nuevamision', '¡Nueva misión!', 'New mission!');   // she points at the unlocked mission (SA.proofs)
  add('phrase', 'ay','¡Ay! ¡Pica!', 'Ouch! Prickly!');   // the cactus prick (SA.prick)
  // What the scientist says (SA.scientistTalk), (no startup greeting since AS-0715; the keys stay until SA.scientistTalk is retired) and when you use her: the one-line mission and what the current step asks.
  add('phrase', 'recuerdo', 'Ayuda a los animales: busca, ayuda, foto', 'Help the animals: find, help, photo');
  add('phrase', 'ayudaanimales', '¡Ayuda a los animales!', 'Help the animals!');   // AS-0639: the short intro (4 words) SA.scientistTalk now says instead of 'recuerdo'
  add('phrase', 'eligemision', 'Elige una misión en la estación', 'Pick a mission at the station');
  add('phrase', 'masmisiones', '¡Muy bien! Pronto, más misiones.', 'Well done! More missions soon.');
  add('phrase', 'pasoayuda', '¡Ayuda!', 'Help!');
  add('phrase', 'pasosigue', '¡Sigue!', 'Follow!');
  add('phrase', 'pasolleva', '¡Lleva!', 'Carry it!');
  add('phrase', 'pasoentrega', '¡Entrega!', 'Deliver it!');
  add('phrase', 'pasorecoge', '¡Recoge!', 'Collect it!');
  add('phrase', 'pasove', '¡Ve allí!', 'Go there!');
  add('phrase', 'pasohabla', '¡Habla!', 'Talk to them!');   // the talk step of a mission (AS-0329)
  add('phrase', 'pasorecupera', '¡Mañana estará mejor!', 'Better tomorrow!');   // the 'recover' step: the sick animal rests (AS-0335)
  // The pig's voice (animal.voice): the sow grunts, the piglet squeaks at a higher pitch (speech.js uses entry.pitch).
  add('phrase', 'oinc', 'Oinc, oinc', 'Oink oink');
  add('phrase', 'pio', '¡Pío pío!', 'Cheep cheep!').pitch = BABY_PITCH;   // el patito's call when it hatches (AS-0315)
  add('phrase', 'oincbebe', 'Oinc, oinc', 'Oink oink').pitch = BABY_PITCH;
  // The family words of the reunion (SA.missionReunion, AS-0235), spoken in this order.
  add('phrase', 'mama', 'la mamá', 'the mama');
  add('phrase', 'cria', 'la cría', 'the baby animal');
  add('phrase', 'bebe', 'el bebé', 'the baby');
  add('phrase', 'familia', 'la familia', 'the family');
  add('phrase', 'familiajunta', '¡La familia está junta!', 'The family is together!');
  add('phrase', 'acercate', '¡Acércate!', 'Come closer!');   // the reach cue (SA.reach.speakCue)
  add('phrase', 'mascerca', '¡Más cerca!', 'Closer!');   // AS-0418: the camera's too-far cue (SA.viewfinder)

  // Mission step lines (AS-0271): the one short line the prompt pill shows and speaks on each step of game/data/missions.js. The text equals
  // the step's `line.es`, so SA.vocab.keyForText finds the key and the voice generator (scripts/voices.js) records every one.
  [['busca-al-cerdito', 'Busca al cerdito', 'Find the piglet'], ['llevalo-con-mama', 'Llévalo con mamá', 'Take him to mama'],
    ['toma-una-foto', 'Toma una foto', 'Take a photo'], ['recoge-el-huevo', 'Recoge el huevo', 'Pick up the egg'],
    ['llevalo-al-nido', 'Llévalo al nido', 'Take it to the nest'], ['espera-un-poquito', 'Espera un poquito', 'Wait a little'],
    ['foto-de-la-familia', 'Foto de la familia', 'Family photo'], ['empuja-el-tronco', 'Empuja el tronco', 'Push the log'],
    ['cruza-el-rio', 'Cruza el río', 'Cross the river'], ['recoge-al-perrito', 'Recoge al perrito', 'Pick up the puppy'],
    ['llevalo-a-la-orilla', 'Llévalo a la orilla', 'Take it to the bank'], ['cepilla-al-perrito', 'Cepilla al perrito', 'Brush the puppy'],
    ['foto-del-perrito', 'Foto del perrito', 'Puppy photo'], ['recoge-3-platanos', 'Recoge 3 plátanos', 'Pick up 3 bananas'],
    ['pide-la-corona', 'Pide la corona', 'Ask for the crown'], ['invita-al-conejo', 'Invita al conejo', 'Invite the rabbit'],
    ['invita-al-ciervo', 'Invita al ciervo', 'Invite the deer'], ['al-arbol-del-mono', 'Al árbol del mono', "To the monkey's tree"],
    ['a-bailar', '¡A bailar!', 'Dance!'], ['foto-de-la-fiesta', 'Foto de la fiesta', 'Party photo'],
    ['toca-la-frente', 'Toca la frente', 'Touch the forehead'], ['recoge-el-cubo', 'Recoge el cubo', 'Pick up the bucket'],
    ['llenalo-de-agua', 'Llénalo de agua', 'Fill it with water'], ['dale-agua-al-camello', 'Dale agua al camello', 'Give the camel water'],
    ['busca-la-medicina', 'Busca la medicina', 'Get the medicine'], ['dale-la-medicina', 'Dale la medicina', 'Give the medicine'],
    ['recoge-la-sombrilla', 'Recoge la sombrilla', 'Pick up the umbrella'], ['haz-sombra-al-camello', 'Haz sombra al camello', 'Give the camel shade'],
    ['manana-estara-mejor', 'Mañana estará mejor', 'Better tomorrow'], ['foto-del-camello-sano', 'Foto del camello sano', 'Photo of the healthy camel'],
    ['busca-la-pluma', 'Busca la pluma', 'Find the feather'], ['sube-la-montana', 'Sube la montaña', 'Climb the mountain'],
    ['cruza-el-puente', 'Cruza el puente', 'Cross the bridge'], ['dale-la-pluma', 'Dale la pluma', 'Give the feather'],
    ['foto-de-las-aguilas', 'Foto de las águilas', 'Photo of the eagles'], ['fotografia-la-lista', 'Fotografía la lista', 'Photograph the list'],
    ['sigue-las-huellas', 'Sigue las huellas', 'Follow the tracks'], ['busca-la-despensa', 'Busca la despensa', 'Find the pantry'],
    ['recoge-3-fresas', 'Recoge 3 fresas', 'Pick up 3 strawberries'], ['comparte-las-fresas', 'Comparte las fresas', 'Share the strawberries'],
    ['recoge-3-palos', 'Recoge 3 palos', 'Pick up 3 sticks'], ['recoge-3-hojas', 'Recoge 3 hojas', 'Pick up 3 leaves'],
    ['recoge-la-hierba', 'Recoge la hierba', 'Pick up the soft grass'], ['ve-al-lugar', 'Ve al lugar', 'Go to the spot'],
    ['pon-los-palos-abajo', 'Pon los palos abajo', 'Put the sticks below'], ['pon-las-hojas-encima', 'Pon las hojas encima', 'Put the leaves on top'],
    ['pon-la-hierba-dentro', 'Pon la hierba dentro', 'Put the grass inside'], ['habla-con-el-conejo', 'Habla con el conejo', 'Talk to the rabbit'],
    ['sigue-las-banderas', 'Sigue las banderas', 'Follow the flags'], ['foto-del-arbol', 'Foto del árbol', 'Photo of the tree'],
    ['toma-la-carta', 'Toma la carta', 'Take the letter'], ['ve-al-puente', 'Ve al puente', 'Go to the bridge'],
    ['a-la-izquierda', 'A la izquierda', 'To the left'], ['a-la-derecha', 'A la derecha', 'To the right'],
    ['cerca-de-la-torre', 'Cerca de la torre', 'Near the tower'],['sube-la-torre', 'Sube la torre', 'Climb the tower'],
    ['entrega-la-carta', 'Entrega la carta', 'Hand over the letter'], ['foto-desde-arriba', 'Foto desde arriba', 'Photo from the top'],
    ['mira-el-telescopio', 'Mira el telescopio', 'Look through the telescope'], ['busca-las-constelaciones', 'Busca las constelaciones', 'Find the constellations'],
    ['foto-del-cielo', 'Foto del cielo', 'Photo of the sky']].forEach(function (p) { add('phrase', 'paso-' + p[0], p[1], p[2]); });

  // Mission intro lines and the scientist's board lines (AS-0496): the text equals each mission's `intro.es` (game/data/missions.js) and the
  // strings in SA.missionsDialogue (VAMOS, BRAVO; NUEVA is phrase:nuevamision), so SA.vocab.keyForText finds the key, the recorded clip
  // plays, and the voice generator (scripts/voices.js) records them. test/missions-dialogue.test.js fails when an intro line has no key.
  [['ayuda-al-cerdito', '¡Ayuda al cerdito!', 'Help the piglet!'], ['salva-el-huevo', '¡Salva el huevo!', 'Save the egg!'],
    ['salva-al-perrito', '¡Salva al perrito!', 'Save the puppy!'], ['feliz-cumpleanos-mono', '¡Feliz cumpleaños, mono!', 'Happy birthday, monkey!'],
    ['camello-enfermo', '¡El camello está enfermo!', 'The camel is sick!'], ['busca-la-pluma', '¡Busca la pluma!', 'Find the feather!'],
    ['cuenta-los-animales', '¡Cuenta los animales!', 'Count the animals!'], ['faltan-fresas', '¡Faltan fresas!', 'Strawberries are missing!'],
    ['construye-una-casa', 'Construye una casa', 'Build a house'], ['una-carrera', '¡Una carrera!', 'A race!'],
    ['lleva-la-carta', '¡Lleva la carta!', 'Deliver the letter!'], ['mira-las-estrellas', '¡Mira las estrellas!', 'Look at the stars!']
  ].forEach(function (p) { add('phrase', 'intro-' + p[0], p[1], p[2]); });
  add('phrase', 'vamos', '¡Vamos!', "Let's go!");   // the start button of the scientist's intro card (SA.missionsDialogue.VAMOS)
  add('phrase', 'lograste', '¡Lo lograste!', 'You did it!');   // the celebration strip (SA.missionsDialogue.BRAVO)

  // The Misiones board's spoken strings (AS-0586): each mission's name (`es` in game/data/missions.js) and SA.missionsBoard's CONTINUAR,
  // CAMBIAR and ESPERA_NOCHE. SA.missionsBoard.keyFor finds the key; test/missions-board.test.js fails when a mission name has none.
  [['donde-esta-mama', '¿Dónde está mamá?', 'Where is mama?'], ['el-huevo-perdido', 'El huevo perdido', 'The lost egg'],
    ['rescate-en-el-rio', 'Rescate en el río', 'River rescue'], ['la-fiesta-del-mono', 'La fiesta del mono', "The monkey's party"],
    ['doctor-del-santuario', 'Doctor del santuario', 'Sanctuary doctor'], ['el-nido-del-aguila', 'El nido del águila', "The eagle's nest"],
    ['censo-de-animales', 'Censo de animales', 'Animal census'], ['los-ladrones-de-fresas', 'Los ladrones de fresas', 'The strawberry thieves'],
    ['construir-un-hogar', 'Construir un hogar', 'Build a home'], ['la-carrera', 'La carrera', 'The race'],
    ['mensaje-perdido', 'Mensaje perdido', 'The lost message'], ['noche-de-estrellas', 'Noche de estrellas', 'Starry night']
  ].forEach(function (p) { add('phrase', 'mision-' + p[0], p[1], p[2]); });
  add('phrase', 'continuar', 'Continuar', 'Continue');   // the running mission's button (SA.missionsBoard.CONTINUAR)
  add('phrase', 'cambiar-mision', '¿Cambiar de misión?', 'Switch mission?');   // the gentle confirm (SA.missionsBoard.CAMBIAR)
  add('phrase', 'espera-noche', 'Espera a la noche', 'Wait for night');   // a night mission tapped by day (SA.missionsBoard.ESPERA_NOCHE)
  // AS-0612: the rest of the board's labels. A locked row says only "Misión N" (1..15: the built missions plus headroom for new ones; a test
  // fails when a row's number has no key) and the buttons/cards say Empezar, Otra vez and Próximamente (the board's "Otra vez ↻" is keyed by its word).
  for (var mn = 1; mn <= 15; mn++) add('phrase', 'mision-numero-' + mn, 'Misión ' + mn, 'Mission ' + mn);
  add('phrase', 'empezar', 'Empezar', 'Start');
  add('phrase', 'otra-vez-mision', 'Otra vez', 'Again');
  add('phrase', 'proximamente', 'Próximamente', 'Coming soon');
  // AS-0647: the name card's two fixed lines (game/ui/name-card.js) spoke raw text; now they have keys like every other line.
  add('phrase', 'escribe', 'Escribe', 'Write');   // the ✏️ card: type your own name
  add('phrase', 'como-se-llama', '¿Cómo se llama?', 'What is it called?');   // the name card's title

  // AS-0648: the name greeting ('¡Hola!' + the name's own keys, game/name-voice.js) and the friends board's final card.
  add('phrase', 'hola', '¡Hola!', 'Hello!');
  add('phrase', 'ninguno', 'Ninguno', 'None');

  // AS-0649: the verb part of each care task's prompt (game/data/care.js `voice`); the task is spoken as this phrase + the part's key
  // ('Cepilla' + 'el pelo'), so the spoken words equal the shown prompt. The feed ask is spoken as its number/food keys (care.js words).
  add('phrase', 'cuida-dale-agua-a', 'Dale agua a', 'Give water to');
  add('phrase', 'cuida-cepilla', 'Cepilla', 'Brush');
  add('phrase', 'cuida-acaricia', 'Acaricia', 'Pet');
  add('phrase', 'cuida-quita-la-hoja-de', 'Quita la hoja de', 'Take the leaf off');
  add('phrase', 'cuida-quita-la-espina-de', 'Quita la espina de', 'Pull the thorn out of');
  SA.data.register('vocab', items);
  SA.vocab = {
    // Vocab key of the phrase: entry whose Spanish text is exactly `es` (a mission step line), or null. Lets the pill speak a recorded clip.
    keyForText: function (es) {
      if (typeof es !== 'string') return null;
      for (var i = 0; i < items.length; i++) if (items[i].es === es && items[i].key.indexOf('phrase:') === 0) return items[i].key;
      return null;
    },
    // Entry for a key, or null (so callers can treat unknown strings as plain text).
    get: function (key) { return typeof key === 'string' ? SA.data.get('vocab', key) : null; },
    // Vocab key of the adjective `base` (e.g. 'blanco') agreeing in gender ('m'|'f') and number ('sg'|'pl'), or null.
    adjKey: function (base, gender, number) {
      var forms = Object.prototype.hasOwnProperty.call(ADJ_FORMS, base) ? ADJ_FORMS[base] : null;
      var g = FORM_INDEX[gender];
      if (!forms || !g || g[number] === undefined) return null;
      return 'adj:' + forms[g[number]];
    },
    // Vocab key ('biome:selva') for a biome id, or null when the id is junk or has no vocab entry.
    biomeKey: function (biomeId) {
      if (typeof biomeId !== 'string' || !/^[a-z]+$/.test(biomeId)) return null;
      var key = 'biome:' + biomeId;
      return SA.data.get('vocab', key) ? key : null;
    },
    // Sets entry.clip from a { key: path } map (game/data/voice-clips.js, generated by scripts/voices.js).
    // Unknown keys and non-string paths are ignored; returns how many entries got a clip.
    applyClips: function (map) {
      var n = 0;
      Object.keys(map || {}).forEach(function (k) {
        var e = SA.data.get('vocab', k);
        if (e && typeof map[k] === 'string' && map[k]) { e.clip = map[k]; n++; }
      });
      return n;
    },
    keys: function () { return SA.data.all('vocab').map(function (v) { return v.key; }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
