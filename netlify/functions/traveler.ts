import {
  TravelerCategory,
  fetchTravelerOverviewServer,
  queryTravelerNearby,
  resolveTravelerPlace,
  searchTravelerPlace
} from '../../server/traveler';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith('/reverse')) {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return jsonResponse({ success: false, error: 'Coordenadas inválidas.' }, 400);
    }
    const place = await resolveTravelerPlace(lat, lng);
    return jsonResponse({ success: Boolean(place), place });
  }

  if (path.endsWith('/place')) {
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
    if (q.length < 2) {
      return jsonResponse({ success: false, error: 'Ingresá una localidad válida.' }, 400);
    }
    const payload = await searchTravelerPlace(q);
    return jsonResponse(payload);
  }

  if (path.endsWith('/nearby')) {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    const category = String(url.searchParams.get('category') || 'hospital').trim() as TravelerCategory;
    const allowedCats = new Set(['hospital', 'pharmacy', 'police', 'fuel']);
    if (!allowedCats.has(category) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return jsonResponse({ success: false, error: 'Parámetros de búsqueda inválidos.' }, 400);
    }
    const items = await queryTravelerNearby(category, lat, lng);
    return jsonResponse({ success: true, items });
  }

  if (path.endsWith('/overview')) {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return jsonResponse({ success: false, error: 'Coordenadas inválidas.' }, 400);
    }
    const payload = await fetchTravelerOverviewServer(lat, lng);
    return jsonResponse(payload);
  }

  return jsonResponse({ success: false, error: 'Ruta de Modo Viajero no encontrada.' }, 404);
};

export const config = {
  path: '/api/traveler/*'
};
