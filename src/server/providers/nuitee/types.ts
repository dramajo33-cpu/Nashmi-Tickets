import type {ProviderUpdates} from "@/server/booking/provider-update-model";
import type {FlightFinancials} from "@/server/booking/refund-financials";
import type {Money} from "@/server/pricing/money";
import type {SearchInput} from "./validation";
export type Segment={origin:string;destination:string;departure:string;arrival:string;carrier:string;flight:string;direction:string;minutes:number;segmentKey?:string};
export type HotelPolicy={tag:string;rules:{cancelTime:string;amount:number;currency:string}[]};
export type OfferSummary={kind:"flights"|"hotels";title:string;subtitle:string;price:Money;date:string;endDate?:string;refundable:boolean|null;passportRequired?:boolean;segments?:Segment[];minutes?:number;stops?:number;board?:string;hotelId?:string;image?:string;hotelImages?:string[];hotelAddress?:string;hotelAmenities?:string[];hotelCity?:string;stayRooms?:number;stayGuests?:number;stars?:number;rating?:number;policy?:HotelPolicy[];fees?:{amount:number;currency:string;included:boolean;description:string}[];baggage?:BaggageAllowance[];addedSeats?:{name:string;quantity:number;passengerIndex:number}[];addedBaggage?:{name:string;quantity:number;passengerIndex:number}[];commission?:Money;financials?:FlightFinancials;providerUpdates?:ProviderUpdates};
export type Offer={token:string;summary:OfferSummary};
export type StoredOffer={providerOfferId:string;summary:OfferSummary;input:SearchInput;owner:string;expires:number;markup:number};

export type BaggageAllowance={type:string;pieces?:number;weight?:number;passengerType?:string;segmentKeys?:string[]};

