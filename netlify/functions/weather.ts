/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Serverless Netlify handler for `/api/weather/*`. Do NOT modify unless explicitly requested.
 */
import { getUnifiedPuntaAltaWeather, getUnifiedWeatherReport } from '../../server/weather';

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const forceRefresh = url.searchParams.get('force') === '1';
  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');
  const lat = rawLat !== null ? Number(rawLat) : NaN;
  const lon = rawLon !== null ? Number(rawLon) : NaN;
  const hasCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180;

  const cleanStr = (v: string | null) =>
    v ? v.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 80) : undefined;

  try {
    const report = hasCoords
      ? await getUnifiedWeatherReport({
          lat,
          lon,
          label: cleanStr(url.searchParams.get('label')),
          locality: cleanStr(url.searchParams.get('locality')),
          province: cleanStr(url.searchParams.get('province')),
          forceRefresh
        })
      : await getUnifiedPuntaAltaWeather(forceRefresh);

    return new Response(JSON.stringify({ success: true, report }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  } catch {
    return new Response(
      JSON.stringify({ success: false, error: 'Error consultando telemetría meteorológica.' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }
    );
  }
};

export const config = {
  path: '/api/weather/*'
};
