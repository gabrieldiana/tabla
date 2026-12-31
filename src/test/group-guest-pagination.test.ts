import {describe,it,expect} from 'vitest';
import {groupGuestPage} from '@/components/groups/guest-pagination';
describe('group guest pagination',()=>{
 const guests=Array.from({length:12},(_,i)=>i+1);
 it('shows only the first five guests',()=>{expect(groupGuestPage(guests).items).toEqual([1,2,3,4,5]);});
 it('pages through the rest without duplicates',()=>{expect(groupGuestPage(guests,2).items).toEqual([6,7,8,9,10]);expect(groupGuestPage(guests,3).items).toEqual([11,12]);});
 it('clamps a page after search narrows the results',()=>{expect(groupGuestPage([7],3)).toMatchObject({page:1,pages:1,items:[7],total:1});});
 it('handles no matching guests',()=>{expect(groupGuestPage([],4)).toMatchObject({items:[],page:1,start:0,end:0});});
});
