/**
 * Automated Weather Module Regression & Contract Guard (`npm run verify:weather`)
 * Runs offline in < 200ms before `vite build` to guarantee unrelated edits never
 * break temperature calibration, severe storm escalation, or server/Netlify routing.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateAlertLevel,
  computeSmnApparentTemp,
  translateMetarWx,
  getWindCardinal
} from '../server/weather.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// 1. Alert level contract assertions (never downgrade real severe events)
{
  const redWind = evaluateAlertLevel({
    temperature: 22,
    apparentTemperature: 21,
    windSpeed: 76,
    windGusts: 105,
    weatherCode: 3,
    precipitation: 0,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 0,
    sigmetSeverity: 'none'
  });
  assert.equal(redWind.level, 'roja', 'Wind gusts >= 100 km/h must trigger Alerta Roja');

  const redHail = evaluateAlertLevel({
    temperature: 24,
    apparentTemperature: 24,
    windSpeed: 35,
    windGusts: 60,
    weatherCode: 99,
    precipitation: 12,
    metarHazards: ['thunderstorm', 'hail'],
    tafHasThunderstormNow: true,
    tafMaxGustKmh: 60,
    sigmetSeverity: 'none'
  });
  assert.equal(redHail.level, 'roja', 'Hail / severe storm must trigger Alerta Roja');

  const orangeSigmet = evaluateAlertLevel({
    temperature: 25,
    apparentTemperature: 25,
    windSpeed: 30,
    windGusts: 48,
    weatherCode: 3,
    precipitation: 5,
    metarHazards: [],
    tafHasThunderstormNow: false,
    tafMaxGustKmh: 48,
    sigmetSeverity: 'convective',
    sigmetText: 'EMBD TS'
  });
  assert.equal(orangeSigmet.level, 'naranja', 'Overlapping convective SIGMET must trigger Alerta Naranja');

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

// 2. METAR wxString & physical calibration assertions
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

// 3. No fake hardcoded 20°C offline fallback & routing encapsulation checks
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
}

console.log('✔ WEATHER_CORE contract verification passed (SMN SAZB + multi-model + routing intact)');
