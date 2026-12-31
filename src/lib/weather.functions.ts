import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {attachStaffSession} from './ai/staff-token';
export const restaurantWeather=createServerFn({method:'POST'}).middleware([attachStaffSession]).inputValidator((data:unknown)=>z.object({restaurantId:z.string()}).parse(data)).handler(async({data})=>{const {weatherForRestaurant}=await import('./weather.server');return weatherForRestaurant(data.restaurantId);});
