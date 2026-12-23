import countries from '../../data/countries/countries.json';
import type { CountryTemplate, PopGroupId, SimulationState } from '../../data/schema/data_contract';
import { POP_GROUP_META } from './metadata';

// 单位为万人。三张就业表独立按最大余数配平到就业总数，不能跨表相加。
export interface NationalDemographics {
  total: number;
  adults: number;
  laborForce: number;
  employed: number;
  unemployed: number;
  outsideLaborForce: number;
  sectors: number[]; // 农、工、服
  employmentStatus: number[]; // 雇员、雇主、其他自营、家庭帮工
  occupations: number[]; // ISCO-08: 1–3、4–5、7–8、6+9
}

export interface IndustryResource {
  kind: string;
  product: string;
  role: string;
  importDependence: number;
  bufferMonths: number;
  impact: string;
}

export interface NationalProfile {
  countryName: string;
  demographics: NationalDemographics;
  resources: IndustryResource[];
  wage: number;
  livelihoods: number[];
  groups: { name: string; byClass: string; byOccupation: string; people: number }[];
}

// 群体仅作量级参考。按就业身份分池后，在各池内借用国内相对权重，
// 避免把政治群体权重直接乘成年人口。最小单位为人，余数按小数部分递减分摊。
const pools: PopGroupId[][] = [
  ['top_bureaucrats','senior_officers','white_collar_intelligentsia','hub_industrial_workers',
    'labor_aristocracy','gig_service_migrant_workers','rank_file_soldiers_aux','rural_poor_laborers'],
  ['finance_comprador_capital','domestic_industrial_capital','rural_big_farmers','small_employers','landlords_clergy_clans'],
  ['self_employed','middle_small_farmers'],
];

export function buildNationalProfile(s: SimulationState): NationalProfile {
  const c = (countries as CountryTemplate[]).find(row => row.id === s.countryId)!;
  const d = c.nationalDemographics;
  const [waged, owners, independent, family] = d.employmentStatus;
  const sizes = [waged, owners, independent + family];
  const groups = pools.flatMap((ids, i) => {
    const weight = ids.reduce((n, id) => n + c.initialPop[id].popShare, 0);
    const total = sizes[i] * 10_000;
    const estimates = ids.map(id => {
      const share = total * c.initialPop[id].popShare / weight;
      return { id, people: Math.floor(share), remainder: share % 1 };
    }).sort((a, b) => b.remainder - a.remainder);
    const surplus = total - estimates.reduce((n, g) => n + g.people, 0);
    return estimates.map(({ id, people }, index) => {
      const meta = POP_GROUP_META[id];
      return { name: meta.name, byClass: meta.classCategory, byOccupation: meta.occupationCategory,
        people: people + Number(index < surplus) };
    });
  });
  // 生计关系为本作的个人主业估算：有经营控制的雇员、兼营者单列到混合组。
  const labor = Math.round(waged * 0.96);
  const self = Math.round((independent + family) * 0.9);
  return {
    countryName: c.codeName, demographics: structuredClone(d), resources: structuredClone(c.industryResources),
    wage: c.nationalScale.medianMonthlyIncome, groups,
    livelihoods: [labor, self, owners, d.total - labor - self - owners],
  };
}
