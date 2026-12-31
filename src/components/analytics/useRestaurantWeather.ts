import {useQuery} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {restaurantWeather} from '@/lib/weather.functions';
import {restaurantQuery} from '@/lib/data/queries';
import {dateKey} from '@/lib/domain/time';
export function useRestaurantWeather(){const {data:r}=useQuery(restaurantQuery()),fetchWeather=useServerFn(restaurantWeather);return useQuery({queryKey:['restaurant-weather',r?.id,dateKey(new Date())],queryFn:()=>fetchWeather({data:{restaurantId:r?.id??''}}),enabled:!!r&&r.latitude!=null&&r.longitude!=null,staleTime:3600000,retry:false});}
