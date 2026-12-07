/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Serverless Netlify handler for `/api/weather/*`. Do NOT modify unless explicitly requested.
 */
import { getUnifiedPuntaAltaWeather } from '../../server/weather';

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const force = url.searchParams.get('force') === '1';

  try {
    const report = await getUnifiedPuntaAltaWeather(force);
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
