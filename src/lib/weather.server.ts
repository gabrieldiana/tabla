import {createClient} from '@supabase/supabase-js';
import {getRequestHeader} from '@tanstack/react-start/server';
import type {WeatherDay} from './domain/growth-analytics';
export async function weatherForRestaurant(id:string):Promise<WeatherDay[]> {
 const key=process.env['OPEN_METEO_API_KEY'],url=process.env['SUPABASE_URL']??process.env['VITE_SUPABASE_URL'],publishable=process.env['SUPABASE_PUBLISHABLE_KEY']??process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
 if(!key||!url||!publishable)return [];
 const auth=getRequestHeader('authorization')??'';if(!auth.startsWith('Bearer '))return [];
 const db=createClient(url,publishable,{global:{headers:{Authorization:auth}},auth:{persistSession:false}}),{data:user}=await db.auth.getUser(auth.slice(7));if(!user.user)return [];
 const {data:r}=await db.from('restaurants').select('latitude,longitude,timezone').eq('id',id).maybeSingle();
 if(!r||r.latitude===null||r.longitude===null)return [];
 const endpoint=new URL('https://customer-api.open-meteo.com/v1/forecast');endpoint.search=new URLSearchParams({latitude:String(r.latitude),longitude:String(r.longitude),daily:'precipitation_sum',forecast_days:'14',timezone:String(r.timezone),apikey:key}).toString();
 try {const result=await fetch(endpoint,{signal:AbortSignal.timeout(5000)});if(!result.ok)return [];const value=await result.json() as {daily?:{time?:string[];precipitation_sum?:number[]}};return (value.daily?.time??[]).slice(0,14).map((day,i)=>({day,rainMm:value.daily?.precipitation_sum?.[i]??0}));}catch{return [];}
}
