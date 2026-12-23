import editorial from '../../data/events/semantic_review.json';
import claims from '../../data/events/current_claims.json';
import type {SimulationState} from '../../data/schema/data_contract';
export const WORLD_BANDS={middle:30,elevated:55,high:75} as const;
export function worldTier(v:number){return v<WORLD_BANDS.middle?'低位':v<WORLD_BANDS.elevated?'中等':v<WORLD_BANDS.high?'较高':'高位'}
const byId:Record<string,Record<string,number>>=claims;
type Ed={scope:string,other?:(string|number)[][]};
const entries:Record<string,Ed>=editorial.cards;
export function dispatchScope(id:string){return entries[id]?.scope??'单一事件'}
export function currentClaimsHold(s:SimulationState,id:string){
  for(const [key,op,bound] of entries[id]?.other??[]){
    const value=Reflect.get(s.p2,String(key));if(typeof value!=='number'||typeof bound!=='number'|| !(op==='=='?value===bound:op==='<='?value<=bound:false))return false;
  }
  return Object.entries(byId[id]??{}).every(([key,min])=>{const n=Reflect.get(s.p1,key);return typeof n==='number' && n>=min});
}
