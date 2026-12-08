/**
 * Every catalog key and how the English executable spells it, in the
 * template language of `template.ts`: fragments exactly as stored (so the
 * extractor can find them, and their counterparts in another edition),
 * `|` between fragments of one line, a line break between lines, and
 * `{{values}}` where the game splices in a number or a name.
 *
 * Line breaks follow the remake's message scroll; the executable stores no
 * layout. Value names: `county`, `county2`, `county3` (county names, which
 * the executable splices in from a list of all twelve), `count` (a number
 * of men, sacks or machines), `gold`, `building` (a `buildings.*` name).
 *
 * The county names, the help screens and the credits are not listed here:
 * `catalog.ts` finds them by their shape.
 */
import type { CatalogSpec } from './catalog';

/** County map ids in county id order, and how the council's per-county strings spell them. */
const COUNTIES: [string, string][] = [
  ['braila', 'Braila'],
  ['brasov', 'Brasov'],
  ['cuerta', 'Cuerta'],
  ['fagaras', 'Fagaras'],
  ['giurgiu', 'Giurgiu'],
  ['hirsova', 'Hirsova'],
  ['ostrov', 'Ostrov'],
  ['pitesti', 'Pitesti'],
  ['rasova', 'Rasova'],
  ['sibiu', 'Sibiu'],
  ['snagov', 'Snagov'],
  ['tirgo', 'Tirgoviste'],
];
const perCounty = (
  prefix: string,
  text: (name: string, id: string) => string
): CatalogSpec =>
  Object.fromEntries(
    COUNTIES.map(([id, name]) => [`${prefix}.${id}`, text(name, id)])
  );

const DISASTER = 'Disaster!';
const BAD_NEWS = 'Bad news!';
const BLESSED = 'Blessed be the lord!';
const BLESSED_LORD = 'Blessed be the Lord!';
const BUILDING_COMPLETED = 'Building completed!';
const SCOUTS = 'Scouts reporting!';

export const CATALOG_SPEC: CatalogSpec = {
  'buildings.bridge': 'bridge',
  'buildings.tower': 'tower',
  'buildings.fortification': 'fortification',
  'buildings.stronghold': 'stronghold',

  'events.battlePrepare': {
    title: 'Prepare for battle!',
    text: "Our troops have reached the\nborder of|{{county}}|. Now,\nlet's see if those turkish\nscoundrels can defend\nthemselfs!",
  },
  'events.underAttack': {
    title: "We're under attack!",
    text: 'The turks have crossed the\nborder of|{{county}}|. Now\nwe must defend our ground\nuntil last man falls!',
  },
  'events.storehouseFire': {
    title: DISASTER,
    text: "The storehouses of|{{county}}\nhave been ravaged by fire.\nWe've lost|{{count}}|sacks of our\ngrain!",
  },
  'events.barracksDisease': {
    title: DISASTER,
    text: 'A fatal disease erupted at\nthe baracks of|{{county}}|!\n{{count}}|men died in terrible pain!',
  },
  'events.spiesDiscovered': {
    title: DISASTER,
    text: "Our spies in the county of\n{{county}}\nwere discovered!\nNow they're all decapitated,\nGod save their souls!",
  },
  'events.farmersRebellion': {
    title: DISASTER,
    text: 'A rebellion of farmers, loyal\nto the turkish sultan, has\nerupted in the county of\n{{county}}|. Now we must\ndefeat those scoundrels!',
  },
  'events.wellsContaminated': {
    title: DISASTER,
    text: 'The wells in the barracks of\n{{county}}\nhave been\ncontaminated. Some of our\nmen and horses have died\ndue to the putrescent water.\nMay they rest in peace.',
  },
  'events.shipSunk': {
    title: DISASTER,
    text: "A shipping of building\nmaterial sunk in the river of\nDonau. We've lost a whole\nweeks income of timber, stone\nand iron, and of course a\ngood ship.",
  },
  'events.knightsDuel': {
    title: BAD_NEWS,
    text: 'Two knights of the county of|{{county}}\nfell in love with the\nsame lady, and decided to\nfight each other to see who\nwas worthy her. Sadly, both\ndied in the wounds delivered\nin the combat.',
  },
  'events.courtesans': {
    title: BAD_NEWS,
    text: 'Due to lack of courtesans at\nthe barracks of|{{county}}|,\nsome of the men have left\ntheir duty to find themselves\npleasure in the nearby town.',
  },
  'events.constructionDelayed': {
    title: DISASTER,
    text: 'The construction of the|{{building}}\nin the county of|{{county}}\nis delayed due to\nbad weather',
  },
  'events.goldStolen': {
    title: BAD_NEWS,
    text: 'Some of our gold has been\nstolen by our own soldiers.\nWe have lost|{{gold}}|gold and|{{count}}\nsoldiers. May God punish\nthem for their crimes!',
  },
  'events.soldiersMoved': {
    title: BAD_NEWS,
    text: 'Some of the soldiers in the\ncounty of|{{county}}|has\nmoved to the county of|{{county2}}\nwithout you ordering\nthem to. The reason for this,\nthey say, is that the ale in\n{{county3}}\nTaste like pig-piss.',
  },
  'events.soldiersBrawl': {
    title: BAD_NEWS,
    text: 'Some of the soldiers in the\ncounty of|{{county}}|were\nfighting each other over money\n{{count}}|of the soldiers died, due\nto heavy injuries.',
  },
  'events.armyDisease': {
    title: BAD_NEWS,
    text: 'Our army in the county of\n{{county}}\nare suffering due\nto an unknown disease.\nTheir health is poor.',
  },
  'events.combatPractice': {
    title: BAD_NEWS,
    text: 'During a combat practice in\nthe county of|{{county}}|,\na knight was badly hurt.\nIn anger, his friend killed the\ntwo soldiers, responsible for\nthe accident.',
  },
  'events.farmersBurnFood': {
    title: DISASTER,
    text: "The farmers in the county of\n{{county}}\nfelt unhappy with\nour presence and burned our\nfood storage!\nWe've lost|{{count}}|sacks of grain.",
  },
  'events.agentCannons': {
    title: DISASTER,
    text: 'A Turkish agent has\ninfiltrated the army of|{{county}}|! Before he was\ndiscovered and killed, he\nmanaged to damage|{{count}}|of our cannons.',
  },
  'events.agentCatapults': {
    title: DISASTER,
    text: 'A Turkish agent has\ninfiltrated the army of|{{county}}|! Before he was\ndiscovered and killed, he\nmanaged to damage|{{count}}|of our catapults.',
  },
  'events.castleExplosion': {
    title: DISASTER,
    text: 'Some farmers, loyal to the\nsultan, managed to smuggle\nsome explosives into the castle\nof|{{county}}|! The godforsaken\nbums were all killed in the\nexplosion, but sadly,|{{count}}|of\nour men followed them into\ndeath. Some parts of the castle\nwall were\ndestroyed.',
  },
  'events.farmersTaxes': {
    title: BAD_NEWS,
    text: 'The farmers in the county of\n{{county}}\ncomplains about\ntheir taxes. Due to their\ndefiance, our income of the\ncounty has decreased.',
  },
  'events.castleCollapse': {
    title: DISASTER,
    text: 'Some parts of a castle in\n{{county}}\nhave collapsed,\ndue to bad engineering.\nThe responsible men will be\npunished!',
  },
  'events.gunpowderSpoiled': {
    title: DISASTER,
    text: 'After a weeks constant raining\nin the county of|{{county}}|,\nhalf of the gunpowder has been\nspoiled. To restore the losses,\nwe must pay|{{gold}}|gold.',
  },
  'events.treasureFound': {
    title: BLESSED,
    text: "In the county of|{{county}}\nwe've discovered a hidden\ntreasure of the turks!\n{{gold}}|more gold now dwells\nin our treasury!",
  },
  'events.storehouseFound': {
    title: BLESSED,
    text: "We've discovered a hidden\nturkish storehouse in the\ncounty of|{{county}}|, with|{{count}}\ngrain!",
  },
  'events.cannonsFound': {
    title: BLESSED,
    text: "We've found|{{count}}\nturkish\ncannons, hidden in the\ncounty of|{{county}}|!",
  },
  'events.catapultsFound': {
    title: BLESSED,
    text: "We've found|{{count}}\nturkish\ncatapults, hidden in the\ncounty of|{{county}}|!",
  },
  'events.ironFound': {
    title: BLESSED,
    text: "We've discovered some iron\npossibilities in the county\nof|{{county}}|. This will no\ndoubt increase the income\nof the building material of\nthe county.",
  },
  'events.spyCaptured': {
    title: BLESSED_LORD,
    text: 'We have captured a Turkish\nspy in|{{county}}|. In exchange\nfor his life, he has been forced\nto spy for us instead.',
  },
  'events.constructionFinishedEarly': {
    title: BUILDING_COMPLETED,
    text: 'The construction of the new|{{building}}\nin the county of|{{county}}\nis already finished.\nGod bless our engineers!',
  },
  'events.surgeons': {
    title: BLESSED_LORD,
    text: 'Thanks to our army surgeons\nin the county of|{{county}}|,\nall our soldiers stationed there,\nare now fully recovered from\ntheir injuries.',
  },
  'events.towerBuilt': {
    title: BLESSED_LORD,
    text: 'Thanks to good planning in the\ncounty of|{{county}}|, our\nsoldiers has constructed a\ntower. This will cost us\nnothing!',
  },
  'events.farmersHappy': {
    title: 'Good news!',
    text: 'The farmers in the county|{{county}}\nfeel safe and secure\nin our presence and they will\ndo anything to please us!\nThe income of the county is\nincreased.',
  },
  'events.defectors': {
    title: BLESSED_LORD,
    text: '{{count}}|soldiers, formerly under\nthe flag of sultan, have now\njoined with us in the county\nof|{{county}}|!',
  },
  'events.deserting': {
    title: 'Our men are deserting!',
    text: 'Due to lack of food some\nof our men in|{{county}}\nhave deserted!',
  },
  'events.spyCaught': {
    title: 'A spy was caught!',
    text: "We've lost a spy in the\nprovince of|{{county}}|.",
  },
  'events.scoutsResources': {
    title: SCOUTS,
    text: 'Our spies in the\ncounty of|{{county}}\nhas succeeded in sending\nus resource information!',
  },
  'events.scoutsArmy': {
    title: SCOUTS,
    text: 'Our spies in the\ncounty of|{{county}}\nhas succeeded in sending\nus army information!',
  },
  'events.scoutsBuildings': {
    title: SCOUTS,
    text: 'Our spies in the\ncounty of|{{county}}\nhas succeeded in sending\nus a building information!',
  },
  'events.scoutsMap': {
    title: SCOUTS,
    text: 'Our spies in the\ncounty of|{{county}}\nhas succeeded in sending\nus a detailed map of the\narea!',
  },
  'events.buildingCompleted': {
    title: BUILDING_COMPLETED,
    text: 'The building of a|{{building}}\nin|{{county}}\nhas been\nsuccessfully accomplished.\nThe income of the county has\nnow increased.',
  },

  // Council: the county panel titles (information tab).
  ...perCounty('council.titles.in', (name) => `In ${name}`),
  ...perCounty('council.titles.from', (name) => `From ${name}`),
  ...perCounty('council.titles.about', (name) => `About ${name}`),
  'council.titles.valakia': 'In Valakia',
  'council.conquerFirst': 'Conquer this province first',
  'council.spiesReport': 'Our spies report',
  'council.sendSpyFirst': 'Send a spy first',
  'council.notKnown': 'This is not known, yet...',

  // Council: tabs, quick help, the seal.
  'council.tabs.training': 'Selects training',
  'council.tabs.movements': 'Selects movements',
  'council.tabs.constructions': 'Selects constructions',
  'council.tabs.information': 'Selects information',
  'council.tabs.administration': 'Selects administration',
  'council.quickHelp': 'Provides you with quickhelp',
  'council.helpScreen': 'Click here for helpscreen',
  'council.seal': 'Confirm orders and advance to\nnext turn',
  'council.inProgress': 'In progress',
  'council.clickToCancel': 'Click to cancel',

  // Council: training tab.
  'council.train.swordsmen': 'Train five swordsmen',
  'council.train.crossbowmen': 'Train five crossbowsoldiers',
  'council.train.knights': 'Train one knight',
  'council.train.juggernaut': 'Build a juggernaut',
  'council.train.catapult': 'Build a catapult',
  'council.train.cannon': 'Build a cannon',
  'council.train.spies': 'Train a group of spies',
  'council.stats.cost': 'Cost in gold',
  'council.stats.time': 'Time to produce',
  'council.stats.attack': 'Attack strength',
  'council.stats.accuracy': 'Accuracy of aim',
  'council.stats.defence': 'Defence strength',
  'council.stats.stamina': 'Stamina',
  'council.stats.speed': 'Speed',
  'council.stats.range': 'Range',

  // Council: movements tab.
  'council.move.scroller': 'Use the scroller to move the view',
  'council.move.troops':
    'Select troops and click on a\nprovince to move or attack',

  // Council: constructions tab.
  'council.build.upgradeStronghold': 'Upgrade stronghold',
  'council.build.upgradeFortification': 'Upgrade fortification',
  'council.build.towersNoUpgrade': 'Towers cannot be upgraded',
  'council.build.bridgesNoUpgrade': 'Bridges cannot be upgraded',
  'council.build.buildStronghold': 'Build stronghold',
  'council.build.buildFortification': 'Build fortification',
  'council.build.buildTower': 'Build tower',
  'council.build.buildBridge': 'Build bridge',
  'council.build.architectures': 'Select different architectures',
  'council.build.preview': 'Shows a preview of the building',
  'council.build.minimap': 'Shows a minimap of the province',
  'council.build.repairMode': 'Select repair mode',
  'council.build.repairHint': 'Use minimap to start repairing',
  'council.build.upgradeMode': 'Select upgrade mode',
  'council.build.upgradeHint': 'Use minimap to start upgrading',
  'council.build.buildMode': 'Select build mode',
  'council.build.buildHint': 'Use minimap to start building',
  'council.build.costWood': 'Cost in wood',
  'council.build.clickBuild': 'Click to build',
  'council.build.clickRepair': 'Click to repair',
  'council.build.clickUpgrade': 'Click to upgrade',

  // Council: information tab.
  'council.info.gold': 'Gold resources produced per week\nin Province',
  'council.info.material':
    'Building material resources\nproduced per week in Province',
  'council.info.food': 'Food resources produced per week\nin Province',
  'council.info.men': 'Men resources produced per week\nin Province',
  'council.info.ourTroops': 'Shows all your troops in province',
  'council.info.theirTroops': 'Shows all his troops in province',
  'council.info.buildings': 'Shows all buildings in province',

  // Council: administration tab.
  'council.admin.armament': 'Current level of armament',
  'council.admin.architecture': 'Current level of architecture',
  'council.admin.upgradeArmament': 'Upgrade level of armament',
  'council.admin.upgradeArchitecture': 'Upgrade level of architecture',

  // Council: the province map, resources and graph.
  'council.sack': 'Sack',
  ...perCounty('council.map.select', (name, id) =>
    id === 'cuerta' ? 'Selects Cuerta de Arges' : `Selects ${name}`
  ),
  'council.map.visit': 'Double click to visit',
  'council.resources.gold': 'Available gold and the progress',
  'council.resources.wood': 'Available wood and the progress',
  'council.resources.food': 'Available food and the progress',
  'council.resources.men': 'Available men and the progress',
  'council.resources.army': 'Available army and the progress',
  'council.resources.toggleGraph': 'Click to toggle graph',
  'council.graph': 'Graph over the latest progression',
  'council.patchName': 'The name of the current patch',
  'council.provinceName': 'The name of the selected province',

  // Battle panel.
  'battle.orders.walk': 'Walk',
  'battle.orders.attack': 'Attack',
  'battle.orders.stop': 'Stop',
  'battle.orders.guard': 'Guard',
  'battle.orders.patrol': 'Patrol',
  'battle.orders.flee': 'Flee',
  'battle.orders.leave': 'Leave',
  'battle.orders.manoeuvre': 'Manouvre',
  'battle.orders.formationWalk': 'Formation walk',
  'battle.mind.berserk': 'Berserk',
  'battle.mind.normal': 'Normal',
  'battle.mind.coward': 'Coward',
  'battle.helpScreen': 'Click here for helpscreen.',
  'battle.quickHelp': 'Shows quickhelp.',

  // What soldiers shout in battle.
  'barks.flee': "Yeah..let's RUUUN!!",
  'barks.taunt': "I'm gonna kick your ass!",
  'barks.idle': "I'd better do something..",
  'barks.hurt': 'Hey, that stings!',
  'barks.defend': "I'll defend you",
  'barks.alone': "You're on your own",
};
