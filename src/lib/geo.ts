import type { Polygon } from '../types';

/** Placeholder footprint: a square of `side` metres centred on the point (used when no OSM footprint is known). */
export function squareAround(lat: number, lng: number, side = 36): Polygon {
  const dLat = side / 2 / 111320, dLng = side / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    type: 'Polygon',
    coordinates: [[[lng - dLng, lat - dLat], [lng + dLng, lat - dLat], [lng + dLng, lat + dLat], [lng - dLng, lat + dLat], [lng - dLng, lat - dLat]]],
  };
}
