import { Ambulance, Apple, ArrowLeftRight, ArrowUpDown, Banknote, BedDouble, Blinds, CalendarCheck, CarFront, Coffee, ConciergeBell, DoorOpen, Hospital, Leaf, LogOut, Milk, PackageCheck, Pill, QrCode, Ruler, Shirt, ShoppingBag, ShoppingBasket, Signpost, Smartphone, Soup, Tag, Ticket, TicketCheck, TicketsPlane, Toilet, TrainFront, TrainTrack, TramFront, UserRound, Utensils, Wallet, Waves } from 'lucide-react';
import type { AnyIcon } from '../components/Icon';

/**
 * How a scene looks on a phone: drawings, the heading it belongs to and where its picture is empty.
 * Nothing here is content. Words, readings, phrases and their groups always come from the scene's own data;
 * a scene or a sign that is missing from these tables still works, with a neutral drawing.
 */
export interface SceneLook {
  icon: AnyIcon;
  /** Key of the topic shown above the title, from the approved interface texts. */
  place: string;
  /** The side of the picture without drawing, where the title goes. Left in all pictures so far. */
  clear?: 'left' | 'right';
  /** The colour of that picture's paper, for the veil under the title. */
  paper?: string;
  /** What must stay in view when a wide screen cuts the picture (object-position). */
  keep?: string;
}

const LOOKS: Record<string, SceneLook> = {
  'scene-airport': { icon: 'plane', place: 'airport', paper: '#f4ebe3', keep: '50% 100%' },
  'scene-rail': { icon: TrainFront, place: 'rail' },
  'scene-metro': { icon: TramFront, place: 'rail' },
  'scene-hotel': { icon: BedDouble, place: 'hotel', paper: '#f6f1eb', keep: '50% 60%' },
  'scene-food': { icon: Utensils, place: 'food', paper: '#f0e5d6', keep: '50% 90%' },
  'scene-market': { icon: ShoppingBasket, place: 'food' },
  'scene-care': { icon: Pill, place: 'health' },
  'scene-shopping': { icon: ShoppingBag, place: 'shops' },
  'scene-ride': { icon: CarFront, place: 'street' },
  'scene-tour': { icon: 'temple', place: 'heritage' },
  'scene-pay': { icon: QrCode, place: 'shops' },
  'scene-public': { icon: Signpost, place: 'street' },
  'scene-spa': { icon: Waves, place: 'health' },
  'scene-tea': { icon: Coffee, place: 'food', paper: '#f3eae1', keep: '50% 100%' },
  'scene-return': { icon: 'case', place: 'airport' },
};
export const lookOf = (sceneId: string): SceneLook => LOOKS[sceneId] ?? { icon: Signpost, place: 'travel' };

const SIGNS: Record<string, AnyIcon> = {
  W0268: 'passport', W0270: 'gate', W0272: 'customs', W0275: 'case',
  W0320: 'pin', W0330: TicketCheck, W0333: TrainTrack, W0334: TrainFront,
  W0319: TramFront, W0342: ArrowLeftRight, W0304: LogOut,
  W0445: ConciergeBell, W0467: Blinds, W0428: ArrowUpDown,
  W0510: 'book', W0571: Soup, W0513: Utensils,
  W0542: Apple, W0560: Milk, W0674: Banknote,
  W0627: Pill, W0758: Hospital, W0761: Ambulance,
  W0654: Shirt, W0633: Tag, W0653: Ruler,
  W0369: UserRound, W0382: 'map', W0383: 'pin',
  W0872: Ticket, W0873: CalendarCheck, W0874: DoorOpen,
  W0687: Wallet, W0689: Smartphone, W0690: QrCode,
  W0429: Toilet, W0430: Toilet, W0307: DoorOpen,
  W0793: Waves, W0797: Shirt, W0799: DoorOpen,
  W0609: Leaf, W0612: Coffee, W0613: Coffee,
  W0278: PackageCheck, W0265: TicketsPlane, W0276: 'case',
};
export const signIcon = (id: string): AnyIcon => SIGNS[id] ?? Signpost;
