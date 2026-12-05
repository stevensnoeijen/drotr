/**
 * The Dutch edition's templates for the keys the alignment cannot fill in
 * (see `catalog.ts`): messages the translator split into other fragments,
 * and messages with a number, whose place in the Dutch sentence the data
 * does not tell. Every fragment is the Dutch executable's own text, as it
 * is stored (the extractor checks that); only the layout and the place of
 * the values are chosen here.
 *
 * Two kinds of Dutch slip are kept as the Dutch game shows them: typos
 * ("Slecht nieus!") and odd phrasing ("met 120 en graan!"). Only a fragment
 * that is plainly a pointer bug, the stray "oldaten in" in the brawl event,
 * is left out.
 */
import type { Overrides } from '../catalog';

const RAMP = 'Een ramp!';
const SLECHT = 'Slecht nieuws!';
const LEVE = 'Leve de koning!';
const VERKENNERS = 'Verkenners doen verslag!';

export const NL_OVERRIDES: Overrides = {
  'events.underAttack': {
    title: 'We worden aangevallen!',
    text: 'De Turken hebben de grens\nvan|{{county}}|gepasseerd.\nNu moeten we doorgaan\ntot de laatste mannen\nerbij neervallen!',
  },
  'events.storehouseFire': {
    title: RAMP,
    text: 'De pakhuizen van|{{county}}\nzijn verwoest door het\nvuur. We hebben|{{count}}|zakken\nvan ons graan verloren!',
  },
  'events.barracksDisease': {
    title: RAMP,
    text: 'Een fatale ziekte is\nuitgebroken in de barakken\nvan|{{county}}|!\n{{count}}|mannen zijn al gestorven\nvan gruwelijke pijn!',
  },
  'events.wellsContaminated': {
    title: RAMP,
    text: 'De waterbronnen in de\nbarakken van|{{county}}\nzijn verontreinigd. Enkele\nvan onze mannen en paarden\nzijn al gestorven vanwege\nbesmet water. Moge ze rusten\nin vrede.',
  },
  'events.knightsDuel': {
    title: SLECHT,
    text: 'Twee ridders uit provincie|{{county}}\nzijn verliefd geworden\nop hetzelfde meisje en hebben\nbesloten om tegen elkaar te\nvechten om te zien wie haar\nwaard is. Jammer genoeg\nstorven ze allebei vanwege de\nwonden die ze opliepen in het\ngevecht.',
  },
  'events.courtesans': {
    title: SLECHT,
    text: 'Wegens gebrek aan vermaak\nin de barakken van|{{county}}|, hebben enkele\nmannen hun verplichtingen\nverlaten om pleziertjes\nte zoeken in een dichtbij\ngelegen stad.',
  },
  'events.constructionDelayed': {
    title: RAMP,
    text: 'De constructie van|{{building}}\nin provincie|{{county}}\nis uitgesteld\nwegens slecht weer.',
  },
  'events.goldStolen': {
    title: SLECHT,
    text: 'Enkele van onze eigen\nsoldaten hebben goud gestolen.\nWe hebben|{{gold}}|goud|verloren en|{{count}}\nsoldaten.\nMoge God ze straffen voor\nhun misdaden!',
  },
  'events.soldiersMoved': {
    title: SLECHT,
    text: 'Enkele soldaten in\nprovincie|{{county}}|zijn\nverhuisd naar provincie|{{county2}}\nzonder een opdracht\nom dit te doen. De reden\nvolgens hen is, dat het bier\nin|{{county3}}|niet smaakt.',
  },
  'events.soldiersBrawl': {
    title: SLECHT,
    text: 'Enkele soldaten in|{{county}}\nhebben gevochten\nmet elkaar voor geld.\n{{count}}|van de soldaten zijn\ngestorven vanwege ernstige\nverwondingen.',
  },
  'events.armyDisease': {
    title: SLECHT,
    text: 'Ons leger in provincie|{{county}}\nlijdt aan een\nonbekende ziekte.\nHun toestand is erg slecht.',
  },
  'events.combatPractice': {
    title: 'Slecht nieus!',
    text: 'Tijdens een oefening in\nprovincie|{{county}}|, is\neen ridder ernstig gewond\ngeraakt. Uit woede heeft zijn\nvriend de twee verantoordelijke\nsoldaten voor dit ongeval\ngedood.',
  },
  'events.farmersBurnFood': {
    title: RAMP,
    text: 'De boeren in provincie|{{county}}\nvoelden zich niet prettig\nvanwege onze aanwezigheid\nen hebben onze voedselvoorraad\nin brand gestoken! We hebben|{{count}}\nzakken graan verloren.',
  },
  'events.agentCannons': {
    title: RAMP,
    text: 'Een Turkse agent is\ngeinfiltreerd in het leger van|{{county}}|! Voordat hij ontdekt\nen vermoord was, heeft hij\n{{count}}|van onze kannonen\nbeschadigd.',
  },
  'events.agentCatapults': {
    title: RAMP,
    text: 'Een Turkse agent is\ngeinfiltreerd in het leger van|{{county}}|! Voordat hij ontdekt\nen gedood was, heeft hij\n{{count}}|van onze katapulten\nbeschadigd.',
  },
  'events.castleExplosion': {
    title: RAMP,
    text: 'Enkele boeren, trouw aan de\nsultan hebben explosieven in\nhet kasteel gesmokkeld in\nprovincie|{{county}}|! Deze\nellendige landlopers zijn allemaal\nomgekomen tijdens de explosie, maar\njammer genoeg ook|{{count}}|van\nonze mannen volgden hen in de dood.\nEnkele delen van de kasteelmuur zijn\nvolledig vernield.',
  },
  'events.castleCollapse': {
    title: RAMP,
    text: 'Enkele gedeelten van een kasteel\nin|{{county}}|zijn ingestort,\nvanwege een slechte bouw.\nDe verantwoordelijken zullen\ngestraft worden!',
  },
  'events.gunpowderSpoiled': {
    title: RAMP,
    text: 'Na enkele weken met constant\nregen in|{{county}}|, is de helft\nvan het buskruit vernield.\nOm dit te herstellen moeten we\n{{gold}}|goud betalen.',
  },
  'events.treasureFound': {
    title: LEVE,
    text: 'In|{{county}}|hebben we een\nverborgen schat van de\nTurken ontdekt!\n{{gold}}|stukken meer goud\nvloeien nu in onze schatkist!',
  },
  'events.storehouseFound': {
    title: LEVE,
    text: 'We hebben een verborgen\npakhuis van de Turken\nontdekt in|{{county}}|, met|{{count}}\nen graan!',
  },
  'events.cannonsFound': {
    title: LEVE,
    text: 'We hebben|{{count}}\nturkse\nkannonen gevonden,\nverborgen in provincie|{{county}}|!',
  },
  'events.catapultsFound': {
    title: LEVE,
    text: 'We hebben|{{count}}\nturkse\nkatapulten gevonden,\nverborgen in provincie|{{county}}|!',
  },
  'events.spyCaptured': {
    title: LEVE,
    text: 'We hebben een Turkse spion\ngevangen genomen in|{{county}}|. In ruil voor\nzijn leven, hebben we hem\ngedwongen te spioneren\nvoor ons.',
  },
  'events.constructionFinishedEarly': {
    title: 'De bouw is gereed!',
    text: 'De constructie van het\nnieuwe|{{building}}\nin|{{county}}\nis gereed.\nLeve onze bouwvakkers!',
  },
  'events.towerBuilt': {
    title: LEVE,
    text: 'Vanwege de goede planning\nin|{{county}}|, hebben onze\nsoldaten een toren gebouwd,\ndie ons niks zal kosten!',
  },
  'events.farmersHappy': {
    title: 'Goed nieuws!',
    text: 'De boeren in|{{county}}\nvoelen zich veilig in onze\naanwezigheid en ze zullen\nniks doen om ons tegen te\nhouden! Het inkomen van de\nprovincie is toegenomen.',
  },
  'events.defectors': {
    title: LEVE,
    text: '{{count}}|soldaten, voorheen\nonder de vlag van de sultan,\nzijn overgelopen naar onze\nzijde in|{{county}}|!',
  },
  'events.deserting': {
    title: 'Enkele van onze mannen',
    text: 'deserteren! Vanwege gebrek\naan voedsel zijn enkele van\nonze mannen in|{{county}}\ngedeserteerd!',
  },
  'events.scoutsResources': {
    title: VERKENNERS,
    text: 'Onze spionnen in|{{county}}\nzijn succesvol geweest\nin het sturen van\ninformatie over middelen!',
  },
  'events.scoutsArmy': {
    title: VERKENNERS,
    text: 'Onze spionnen in|{{county}}\nzijn succesvol geweest in\nhet sturen van informatie\nover hun leger!',
  },
  'events.scoutsBuildings': {
    title: VERKENNERS,
    text: 'Onze spionnen in|{{county}}\nzijn succesvol geweest in\nhet sturen van informatie\nover hun gebouwen!',
  },
  'events.scoutsMap': {
    title: VERKENNERS,
    text: 'Onze spionnen in|{{county}}\nzijn succesvol geweest in\nhet zenden van een\ngedetallieerde plattegrond\nvan het gebied!',
  },
  'events.buildingCompleted': {
    title: 'De bouw is voltooid!',
    text: 'Het bouwen van|{{building}}\nin|{{county}}\nis succesvol\nbeeindigd.\nHet inkomen van de staat\nis toegenomen.',
  },

  'council.stats.attack': 'Aanval sterkte',
  'council.stats.accuracy': 'Doel nauwkeurigheid',
  'council.stats.defence': 'Verdedigingskracht',
  'council.stats.stamina': 'Uithoudingsvermogen',
  'council.stats.speed': 'Snelheid',
  'council.stats.range': 'Bereik',
  'council.move.scroller': 'Gebruik de rechterbalk om het\nscherm te bewegen',
  'council.move.troops':
    'Selecteer troepen en klik op een\nprovincie om te bewegen of aan te\nvallen',
  'council.build.upgradeStronghold': 'Verbeter vesting',
  'council.build.upgradeFortification': 'Verbeter fort',
  'council.build.towersNoUpgrade': 'Torens kunnen niet verbeterd\nworden',
  'council.build.bridgesNoUpgrade': 'Bruggen kunnen niet verbeterd\nworden',
  'council.build.buildStronghold': 'Bouw vesting',
  'council.build.buildFortification': 'Bouw fort',
  'council.build.buildTower': 'Bouw toren',
  'council.build.buildBridge': 'Bouw brug',
  'council.build.preview': 'Laat een voorbeeld van het gebouw\nzien',
  'council.build.minimap': 'Laat een mini plattegrond van de\nprovincie zien',
  'council.build.repairMode': 'Selecteer de repareer functie',
  'council.build.repairHint':
    'Gebruik de mini plattegrond om het\nrepareren te starten',
  'council.build.upgradeMode': 'Selecteer de verbeter functie',
  'council.build.upgradeHint':
    'Gebruik de mini plattegrond om het\nverbeteren te starten',
  'council.build.buildMode': 'Selecteer de bouw functie',
  'council.build.buildHint':
    'Gebruik de mini plattegrond om het\nbouwen te starten',
  'council.build.costWood': 'Kosten in hout',
  'council.build.clickBuild': 'Klik om te bouwen',
  'council.build.clickRepair': 'Klik om te repareren',
  'council.build.clickUpgrade': 'Klik om te verbeteren',
  'council.info.gold': 'Goud geproduceerd per\nweek in Provincie',
  'council.info.material': 'Materialen geproduceerd\nper week in Provincie',
  'council.info.food': 'Voedingsmiddelen geproduceerd per\nweek in Provincie',
  'council.info.men': 'Mankrachten geproduceerd per week\nin Provincie',
  'council.info.ourTroops': 'Laat al uw troepen in de provincie\nzien',
  'council.info.theirTroops': 'Laat al zijn troepen in de provincie\nzien',
  'council.info.buildings': 'Laat alle gebouwen in de provincie\nzien',
  'council.admin.armament': 'Huidige niveau van bewapening',
  'council.admin.architecture': 'Huidige niveau van architectuur',
  'council.admin.upgradeArmament': 'Verbeter het niveau van de\nbewapening',
  'council.admin.upgradeArchitecture':
    'Verbeter het niveau van de\narchitectuur',
  'council.graph': 'Grafiek met de laatste toenamen',
  'council.patchName': 'Naam van het huidige werkterrein',
  'council.provinceName': 'Naam van de geselecteerde\nprovincie',

  'battle.orders.flee': 'Vluchten in kleine|groepen',
  'battle.orders.leave': 'Verlaten van het|land',
  'battle.orders.manoeuvre': 'Manoeuvreren',
  'battle.helpScreen': 'Klik hier voor het|helpscherm.',
  // The Dutch battle panel has one help tooltip, kept above as the help screen's.
  'battle.quickHelp': null,
};
