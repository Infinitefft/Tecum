export interface MapPlace {
  id: string;
  city: string;
  destination: string;
}

interface MapNodeBase {
  id: string;
  type: 'map';
  label: string;
}

export type MapNode = MapNodeBase & (
  | { places: MapPlace[]; bind?: string; city?: never; destination?: never }
  | { city: string; destination: string; places?: never; bind?: never }
);
