import { LocationCard } from '@/components/asks/location-card';
import { PlaceMap } from '@/components/maps/place-map';
import { ToolConversation } from '@/lib/chat/tool-history';
import { plural } from '@/lib/format';
import { LocateFixed, MapPin, MapPinned, Route } from 'lucide-react';
import { useContext } from 'react';

import { counted, quoted, text } from './format';
import { PreviewList } from './previews';
import { type ToolRenderers, type TypedView } from './types';

function around(value: unknown) {
  const near = text(value);

  return near ? ` near ${near}` : '';
}

function AskLocation({ active, callId, details }: TypedView<'location_ask'>) {
  const conversationId = useContext(ToolConversation);

  if (conversationId === undefined) {
    return null;
  }

  return (
    <LocationCard
      active={active}
      answer={details?.place?.address ?? details?.answer}
      callId={callId}
      conversationId={conversationId}
    />
  );
}

export const placeRenderers = {
  directions: {
    icon: Route,
    inline: ({ details }) =>
      details && <PlaceMap places={details.places} route={details} />,
    title: ({ active }) => (active ? 'Finding the way' : 'Found the way'),
  },
  location_ask: {
    icon: LocateFixed,
    inline: (view) => <AskLocation {...view} />,
    title: ({ active }) =>
      active ? 'Asking where you are' : 'Asked where you are',
  },
  map_show: {
    icon: MapPinned,
    inline: ({ details }) => details && <PlaceMap places={details.places} />,
    title: ({ active, details }) =>
      active || !details
        ? 'Showing a map'
        : `Showed ${plural(details.places.length, 'place')} on a map`,
  },
  place_search: {
    icon: MapPin,
    preview: ({ details }) =>
      details && details.places.length > 0 ? (
        <PreviewList
          items={details.places.map(({ address, id, name }) => ({
            key: id,
            label: name,
            meta: address,
          }))}
        />
      ) : undefined,
    summary: ({ details }) => counted(details?.count, 'place'),
    title: ({ active, args }) =>
      `${active ? 'Finding places' : 'Found places'}${quoted(args.query)}${around(args.near)}`,
  },
} satisfies Partial<ToolRenderers>;
