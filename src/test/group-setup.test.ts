import {describe,it,expect} from 'vitest';
import {groupActive,recognitionLabels,type RestaurantGroup,type GroupGuest} from '@/lib/domain/restaurant-growth';
import {demoRepository as repo} from '@/lib/data/demo-adapter';
const group:RestaurantGroup={id:'g',name:'G',hasBranches:true,belongsToGroup:false,sharing:{notes:false,labels:true,incidents:false}};
const guest:GroupGuest={phone:'+37491111111',name:'Guest',branches:['a','b'].map(restaurantId=>({restaurantId,name:{en:'',am:'',ru:''},visits:1,lastVisit:null,vip:false,notes:[],labels:[],incidents:[]}))};
describe('connected restaurant labels',()=>{
 it('assigns Multi-branch after completed visits at two restaurant branches',()=>expect(recognitionLabels(guest,group)).toEqual(['multi_branch']));
 it('assigns Group guest for a restaurant group',()=>expect(recognitionLabels(guest,{...group,hasBranches:false,belongsToGroup:true})).toEqual(['group_guest']));
 it('supports branches within a group',()=>expect(recognitionLabels(guest,{...group,belongsToGroup:true})).toEqual(['multi_branch','group_guest']));
 it('does not label matching profiles without completed visits at both locations',()=>expect(recognitionLabels({...guest,branches:guest.branches.map((b,i)=>({...b,visits:i}))},group)).toEqual([]));
 it('hides recognition when sharing is off',()=>expect(recognitionLabels(guest,{...group,sharing:{...group.sharing,labels:false}})).toEqual([]));
 it('hides recognition when neither structure option is enabled',()=>{const disabled={...group,hasBranches:false};expect(groupActive(disabled)).toBe(false);expect(recognitionLabels(guest,disabled)).toEqual([]);expect(groupActive(null)).toBe(false);});
});
describe('owner structure setup',()=>{
 it('saves structure and hides all cross-location reads when both options are off, without deleting local guests',async()=>{
  await repo.resetDemo?.();await repo.signIn('lilit@arenihouse.am','demo');const existing=(await repo.getGroup())!,ids=(await repo.listBranches()).map(b=>b.id),local=await repo.listGuests();
  await repo.saveGroupSetup({name:'Areni Group',hasBranches:false,belongsToGroup:true,restaurantIds:ids});expect(await repo.getGroup()).toMatchObject({name:'Areni Group',hasBranches:false,belongsToGroup:true});
  await repo.saveGroupSetup({name:'Areni Group',hasBranches:false,belongsToGroup:false,restaurantIds:ids});expect(await repo.listGroupGuests()).toEqual([]);expect(await repo.listGroupReservations('2000','2100')).toEqual([]);expect((await repo.listGuests()).length).toBe(local.length);
  await repo.saveGroupSetup({name:existing.name,hasBranches:true,belongsToGroup:false,restaurantIds:ids});expect((await repo.listGroupGuests()).length).toBeGreaterThan(0);
 });
 it('rejects linking a restaurant the owner cannot operate',async()=>{await repo.resetDemo?.();await repo.signIn('lilit@arenihouse.am','demo');const ids=(await repo.listBranches()).map(b=>b.id);await expect(repo.saveGroupSetup({name:'Bad',hasBranches:true,belongsToGroup:false,restaurantIds:[...ids,'rest-lavash']})).rejects.toMatchObject({code:'forbidden'});});
 it('does not allow hosts to configure a group',async()=>{await repo.resetDemo?.();await repo.signIn('ani@arenihouse.am','demo');await expect(repo.saveGroupSetup({name:'Bad',hasBranches:true,belongsToGroup:false,restaurantIds:['rest-areni']})).rejects.toMatchObject({code:'forbidden'});});
});
