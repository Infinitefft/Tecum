export interface MapPlace {
  id: string;
  city: string;
  destination: string;
}

export interface MapRoute {
  start: { city: string; destination: string };
  mode: 'driving';
}

interface MapNodeBase {
  id: string;
  type: 'map';
  label: string;
}

export type MapNode = MapNodeBase & (
  | { places: MapPlace[]; bind?: string; route?: MapRoute; city?: never; destination?: never }
  | { city: string; destination: string; places?: never; bind?: never; route?: never }
);
