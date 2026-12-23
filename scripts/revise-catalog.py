"""Replay the v10 spreadsheet edits on the pinned v9 CSV (idempotent). Run compile-events afterwards."""
from pathlib import Path
import csv,io,json,re
ROOT=Path(__file__).resolve().parents[1]
p=ROOT/'data/events/events_master.csv'
raw=p.read_bytes(); sep='\r\n' if b'\r\n' in raw else '\n'
rr=list(csv.reader(io.StringIO(raw.decode('utf-8-sig'),newline='')));h=rr[0]
# These are game-state prerequisites, NOT real-world planning estimates.
groups={
'legalPresence>=25':'P1_RICH_BEQUEST P5_PARL_01 P5_PARL_07 P5_PARL_09',
'fiscalDeficit>=30':'P5_PARL_03 P5_PARL_10 P5_PARL_14',
'inflationRate>=30':'P5_PARL_05',
'parliamentaryArenaHeat>=30':'P5_PARL_11 P5_PARL_15',
'surveillanceHeat>=30':'P5_CRACK_01 P5_CRACK_11 V9_A12_18',
'fiscalDeficit>=40':'P5_CRACK_03',
'peripheralCoverage>=30':'P5_POLICY_01 P5_POLICY_04 P5_POLICY_05 M2_16_CONGRESS_DEBATE_FLOW',
'fatigue>=30':'V9_A12_13',
'leakBetrayalRisk>=30':'P5_POLICY_02',
'cityMaintenance<=60':'P2_RELAXATION_GRAIN P2_11_SPRING_TRACTORS M2_01_CLOUD_LICENSE_KILL M2_05_DELIVERY_COOP M2_06_MEDICAL_PATENT_BREAK M2_07_LUXURY_HOUSING_CONVERT P4_17 P4U_14 P5_POLICY_09 P6_P2_01 P6_P2_09 P6_P2_13 P6_P2_19 V9_P2_06 V9_P2_13',
'cadreCorruption>=30':'P2_CADRE_PRIVILEGE P2_17_HOUSING_ALLOCATION M2_04_OPEN_LEDGER_APP M2_09_CADRE_DATA_PRIVILEGE P4_20 P4U_12 P5_POLICY_08 P6_P2_05',
'specialistSabotageRisk>=30':'P2_05_BANK_COLD_KEYS P2_14_CREDENTIAL_SNOBBERY V9_P2_01',
'specialistUsability<=65':'P5_POLICY_07 M2_10_TECH_DIASPORA_RETURN',
'oldRemnantCounterattack>=30':'P2_08_LIBERAL_OPEN_LETTER P2_09_ROGUE_MILITIA P2_13_ASSET_STRIPPING P2_15_SMENOVEKH_ADVISORS P4_18 P4U_15 P6_P2_16 P6_P2_20',
'postWinRelaxation>=30':'P2_07_SATURDAY_LABOR P5_POLICY_10',
'newLaborDiscipline<=70':'M2_03_DISPATCH_ABOLITION P6_P2_22 P6_P2_23',
'cityMaintenance<=70':'P4U_17 P6_P2_21',
}
schedule={ 'EV_'+i:k for k,ids in groups.items() for i in ids.split()}
# Observable CURRENT premises. A price proposal, an individual insolvency or an
# asset price is deliberately not treated as a national inflation crisis.
hard={}
def declare(metric,floor,ids):
 for i in ids.split(): hard.setdefault('EV_'+i,{})[metric]=floor
declare('inflationRate',75,'P5_PARL_12 V9_A3_02')
declare('inflationRate',55,'P1_PSEUDO_PARLIAMENT M05_SHORT_VIDEO_OPIATE C2_20_SAN_HEAT_TO_SHELLS P4_05 M4_19 M4_23 P5_PARL_04 P5_POLICY_03 P6_P1_22 V9_A2_09')
declare('inflationRate',30,'P1_FATIGUE_DESPAIR C_WEL_GUILD_FREEZE M4_32 V9_A2_13 C2_15_REN_VOICE_ROOM_BAN')
declare('economicCrisis',55,'P5_PARL_18')
declare('debtStress',55,'P1_PSEUDO_PARLIAMENT V9_A12_05')
declare('capitalFlight',55,'V9_A2_07 V9_A3_02')
declare('spontaneity',55,'P5_PARL_12')
declare('spontaneity',55,'C_FIN_WAREHOUSE_IDENTITY C_WEL_GUILD_FREEZE V9_A3_01 V9_A3_10')
declare('debtStress',55,'C2_01_MID_WATER_PRIVATIZE V9_A2_07')
declare('debtStress',30,'P6_P1_08 P4_13')
declare('capitalFlight',30,'P4_13')
declare('fiscalDeficit',30,'P5_PARL_10')
tiers={('EV_P5_PARL_20','C'):'public_forum',('EV_P5_PARL_25','B'):'public_forum',('EV_P6_P2_24','A'):'public_forum',('EV_P2_17_HOUSING_ALLOCATION','A'):'public_forum',('EV_P2_17_HOUSING_ALLOCATION','D'):'public_forum'}
# Distinguish filing a request, running one service site, hosting concurrent sites, and citywide delivery.
for tier, opts in {
 'micro':'U07_SLUM_DEMOLITION:B C2_01_MID_WATER_PRIVATIZE:C P4_01:D P6_P1_20:D',
 'political_small':'C2_11_WEL_POWER_SPECULATE:C M2_12_OFFSHORE_LEAK_FALLOUT:C P5_PARL_09:D P6_P1_06:B P6_P1_13:B',
 'technical':'C_FIN_TECH_HEARING:D M2_09_CADRE_DATA_PRIVILEGE:D M4_29:D C4_04:D P5_PARL_11:B',
 'community_service':'M4_21:D M4_34:D P6_P1_29:D P4_14:D M4_04:D',
 'public_forum':'C2_07_FIN_INSURANCE_DENY:D P5_PARL_06:A P6_P2_06:C P2_11_SPRING_TRACTORS:D',
 'city_service':'M2_19_COMMUNE_CHARTER_VOTE:B C4_11:B P4U_17:D P6_P2_04:B V9_P2_12:C'
}.items():
 for opt in opts.split():
  event,choice=opt.split(':'); tiers['EV_'+event,choice]=tier
review=json.loads((ROOT/'data/events/semantic_review.json').read_text())
for event,meta in review['cards'].items():
 for key,v in meta['extraP1'].items():hard.setdefault(event,{})[key]=max(v,hard.get(event,{}).get(key,0))
for path,item in review['options'].items():
 if item['tier']:tiers[tuple(path.rsplit('.',1))]=item['tier']
for r in rr[1:]:
 i,choice=r[h.index('event_id')],r[h.index('choice_id')]
 ix=h.index('triggers'); ts=r[ix].split(';')
 if all(x.startswith('turn') for x in ts):
  flags=[f for f in r[h.index('require_flags')].split(';') if f and not f.startswith('!')]
  ts.append('story.'+flags[0]+'>=1' if flags else schedule[i])
 for key,val in hard.get(i,{}).items():
  ts=[x for x in ts if not re.fullmatch(key+r'>=\d+(\.\d+)?',x) or float(x.split('>=')[1])>val]
  if not any(re.fullmatch(key+r'>=\d+(\.\d+)?',x) and float(x.split('>=')[1])>=val for x in ts): ts.append(f'{key}>={val}')
 meta=review['cards'][i];rw=meta['rewrite']
 if 'title' in rw:r[h.index('title')]=rw['title']
 if 'summaryNew' in rw:r[h.index('summary')]=rw['summaryNew']
 if 'summaryOne' in rw:r[h.index('summary')]=r[h.index('summary')].replace(*rw['summaryOne'])
 for metric,op,value in meta.get('other',[]):
  ts=[x for x in ts if not re.match(re.escape(metric)+r'(?:[<>=])',x)] + [f'{metric}{op}{value}']
 r[ix]=';'.join(ts)
 if (i,choice) in tiers:r[h.index('demand_tier')]=tiers[i,choice]
s=io.StringIO(newline=''); csv.writer(s,lineterminator=sep).writerows(rr);p.write_bytes(s.getvalue().encode('utf-8-sig'))
(ROOT/'data/events/current_claims.json').write_text(json.dumps(hard,ensure_ascii=False,indent=2)+'\n')
