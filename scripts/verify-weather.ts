/**
 * Automated Weather Module Regression & Contract Guard (`npm run verify:weather`)
 * Runs offline in < 200ms before `vite build` to guarantee unrelated edits never
 * break temperature calibration, SMN SAT alert calibration, exact polygon matching,
 * or server/Netlify routing.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateAlertLevel,
  computeSmnApparentTemp,
  translateMetarWx,
  getWindCardinal,
  isPointNearOrInsidePolygon,
  parseSmnCapXmlAlert,
  parseSmnCapXmlAlerts,
  collectSupersededCapIdentifiers,
  deduplicateSmnCapUrls,
  matchSmnOfficialAlertsForPoint,
  evaluateWindGustAdvisory
} from '../server/weather.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// 1. Alert level contract assertions calibrated to SMN Argentina SAT
{
  const redWind = evaluateAlertLevel({
    temperature: 22,
    apparentTemperature: 21,
    windSpeed: 84,
    windGusts: 112,
    weatherCode: 3,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 0,
    sigmetSeverity: 'none'
  });
  assert.equal(redWind.level, 'roja', 'Wind gusts >= 110 km/h must trigger Alerta Roja');

  const redHail = evaluateAlertLevel({
    temperature: 24,
    apparentTemperature: 24,
    windSpeed: 35,
    windGusts: 72,
    weatherCode: 99,
    precipitation: 22,
    metarHazards: ['thunderstorm', 'hail'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 72,
    sigmetSeverity: 'none'
  });
  assert.equal(redHail.level, 'roja', 'Severe hail storm must trigger Alerta Roja');

  const orangeOfficialSmn = evaluateAlertLevel({
    temperature: 23,
    apparentTemperature: 23,
    windSpeed: 38,
    windGusts: 65,
    weatherCode: 95,
    precipitation: 18,
    metarHazards: ['thunderstorm'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 65,
    sigmetSeverity: 'convective',
    smnOfficialLevel: 'naranja',
    smnOfficialHeadline: 'AVISO NARANJA POR TORMENTAS FUERTES'
  });
  assert.equal(orangeOfficialSmn.level, 'naranja', 'Official SMN Naranja alert must trigger Alerta Naranja');

  const orangeStrongWind = evaluateAlertLevel({
    temperature: 18,
    apparentTemperature: 15,
    windSpeed: 68,
    windGusts: 92,
    weatherCode: 3,
    precipitation: 5,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 92,
    sigmetSeverity: 'none'
  });
  assert.equal(orangeStrongWind.level, 'naranja', 'Observed gusts >= 88 km/h / wind >= 65 km/h must trigger Alerta Naranja');

  // Regression guard for yesterday's false Alerta Naranja:
  // Storm with 60-78 km/h gusts + convective aviation SIGMET is SMN Alerta Amarilla, NEVER Naranja!
  const yellowStormWithConvectiveSigmet = evaluateAlertLevel({
    temperature: 17,
    apparentTemperature: 17,
    windSpeed: 48,
    windGusts: 69,
    weatherCode: 95,
    precipitation: 8,
    metarHazards: ['thunderstorm', 'heavy_rain'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 72,
    sigmetSeverity: 'convective',
    sigmetText: 'EMBD TS'
  });
  assert.equal(
    yellowStormWithConvectiveSigmet.level,
    'amarilla',
    'Moderate/typical storm with 69 km/h gusts & EMBD TS SIGMET must remain Alerta Amarilla (not false Naranja)'
  );

  const yellowActiveStorm = evaluateAlertLevel({
    temperature: 25,
    apparentTemperature: 25,
    windSpeed: 35,
    windGusts: 58,
    weatherCode: 95,
    precipitation: 8,
    metarHazards: ['thunderstorm', 'cumulonimbus'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 58,
    sigmetSeverity: 'none'
  });
  assert.equal(yellowActiveStorm.level, 'amarilla', 'Active storm with rain/gusts must trigger Alerta Amarilla');

  const greenCalmDistantCb = evaluateAlertLevel({
    temperature: 25,
    apparentTemperature: 25,
    windSpeed: 26,
    windGusts: 33,
    weatherCode: 2,
    precipitation: 0,
    metarHazards: ['cumulonimbus'],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 33,
    sigmetSeverity: 'none'
  });
  assert.equal(greenCalmDistantCb.level, 'verde', 'Isolated calm CB with 0mm rain must not false-alarm');

  const greenCalm = evaluateAlertLevel({
    temperature: 22,
    apparentTemperature: 22,
    windSpeed: 14,
    windGusts: 22,
    weatherCode: 1,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 22,
    sigmetSeverity: 'none'
  });
  assert.equal(greenCalm.level, 'verde', 'Calm conditions must stay Alerta Verde');
}

// 2. Exact point-in-polygon tests (no distant 70km false triggers)
{
  const distantWestPolygon = [
    { lat: -40.237, lon: -66.607 },
    { lat: -39.26, lon: -63.12 },
    { lat: -39.315, lon: -63.005 },
    { lat: -35.55, lon: -63.8 },
    { lat: -38.55, lon: -70.55 },
    { lat: -41.017, lon: -70.05 }
  ];
  assert.equal(
    isPointNearOrInsidePolygon(-38.885, -62.0736, distantWestPolygon, 12),
    false,
    'Distant SAEF SIGMET 80km west must NOT falsely match Punta Alta'
  );

  const puntaAltaBox = [
    { lat: -38.75, lon: -62.25 },
    { lat: -38.75, lon: -61.85 },
    { lat: -39.05, lon: -61.85 },
    { lat: -39.05, lon: -62.25 }
  ];
  assert.equal(
    isPointNearOrInsidePolygon(-38.885, -62.0736, puntaAltaBox, 12),
    true,
    'Polygon enclosing Punta Alta must match'
  );
}

// 2b. Official SMN CAP 1.2 XML parser (unprefixed tags, empty <areaDesc>, HTML entities, polygon & daily window matching)
{
  const yellowXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <status>Actual</status><msgType>Update</msgType>
    <info><event>Tormentas</event><severity>Moderate</severity>
      <onset>2026-12-12T15:00:00-03:00</onset><expires>2026-12-12T20:59:59-03:00</expires>
      <headline>Tormentas</headline>
      <description>El &#xE1;rea ser&#xE1; afectada por tormentas fuertes.</description>
      <area><areaDesc></areaDesc><polygon>-38.50,-62.60 -38.50,-61.50 -39.30,-61.50 -39.30,-62.60</polygon></area>
    </info>
  </alert>`;
  const orangeXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <status>Actual</status><msgType>Update</msgType>
    <info><event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-12T21:00:00-03:00</onset><expires>2026-12-13T02:59:59-03:00</expires>
      <headline>Tormentas</headline>
      <description>Tormentas fuertes, algunas severas.</description>
      <area><areaDesc></areaDesc><polygon>-38.50,-62.60 -38.50,-61.50 -39.30,-61.50 -39.30,-62.60</polygon></area>
    </info>
  </alert>`;
  const distantFutureXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <status>Actual</status><msgType>Alert</msgType>
    <info><event>Viento</event><severity>Extreme</severity>
      <onset>2026-12-14T15:00:00-03:00</onset><expires>2026-12-14T21:00:00-03:00</expires>
      <headline>Viento</headline>
      <area><areaDesc></areaDesc><polygon>-38.50,-62.60 -38.50,-61.50 -39.30,-61.50 -39.30,-62.60</polygon></area>
    </info>
  </alert>`;

  const pYellow = parseSmnCapXmlAlert(yellowXml, 'yellow.xml');
  const pOrange = parseSmnCapXmlAlert(orangeXml, 'orange.xml');
  const pFuture = parseSmnCapXmlAlert(distantFutureXml, 'future.xml');
  assert.ok(pYellow && pOrange && pFuture, 'All SMN CAP 1.2 XML alerts must parse');
  assert.equal(pYellow.level, 'amarilla');
  assert.equal(pOrange.level, 'naranja');
  assert.ok(pYellow.description.includes('área será'), 'Numeric XML entities must decode properly');

  const nowMorningMs = Date.parse('2026-12-12T08:55:00-03:00');
  const matchMorning = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [pYellow, pOrange, pFuture],
      rssTextFallbacks: []
    },
    -38.885,
    -62.0736,
    true,
    ['coronel rosales', 'punta alta'],
    nowMorningMs
  );
  assert.equal(matchMorning.matched, true, 'SMN CAP polygon covering Punta Alta today must match');
  assert.equal(matchMorning.level, 'amarilla', 'Morning match must surface earliest active/upcoming phase (Amarilla 15:00), not jump to late-night Naranja');
  assert.ok(matchMorning.upcomingNote?.includes('Naranja'), 'Morning match should note upcoming Naranja transition');

  // Exact regression test: Amarilla active RIGHT NOW (17:30) while Naranja starts at 21:00 must report AMARILLA now
  const nowActiveYellowMs = Date.parse('2026-12-12T17:30:00-03:00');
  const matchActiveYellow = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [pYellow, pOrange, pFuture],
      rssTextFallbacks: []
    },
    -38.885,
    -62.0736,
    true,
    ['coronel rosales', 'punta alta'],
    nowActiveYellowMs
  );
  assert.equal(matchActiveYellow.level, 'amarilla', 'Currently active Amarilla window MUST NOT be overridden by future Naranja window');
  assert.ok(matchActiveYellow.upcomingNote?.includes('21:00'), 'Active Amarilla should mention upcoming Naranja at 21:00');

  // When Naranja IS active right now (22:00), it must report NARANJA
  const nowActiveOrangeMs = Date.parse('2026-12-12T22:00:00-03:00');
  const matchActiveOrange = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [pYellow, pOrange, pFuture],
      rssTextFallbacks: []
    },
    -38.885,
    -62.0736,
    true,
    ['coronel rosales', 'punta alta'],
    nowActiveOrangeMs
  );
  assert.equal(matchActiveOrange.level, 'naranja', 'Active Naranja window at 22:00 must report Naranja');

  // Neighboring district polygon 4 km west (Bahia Blanca border) must NOT bleed onto Punta Alta
  const neighborDistrictOrangeXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <status>Actual</status><msgType>Alert</msgType>
    <info><event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-12T15:00:00-03:00</onset><expires>2026-12-12T23:59:59-03:00</expires>
      <headline>Tormentas</headline>
      <area><areaDesc>Bahia Blanca</areaDesc><polygon>-38.60,-62.60 -38.60,-62.12 -38.95,-62.12 -38.95,-62.60</polygon></area>
    </info>
  </alert>`;
  const pNeighbor = parseSmnCapXmlAlert(neighborDistrictOrangeXml, 'neighbor.xml');
  assert.ok(pNeighbor);
  const noBleedMatch = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [pNeighbor],
      rssTextFallbacks: []
    },
    -38.885,
    -62.0736,
    true,
    ['coronel rosales', 'punta alta'],
    nowActiveYellowMs
  );
  assert.equal(noBleedMatch.matched, false, 'Neighboring partido Naranja polygon 4km west must NOT bleed onto Punta Alta');

  // Official SMN Amarilla must NOT be escalated to Naranja by 84 km/h airport gust
  const smnYellowRespected = evaluateAlertLevel({
    temperature: 23,
    apparentTemperature: 23,
    windSpeed: 48,
    windGusts: 84,
    weatherCode: 95,
    precipitation: 18,
    metarHazards: ['thunderstorm'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 84,
    sigmetSeverity: 'convective',
    smnOfficialLevel: 'amarilla',
    smnOfficialHeadline: 'Tormentas (vigente ahora hasta 20:59 hs)'
  });
  assert.equal(smnYellowRespected.level, 'amarilla', 'Official SMN Amarilla must remain Amarilla even with 84 km/h gusts');

  const outsideMatch = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [pYellow, pOrange],
      rssTextFallbacks: []
    },
    -34.6037,
    -58.3816,
    false,
    ['ciudad autonoma de buenos aires'],
    nowMorningMs
  );
  assert.equal(outsideMatch.matched, false, 'Coordinates outside Punta Alta CAP polygon must not match');

  // 2c. Multi-<info> CAP XML (block 1 = Severe/Naranja for Corrientes, block 2 = Extreme/Roja for Posadas Misiones)
  const multiInfoCapXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-MULTI-2026-001</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <sent>2026-12-14T12:00:00-03:00</sent>
    <info>
      <language>es-AR</language>
      <event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-14T12:00:00-03:00</onset><expires>2026-12-14T18:00:00-03:00</expires>
      <headline>Alerta Naranja por tormentas</headline>
      <area><areaDesc>Corrientes: Ituzaingo</areaDesc><polygon>-27.55,-56.85 -27.55,-56.50 -27.75,-56.50 -27.75,-56.85</polygon></area>
    </info>
    <info>
      <language>es-AR</language>
      <event>Tormentas</event><severity>Extreme</severity>
      <onset>2026-12-14T12:00:00-03:00</onset><expires>2026-12-14T18:00:00-03:00</expires>
      <headline>Alerta Roja por tormentas severas</headline>
      <area><areaDesc>Misiones: Capital - Posadas</areaDesc><polygon>-27.25,-56.05 -27.25,-55.75 -27.50,-55.75 -27.50,-56.05</polygon></area>
    </info>
  </alert>`;
  const multiParsed = parseSmnCapXmlAlerts(multiInfoCapXml, 'multi.xml');
  assert.equal(multiParsed.length, 2, 'Both <info> severity blocks in a CAP XML must be parsed independently');
  const posadasMatch = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: multiParsed,
      rssTextFallbacks: []
    },
    -27.3671,
    -55.8961,
    false,
    ['Posadas', 'Capital'],
    Date.parse('2026-12-14T14:00:00-03:00'),
    ['Misiones']
  );
  assert.equal(posadasMatch.matched, true, 'Posadas must match second <info> block');
  assert.equal(posadasMatch.level, 'roja', 'Posadas inside block 2 MUST be Roja, not downgraded to block 1 Naranja');

  // 2d. Active Roja MUST NOT be superseded by a future-onset Naranja CAP referencing it
  const activeRojaDoc = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-ACTIVE-ROJA-1</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <sent>2026-12-14T12:00:00-03:00</sent>
    <info><event>Tormentas</event><severity>Extreme</severity>
      <onset>2026-12-14T12:00:00-03:00</onset><expires>2026-12-14T18:00:00-03:00</expires>
      <headline>Alerta Roja</headline>
      <area><areaDesc>Misiones: Posadas</areaDesc><polygon>-27.25,-56.05 -27.25,-55.75 -27.50,-55.75 -27.50,-56.05</polygon></area>
    </info>
  </alert>`;
  const futureOrangeUpdateDoc = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-FUTURE-NARANJA-2</identifier>
    <status>Actual</status><msgType>Update</msgType>
    <sent>2026-12-14T14:00:00-03:00</sent>
    <references>smn@smn.gob.ar,SMN-ACTIVE-ROJA-1,2026-12-14T12:00:00-03:00</references>
    <info><event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-14T18:00:00-03:00</onset><expires>2026-12-14T23:59:59-03:00</expires>
      <headline>Alerta Naranja</headline>
      <area><areaDesc>Misiones: Posadas</areaDesc><polygon>-27.25,-56.05 -27.25,-55.75 -27.50,-55.75 -27.50,-56.05</polygon></area>
    </info>
  </alert>`;
  const supersededAt15 = collectSupersededCapIdentifiers(
    [
      { url: 'a.xml', xml: activeRojaDoc },
      { url: 'b.xml', xml: futureOrangeUpdateDoc }
    ],
    Date.parse('2026-12-14T15:00:00-03:00')
  );
  assert.equal(
    supersededAt15.has('SMN-ACTIVE-ROJA-1'),
    false,
    'Future Update starting at 18:00 MUST NOT supersede currently active Roja alert at 15:00'
  );

  // 2e. Today peak level tracking + province guard on ambiguous "Capital" district hint + URL normalization
  const cordobaCapitalXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-CBA-CAP-1</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <info><event>Viento</event><severity>Severe</severity>
      <onset>2026-12-14T12:00:00-03:00</onset><expires>2026-12-14T18:00:00-03:00</expires>
      <headline>Alerta Naranja</headline>
      <area><areaDesc>Córdoba: Capital</areaDesc></area>
    </info>
  </alert>`;
  const pCordobaOnly = parseSmnCapXmlAlerts(cordobaCapitalXml, 'cba.xml');
  const falseCapitalMatch = matchSmnOfficialAlertsForPoint(
    { feedReachable: true, acpGeoItems: [], parsedCaps: pCordobaOnly, rssTextFallbacks: [] },
    -27.3671,
    -55.8961,
    false,
    ['Posadas', 'Capital'],
    Date.parse('2026-12-14T14:00:00-03:00'),
    ['Misiones']
  );
  assert.equal(falseCapitalMatch.matched, false, 'Córdoba: Capital text MUST NOT falsely match Posadas, Misiones');

  const laterRedDoc = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-LATER-ROJA-1</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <sent>2026-12-14T12:00:00-03:00</sent>
    <info><event>Tormentas</event><severity>Extreme</severity>
      <onset>2026-12-14T18:00:00-03:00</onset><expires>2026-12-14T23:59:59-03:00</expires>
      <headline>Alerta Roja</headline>
      <area><areaDesc>Misiones: Posadas</areaDesc><polygon>-27.25,-56.05 -27.25,-55.75 -27.50,-55.75 -27.50,-56.05</polygon></area>
    </info>
  </alert>`;
  const nowOrangeDoc = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-NOW-NARANJA-2</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <sent>2026-12-14T12:00:00-03:00</sent>
    <info><event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-14T12:00:00-03:00</onset><expires>2026-12-14T18:00:00-03:00</expires>
      <headline>Alerta Naranja</headline>
      <area><areaDesc>Misiones: Posadas</areaDesc><polygon>-27.25,-56.05 -27.25,-55.75 -27.50,-55.75 -27.50,-56.05</polygon></area>
    </info>
  </alert>`;

  const nowOrangeLaterRed = matchSmnOfficialAlertsForPoint(
    {
      feedReachable: true,
      acpGeoItems: [],
      parsedCaps: [
        ...parseSmnCapXmlAlerts(laterRedDoc, 'later-red.xml'),
        ...parseSmnCapXmlAlerts(nowOrangeDoc, 'now-orange.xml')
      ],
      rssTextFallbacks: []
    },
    -27.3671,
    -55.8961,
    false,
    ['Posadas', 'Capital'],
    Date.parse('2026-12-14T15:00:00-03:00'),
    ['Misiones']
  );
  assert.equal(nowOrangeLaterRed.level, 'naranja', 'Active-now Naranja stays current level');
  assert.equal(nowOrangeLaterRed.todayPeakLevel, 'roja', 'todayPeakLevel must reflect Roja scheduled later today (SMN Map Hoy)');
  assert.ok(nowOrangeLaterRed.upcomingNote?.includes('Roja'), 'upcomingNote must surface Roja transition');

  const normalizedUrls = deduplicateSmnCapUrls([
    'http://ssl.smn.gob.ar/CAP/file1.xml',
    'https://ssl.smn.gob.ar/CAP/file1.xml',
    'http://forms.smn.gob.ar/oladecalor.xml'
  ]);
  assert.equal(normalizedUrls.length, 2, 'http://ssl.smn.gob.ar must normalize to https:// and forms.smn.gob.ar HTTP XML must be kept');
}

// 3. METAR wxString & physical calibration assertions
{
  const metarTs = translateMetarWx('TS VCSH', [{ cover: 'FEW', type: 'CB' }], 3);
  assert.equal(metarTs.effectiveWmoCode, 95);
  assert.ok(metarTs.hazards.includes('thunderstorm'));
  assert.ok(metarTs.conditionText.toLowerCase().includes('tormenta'));

  const warmDryAt = computeSmnApparentTemp(28, 32, 26);
  assert.ok(warmDryAt >= 26 && warmDryAt <= 28, `Expected warm dry ST 26..28, got ${warmDryAt}`);

  const coldWindAt = computeSmnApparentTemp(5, 60, 30);
  assert.ok(coldWindAt < 5, `Expected wind chill < 5°C, got ${coldWindAt}`);

  assert.ok(getWindCardinal(135).includes('SE'));
}

// 4. No fake hardcoded 20°C offline fallback & routing encapsulation checks
{
  const clientService = fs.readFileSync(path.join(ROOT, 'src/utils/weatherService.ts'), 'utf-8');
  assert.ok(clientService.includes('/api/weather/punta-alta'), 'Client weatherService must call /api/weather/punta-alta');
  assert.ok(!/temperature:\s*20\b/.test(clientService), 'weatherService.ts must never fabricate a fake 20°C fallback');

  const cardFile = fs.readFileSync(path.join(ROOT, 'src/components/WeatherAlertCard.tsx'), 'utf-8');
  assert.ok(!/temperature:\s*20\b/.test(cardFile), 'WeatherAlertCard.tsx must never fabricate a fake 20°C fallback');

  const serverFile = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf-8');
  assert.ok(serverFile.includes("'/api/weather/punta-alta'"), 'server.ts must expose /api/weather/punta-alta');

  const netlifyToml = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf-8');
  const weatherRedirectIdx = netlifyToml.indexOf('/api/weather/*');
  const spaCatchAllIdx = netlifyToml.indexOf('from = "/*"');
  assert.ok(weatherRedirectIdx !== -1 && spaCatchAllIdx !== -1 && weatherRedirectIdx < spaCatchAllIdx, 'netlify.toml must route /api/weather/* before /* SPA fallback');

  const netlifyFn = fs.readFileSync(path.join(ROOT, 'netlify/functions/weather.ts'), 'utf-8');
  assert.ok(netlifyFn.includes('/api/weather/*'), 'Netlify weather function must declare /api/weather/* path');

  const swFile = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf-8');
  assert.ok(swFile.includes("url.pathname.startsWith('/api/weather/')"), 'Service Worker must bypass cache for /api/weather/ live endpoints');
  const travelingGreen = evaluateAlertLevel({
    temperature: 21,
    apparentTemperature: 21,
    windSpeed: 12,
    windGusts: 18,
    weatherCode: 1,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 18,
    sigmetSeverity: 'none',
    locationLabel: 'Villa Carlos Paz, Córdoba',
    regionLabel: 'Villa Carlos Paz, Córdoba',
    isTravelingLocation: true,
    stationCode: 'SACO'
  });
  assert.equal(travelingGreen.level, 'verde');
  assert.ok(
    travelingGreen.detail.includes('Villa Carlos Paz, Córdoba') &&
      !travelingGreen.detail.includes('Punta Alta'),
    'Traveling location weather alert detail must reference traveler city, not Punta Alta'
  );

  // 5. STRICT SMN MAP COLOR LOCK (no local heat/wind overrides when official SMN feed is reachable)
  const smnReachableGreenDespiteHeat = evaluateAlertLevel({
    temperature: 34,
    apparentTemperature: 43,
    windSpeed: 18,
    windGusts: 34,
    weatherCode: 1,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 34,
    sigmetSeverity: 'none',
    smnFeedReachable: true,
    smnOfficialLevel: null,
    locationLabel: 'Santiago del Estero, Santiago del Estero',
    isTravelingLocation: true
  });
  assert.equal(
    smnReachableGreenDespiteHeat.level,
    'verde',
    'STRICT LOCK: When SMN feed is reachable and shows no alert, even 43C ST must stay Alerta Verde'
  );

  const smnReachableGreenDespiteGusts = evaluateAlertLevel({
    temperature: 22,
    apparentTemperature: 22,
    windSpeed: 48,
    windGusts: 74,
    weatherCode: 95,
    precipitation: 12,
    metarHazards: ['thunderstorm'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 74,
    sigmetSeverity: 'convective',
    smnFeedReachable: true,
    smnOfficialLevel: null,
    locationLabel: 'Formosa, Formosa',
    isTravelingLocation: true
  });
  assert.equal(
    smnReachableGreenDespiteGusts.level,
    'verde',
    'STRICT LOCK: When SMN feed is reachable and shows no alert, local gusts/storms must not override SMN map color'
  );

  const smnReachableYellowLocked = evaluateAlertLevel({
    temperature: 24,
    apparentTemperature: 24,
    windSpeed: 72,
    windGusts: 105,
    weatherCode: 95,
    precipitation: 50,
    metarHazards: ['thunderstorm'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 105,
    sigmetSeverity: 'extreme',
    smnFeedReachable: true,
    smnOfficialLevel: 'amarilla',
    smnOfficialHeadline: 'Tormentas (vigencia hoy)',
    locationLabel: 'La Plata, Buenos Aires',
    isTravelingLocation: true
  });
  assert.equal(
    smnReachableYellowLocked.level,
    'amarilla',
    'STRICT LOCK: Official SMN Amarilla must never be escalated when SMN feed is reachable'
  );

  const smnReachableOrangeLocked = evaluateAlertLevel({
    temperature: 27,
    apparentTemperature: 27,
    windSpeed: 28,
    windGusts: 36,
    weatherCode: 2,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 36,
    sigmetSeverity: 'none',
    smnFeedReachable: true,
    smnOfficialLevel: 'naranja',
    smnOfficialHeadline: 'Tormentas (vigencia hoy 15:00 a 02:59 hs)',
    locationLabel: 'Punta Alta',
    isTravelingLocation: false
  });
  assert.equal(
    smnReachableOrangeLocked.level,
    'naranja',
    'STRICT LOCK: Official SMN Naranja must stay exact Naranja'
  );

  const smnReachableRedLocked = evaluateAlertLevel({
    temperature: 22,
    apparentTemperature: 22,
    windSpeed: 20,
    windGusts: 30,
    weatherCode: 3,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 30,
    sigmetSeverity: 'none',
    smnFeedReachable: true,
    smnOfficialLevel: 'roja',
    smnOfficialHeadline: 'Tormentas severas',
    locationLabel: 'Posadas, Misiones',
    isTravelingLocation: true
  });
  assert.equal(
    smnReachableRedLocked.level,
    'roja',
    'STRICT LOCK: Official SMN Roja must stay exact Roja'
  );

  // 6. Advanced nationwide wind-gust threshold (> 60 km/h) runs alongside official SMN map lock
  const gustNormal = evaluateWindGustAdvisory(58, 28, 'Punta Alta');
  assert.equal(gustNormal.active, false, 'Gusts <= 60 km/h must not trigger wind-gust advisory');
  assert.equal(gustNormal.tier, 'normal');

  const gustAviso = evaluateWindGustAdvisory(61, 35, 'Punta Alta');
  assert.equal(gustAviso.active, true, 'Gusts > 60 km/h must trigger wind-gust advisory');
  assert.equal(gustAviso.tier, 'aviso');
  assert.ok(gustAviso.detail.includes('Punta Alta'));

  const gustFuerte = evaluateWindGustAdvisory(82, 48, 'Río Gallegos, Santa Cruz');
  assert.equal(gustFuerte.active, true);
  assert.equal(gustFuerte.tier, 'fuerte');
  assert.ok(gustFuerte.detail.includes('Río Gallegos'));

  const gustExtremo = evaluateWindGustAdvisory(105, 65, 'Comodoro Rivadavia, Chubut');
  assert.equal(gustExtremo.active, true);
  assert.equal(gustExtremo.tier, 'extremo');

  // 7. Nationwide SMN polygon & cross-province regression guards
  // 7a. "CORRIENTES: ... San Luis del Palmar" MUST NEVER match San Luis Capital (1000km away!)
  const acpCorrientes = {
    title: 'Aviso Meteorológico a muy Corto Plazo N° 5265 del 22-12-2026 a las 10:19 HOA.',
    desc: 'AVISO A CORTO PLAZO por ocurrencia de TORMENTAS SEVERAS. CORRIENTES: Concepcion - San Luis del Palmar - Santo Tome.',
    issuedMs: Date.parse('2026-12-22T10:19:00-03:00'),
    coords: [
      { lat: -28.95, lon: -57.10 },
      { lat: -28.05, lon: -58.57 },
      { lat: -27.49, lon: -57.96 },
      { lat: -28.26, lon: -56.12 }
    ]
  };
  const sanLuisNoFalseMatch = matchSmnOfficialAlertsForPoint(
    { feedReachable: true, acpGeoItems: [acpCorrientes], parsedCaps: [], rssTextFallbacks: [] },
    -33.3017,
    -66.3378,
    false,
    ['San Luis'],
    Date.parse('2026-12-22T11:30:00-03:00'),
    ['San Luis']
  );
  assert.equal(sanLuisNoFalseMatch.matched, false, 'Corrientes ACP polygon (San Luis del Palmar) MUST NOT match San Luis Capital');

  // Even WITHOUT polygon coordinates, "CORRIENTES: ... San Luis del Palmar" MUST NOT match San Luis Capital
  const sanLuisNoTextBleed = matchSmnOfficialAlertsForPoint(
    { feedReachable: true, acpGeoItems: [{ ...acpCorrientes, coords: [] }], parsedCaps: [], rssTextFallbacks: [] },
    -33.3017,
    -66.3378,
    false,
    ['San Luis'],
    Date.parse('2026-12-22T11:30:00-03:00'),
    ['San Luis']
  );
  assert.equal(sanLuisNoTextBleed.matched, false, 'Corrientes text with San Luis del Palmar MUST NOT match San Luis Capital even without polygon');

  // 7b. ACP GeoRSS > 2.1h old MUST be treated as expired (real SMN validity is 2h)
  const expiredAcp = {
    title: 'Aviso Meteorológico a muy Corto Plazo N° 5000',
    desc: 'TORMENTAS FUERTES',
    issuedMs: Date.parse('2026-12-22T08:00:00-03:00'),
    coords: [
      { lat: -33.0, lon: -66.0 },
      { lat: -33.0, lon: -66.6 },
      { lat: -33.6, lon: -66.6 },
      { lat: -33.6, lon: -66.0 }
    ]
  };
  const expiredAcpMatch = matchSmnOfficialAlertsForPoint(
    { feedReachable: true, acpGeoItems: [expiredAcp], parsedCaps: [], rssTextFallbacks: [] },
    -33.3017,
    -66.3378,
    false,
    ['San Luis'],
    Date.parse('2026-12-22T10:30:00-03:00'),
    ['San Luis']
  );
  assert.equal(expiredAcpMatch.matched, false, 'ACP GeoRSS older than 2.1h must expire and not trigger alert');

  // 7c. CAP XML with polygons MUST NOT match via areaDesc text when coordinates are outside the polygon
  const capPolyOnlyXml = `<?xml version="1.0"?>
  <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>SMN-POLY-LOCK-1</identifier>
    <status>Actual</status><msgType>Alert</msgType>
    <info><event>Tormentas</event><severity>Severe</severity>
      <onset>2026-12-22T10:00:00-03:00</onset><expires>2026-12-22T18:00:00-03:00</expires>
      <headline>Tormentas</headline>
      <area><areaDesc>Santa Fe: La Capital</areaDesc><polygon>-31.24,-63.35 -30.86,-63.49 -30.01,-59.71 -30.79,-59.75</polygon></area>
    </info>
  </alert>`;
  const capPolyOnlyMatch = matchSmnOfficialAlertsForPoint(
    { feedReachable: true, acpGeoItems: [], parsedCaps: parseSmnCapXmlAlerts(capPolyOnlyXml, 'poly.xml'), rssTextFallbacks: [] },
    -31.6107,
    -60.6973,
    false,
    ['Santa Fe', 'La Capital'],
    Date.parse('2026-12-22T11:30:00-03:00'),
    ['Santa Fe']
  );
  assert.equal(capPolyOnlyMatch.matched, false, 'CAP area with polygon MUST NOT override a polygon miss via areaDesc text');

  // 7d. SMN avisocortoplazo CAP +3h UTC-labeled-as-ART bug correction
  const acpUtcBugXml = `<?xml version="1.0"?>
  <cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
    <cap:identifier>urn:oid:2.49.0.1.32.0.2026.12.22.12.54.00</cap:identifier>
    <cap:sent>2026-12-22T12:54:00-03:00</cap:sent>
    <cap:status>Actual</cap:status><cap:msgType>Alert</cap:msgType>
    <cap:info><cap:event>TORMENTAS FUERTES</cap:event><cap:severity>Severe</cap:severity>
      <cap:expires>2026-12-22T14:54:00-03:00</cap:expires>
      <cap:headline>AVISO NARANJA POR TORMENTAS FUERTES</cap:headline>
      <cap:area><cap:areaDesc>Santa Fe</cap:areaDesc><cap:polygon>-31.0,-62.8 -30.7,-63.0 -30.4,-62.2 -30.8,-61.7</cap:polygon></cap:area>
    </cap:info>
  </cap:alert>`;
  const parsedAcpBug = parseSmnCapXmlAlert(
    acpUtcBugXml,
    'https://ssl.smn.gob.ar/feeds/CAP/avisocortoplazo/2026_12_22_1254_cap_es.xml'
  );
  assert.ok(parsedAcpBug, 'avisocortoplazo CAP XML must parse');
  assert.equal(
    parsedAcpBug.expiresMs,
    Date.parse('2026-12-22T14:54:00Z'),
    'avisocortoplazo CAP XML with UTC clock stamped as -03:00 must expire at real UTC time (11:54 ART, not 14:54 ART)'
  );

  // 7e. forms.smn.gob.ar/feeds/CAP/* rewrites to fast ssl.smn.gob.ar mirror & deduplicates
  const rewrittenHeatUrls = deduplicateSmnCapUrls([
    'http://forms.smn.gob.ar/feeds/CAP/oladecalor/87162_cap_es.xml',
    'https://ssl.smn.gob.ar/feeds/CAP/oladecalor/87162_cap_es.xml'
  ]);
  assert.equal(rewrittenHeatUrls.length, 1, 'forms.smn.gob.ar/feeds/CAP/ must rewrite to ssl.smn.gob.ar and deduplicate');
  assert.equal(rewrittenHeatUrls[0], 'https://ssl.smn.gob.ar/feeds/CAP/oladecalor/87162_cap_es.xml');
}

console.log('✔ WEATHER_CORE contract verification passed (STRICT SMN MAP LOCK + >60km/h gusts + CAP/ACP + Nationwide Traveler + routing intact)');
