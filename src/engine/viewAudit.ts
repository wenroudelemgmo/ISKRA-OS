import type {ClientViewModel} from '../../data/schema/data_contract';
const meta = /单一事件|已登记故事后续|已核日历|当事方说法|议案与议程|领域来报|已核局势|推演终端|底层态势|暗箱全解密|已触发重大局势与跨期剧情线|MVP|测试|原型|系统提示|游戏系统|系统参数|参数|AI|玩家|游戏提示|油印|发传单|军列/;
const raw = /[%％]|\/\s*100/;
export const forbidden = new RegExp(meta.source+'|'+raw.source);
const census = /^nationalProfile\.(?:wage|demographics\.(?:total|adults|laborForce|employed|unemployed|outsideLaborForce|(?:sectors|employmentStatus|occupations)\.\d+)|resources\.\d+\.(?:importDependence|bufferMonths)|livelihoods\.\d+|groups\.\d+\.people)$/;
const accounts = /^(?:budgetPreview|lastBudgetSummary)\.(?:monthlyCommitments|openingRestricted|principalRepaid|restrictedCash|spendableCash|operatingNet|runwayMonths)$/;
const publicText = /^(?:nationalProfile\.|hardLedger\.ledgerComment$|budgetPreview\.meta\.|orgSummary\.available\.|workforceBreakdown\.)/;
const allowedNumericPath = /^(?:(?:mobileRemaining|eventLockedWorkforce|worklineOverbooked)\.(?:professionalStaff|members|helpers)|workforceBreakdown\.(?:rosterMembers|rosterHelpers|rosterCentral|rosterLocal|availableMembers|availableHelpers|availableCentral|availableLocal|standingMembers|standingHelpers|standingCentral|standingLocal|standingDeployedMembers|standingDeployedHelpers|standingDeployedLocal|eventLockedMembers|eventLockedHelpers|eventLockedCentral|eventLockedLocal|freeCentral|freeLocal|mobileMembers|mobileHelpers)|lastBudgetSummary\.(?:turn|periodDays|openingCash|totalIncome|eventGrants|payableTotal|plannedPayment|unpaidObligations|lostServices|eventAdjustment|closingCash|(?:eventCashLogs|tagCashLogs)\.\d+\.amount)|worklinePreviews\.[a-z_]+\.(?:powerLevel|cadreCount|matchedSpecialtyCount|deployedMembers|deployedHelpers|deployedLocalStaff)|stancePreviews\.[a-z_]+\.intensity|lastTurnSummary\.turn|turn|phase|act|maxRecommendedWorklines|resources\.(?:cadres|members|helpers|funds)|hardLedger\.(?:ourDonorGroups|rivalCentristDonorGroups|ourUndergroundNodes|lostContactCount)|channelFeed\.\d+\.turn|dualDossier\.(?:byClass|byOccupation)\.\d+\.moodLevel|(?:editorialArchive\.\d+|latestEditorial)\.(?:turn|issueNumber|publishedAtHour|verifiedReports)|clock\.(?:elapsedHours|decisionIndex|stageEnteredAtHour|lastStepHours)|orgSummary\.(?:formalMembers|helpers|professionalStaff|branchLeaders|training|centralActive|localActive|trainingBranch|trainingProfessional|cellCapacityMembers|cellSubjectMembers|availablePromotionSeats|vettingCapacityPerPeriod|promotableLeaderPool|secretCoreLinesCovered|secretCoreLinesTotal|available\.(?:professionalStaff|members|helpers))|budgetPreview\.(?:openingCash|restrictedCash|spendableCash|projectedSpendableCash|meta\.(?:periodDays|staffCount|centralCount|localCount|monthlyStipendPerStaff|profTrainees|branchTrainees|obligatoryReliefHeads|upfrontIncome|deferredIncome)|fundingLimits\.(?:armed_expropriation|foreign_covert_aid|crisis_donation|wartime_voucher)|payableTotal|plannedPayment|unpaidObligations|projectedClosingCash|income\.(?:dues|helperDonations|legalBusiness|sympathizers|eventGrants|emergency)|expenses\.(?:professionalStaff|supportedStaff|fieldAllowance|worklineMaterials|infrastructure|relief|emergencyResponses|training|debtService|campaigns|worklines\.[a-z_]+))|standingOrders\.(?:reserveMembers|reserveHelpers|allocations\.[a-z_]+\.(?:members|helpers|localStaff|hours))|climaxView\.round|activeEvents\.\d+\.responseRequirements\.\d+\.(?:estimatedCost|demand\.(?:professionalStaff|members|helpers|durationHours|fixedCost)))$/;

export function auditView(view: ClientViewModel) {
  function visit(node: unknown, path: string) {
    if (typeof node === 'number' && (path.startsWith('ending.') || census.test(path) || accounts.test(path) && path.endsWith('runwayMonths') ? !Number.isFinite(node) : (!accounts.test(path) && !allowedNumericPath.test(path)) || !Number.isSafeInteger(node))) {
      throw new Error('未公开的读数：' + path + ' = ' + node);
    }
    if (typeof node === 'string' && (meta.test(node) || !publicText.test(path) && raw.test(node))) {
      throw new Error('稿件漏校：' + path + ' ' + node);
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) visit(v, path ? path + '.' + k : k);
    }
  }
  visit(view, '');
}
