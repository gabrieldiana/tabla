import {useSuspenseQuery} from '@tanstack/react-query';
import {ReviewAnalytics} from '@/components/reviews/ReviewAnalytics';
import {reviewsQuery,floorQuery,restaurantQuery} from '@/lib/data/queries';
import {restaurantParts} from '@/lib/domain/restaurant-time';
import type {Reservation} from '@/lib/domain/types';
export function ReviewInsights({from,to,visits}:{from:string;to:string;visits:Reservation[]}) {
 const {data:reviews}=useSuspenseQuery(reviewsQuery()),{data:floor}=useSuspenseQuery(floorQuery()),{data:r}=useSuspenseQuery(restaurantQuery());
 return <ReviewAnalytics reviews={reviews.filter(review=>{const day=restaurantParts(review.createdAt,r.timezone).day;return day>=from&&day<to;})} visits={visits} floor={floor} timezone={r.timezone}/>;
}
