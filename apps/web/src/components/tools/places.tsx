import { LocationCard } from '@/components/asks/location-card';
import { PlaceMap } from '@/components/maps/place-map';
import { useToolConversation } from '@/lib/chat/tool-history';
import { plural } from '@/lib/format';
import { LocateFixed, MapPin, MapPinned, Route } from 'lucide-react';

import { counted, quoted, text } from './format';
import { listPreview } from './previews';
import type { ToolRenderers, TypedView } from './types';

function around(value: unknown) {
  const near = text(value);

  return near ? ` near ${near}` : '';
}

function AskLocation({ active, callId, details }: TypedView<'location_ask'>) {
  const conversationId = useToolConversation();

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
    title: { done: 'Found the way', running: 'Finding the way' },
    work: 'searching',
  },
  location_ask: {
    icon: LocateFixed,
    inline: (view) => <AskLocation {...view} />,
    title: { done: 'Asked where you are', running: 'Asking where you are' },
    work: 'thinking',
  },
  map_show: {
    icon: MapPinned,
    inline: ({ details }) => details && <PlaceMap places={details.places} />,
    title: {
      done: ({ details }) =>
        details
          ? `Showed ${plural(details.places.length, 'place')} on a map`
          : 'Showing a map',
      running: 'Showing a map',
    },
    work: 'thinking',
  },
  place_search: {
    icon: MapPin,
    preview: ({ details }) =>
      listPreview(
        details?.places.map(({ address, id, name }) => ({
          key: id,
          label: name,
          meta: address,
        }))
      ),
    summary: ({ details }) => counted(details?.count, 'place'),
    title: {
      done: ({ args }) =>
        `Found places${quoted(args.query)}${around(args.near)}`,
      running: ({ args }) =>
        `Finding places${quoted(args.query)}${around(args.near)}`,
    },
    work: 'searching',
  },
} satisfies Partial<ToolRenderers>;
