import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useRouter} from '@tanstack/react-router';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {repo} from '@/lib/data';
import {useWrite,restaurantQuery} from '@/lib/data/queries';
import {useI18n} from '@/lib/i18n';
export function BranchSwitcher(){const {tr,pick}=useI18n(),router=useRouter(),qc=useQueryClient(),{data:branches=[]}=useQuery({queryKey:['branches'],queryFn:()=>repo().listBranches()}),{data:r}=useQuery(restaurantQuery());const change=useWrite((id:string)=>repo().switchBranch(id));if(branches.length<2)return null;return <Select value={r?.id??''} disabled={change.isPending} onValueChange={id=>change.mutate(id,{onSuccess:async s=>{qc.clear();qc.setQueryData(['session'],s);await router.invalidate();}})}><SelectTrigger className="h-8 max-w-40 text-xs" aria-label={tr('Switch branch','Փոխել մասնաճյուղը','Переключить филиал')}><SelectValue/></SelectTrigger><SelectContent>{branches.map(b=><SelectItem key={b.id} value={b.id}>{pick(b.name)}</SelectItem>)}</SelectContent></Select>;}
