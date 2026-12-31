import { beforeEach, describe, expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { monthlyForecast, requireTablaAdmin } from "@/lib/domain/hq";
describe("tabla HQ", () => {
  beforeEach(async () => { await repo.resetDemo?.(); await repo.signIn("lilit@arenihouse.am", "demo"); });
  it("restaurant owner sign-in never grants tabla-admin access", async () => {
    const session=await repo.getSession(); expect(session?.role).toBe("owner"); expect(session?.platformAdmin).toBe(false);
    expect(()=>requireTablaAdmin(session)).toThrow();
    for(const operation of [()=>repo.listRestaurants(),()=>repo.listHqUsers(),()=>repo.listHqActivity(),()=>repo.getHqSettings(),()=>repo.getHqBilling(),()=>repo.setRestaurantSuspended("rest-areni",true),()=>repo.updateRestaurant({suspended:true}),()=>repo.saveHqSettings({supportEmail:"",supportPhone:""}),()=>repo.createRestaurant({name:{am:"Test",en:"Test",ru:"Test"},slug:"new-place",email:"",phone:""})]) await expect(operation()).rejects.toThrow("Tabla admin access required");
  });
  it("tabla demo admins can edit restaurants and settings with audit entries", async () => {
    await repo.openDemoHq?.(); const [r]=await repo.listRestaurants(); if(!r) throw new Error("Missing restaurant");
    await repo.updateHqRestaurant(r.id,{name:{am:"Custom",en:"Custom",ru:"Custom"},slug:"custom_restaurant",email:"contact@example.test",phone:""});
    await repo.setRestaurantSuspended(r.id,true);
    await repo.saveHqSettings({supportEmail:"support@example.test",supportPhone:""});
    expect((await repo.listRestaurants())[0]?.slug).toBe("custom_restaurant");
    expect((await repo.listRestaurants())[0]?.suspended).toBe(true);
    expect((await repo.getHqSettings()).supportEmail).toBe("support@example.test");
    expect((await repo.listHqActivity()).map((a)=>a.action)).toEqual(["settings_updated","restaurant_suspended","restaurant_updated"]);
  });
  it("requires sign-in even after a tabla-admin session ends", async()=> { await repo.openDemoHq?.(); await repo.signOut(); await expect(repo.listRestaurants()).rejects.toThrow(); });
  it("normalizes annual revenue forecasts and excludes inactive or unpriced subscriptions",()=>{
    const plans=[{id:"m",name:"Monthly",priceAmd:1000,interval:"month" as const,active:true},{id:"y",name:"Yearly",priceAmd:24000,interval:"year" as const,active:true},{id:"unset",name:"Unset",priceAmd:null,interval:"month" as const,active:true}];
    expect(monthlyForecast({plans,subscriptions:[{restaurantId:"a",planId:"m",status:"active"},{restaurantId:"b",planId:"y",status:"active"},{restaurantId:"c",planId:"unset",status:"active"},{restaurantId:"d",planId:"m",status:"trial"},{restaurantId:"e",planId:"m",status:"paused"},{restaurantId:"f",planId:"m",status:"past_due"}]})).toBe(3000);
  });
});
