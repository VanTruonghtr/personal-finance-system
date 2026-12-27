package personalfinance.service;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.stereotype.Service;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Category;
import personalfinance.entity.RecurringTransaction;
import personalfinance.entity.Transaction;
import personalfinance.entity.Wallet;

import java.text.Normalizer;
import java.text.NumberFormat;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class CashflowProtectionService {

    private static final DateTimeFormatter YM_FMT = DateTimeFormatter.ofPattern("yyyy-MM");
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    private static final List<String> DISCRETIONARY_HINTS = List.of(
            "giai tri", "mua sam", "ca phe", "cafe", "tra sua", "an uong", "chi tieu khac", "du lich", "khac"
    );

    private static final List<String> FIXED_ESSENTIAL_HINTS = List.of(
            "nha o", "hoa don", "thue tro", "tien nha", "dien nuoc", "hoc phi", "bao hiem", "tra gop"
    );

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CategoryVarianceItem {
        private Long categoryId;
        private String categoryName;
        private String icon;
        private String color;
        private double currentSpent;
        private double avg3MonthSpent;
        private double p25Floor;
        private double deltaAmount;
        private int deltaPct;
        private int shareOfExpensePct;
        private double cvElasticity;
        private String classification; // FIXED | FLEXIBLE
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RootCauseDiagnostic {
        private double weekdayAvgSpend;
        private double weekendAvgSpend;
        private double weekendMultiplier;
        private int smallRepeatTxCount;
        private double smallRepeatTxTotal;
        private int outlierTxCount;
        private double outlierTxTotal;
        private String topOutlierLabel;
        private double variableDailyRate;
        private double fixedMonthSpent;
        private List<CategoryVarianceItem> categoryVariances;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ProtectionAction {
        private String code;
        private String priority; // URGENT | HIGH | MEDIUM
        private String horizon;  // CURRENT_MONTH | FUTURE
        private String title;
        private String detail;
        private double impactAmount;
        private String categoryName;

        // Quantitative & execution metadata
        private String formulaNote;
        private int feasibilityScore; // 0..100
        private boolean executable;
        private Long targetCategoryId;
        private Long sourceCategoryId;
        private String sourceCategoryName;
        private Double suggestedDailyCap;
        private Double suggestedCategoryLimit;
        private Double reallocationAmount;
        private Double projectedExpenseAfter;
        private Double projectedOverrunAfter;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SuggestedCategoryLimit {
        private Long categoryId;
        private String categoryName;
        private String color;
        private String icon;
        private double currentLimit;
        private double currentSpent;
        private double avg3MonthSpent;
        private double suggestedLimit;
        private double deltaLimit;
        private String actionType; // RAISE_REALISTIC | TRIM_TO_OFFSET | KEEP_WITH_GUARD | INIT_SMART_LIMIT
        private String reason;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CashflowProtectionPlan {
        private String month;
        private String riskLevel; // EXCEEDED | AT_RISK | SAFE | NO_BUDGET
        private String summary;

        private double effectiveBudget;
        private double monthSpent;
        private double overrunAmount;
        private double projectedMonthExpense;
        private double projectedOverrun;

        private int daysElapsed;
        private int daysInMonth;
        private int daysRemaining;

        private double upcomingRecurringInMonth;
        private double currentDailyRunRate;
        private double protectedSafeDaily;
        private double dailyCutNeeded;

        private double nextMonthFixedRecurring;
        private double nextMonthRecommendedBudget;
        private double emergencyBufferAmount;
        private double avgMonthlyIncome;

        private RootCauseDiagnostic diagnostics;
        private List<String> exceededCategories;
        private List<String> atRiskCategories;
        private List<ProtectionAction> currentMonthActions;
        private List<ProtectionAction> futureActions;
        private List<SuggestedCategoryLimit> nextMonthSuggestedBudgets;
    }

    public boolean isFixedEssentialCategory(String name) {
        if (name == null) return false;
        String norm = normalizeAscii(name);
        for (String h : FIXED_ESSENTIAL_HINTS) {
            if (norm.contains(h)) return true;
        }
        return false;
    }

    public CashflowProtectionPlan buildProtectionPlan(
            YearMonth targetYm,
            LocalDate referenceToday,
            List<Wallet> wallets,
            List<Transaction> allTx,
            List<Category> categories,
            List<RecurringTransaction> recurrings,
            double userMonthlyBudgetLimit
    ) {
        if (targetYm == null) targetYm = YearMonth.now(PersonalFinanceBackendApplication.VN_ZONE);
        if (referenceToday == null) referenceToday = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        if (wallets == null) wallets = List.of();
        if (allTx == null) allTx = List.of();
        if (categories == null) categories = List.of();
        if (recurrings == null) recurrings = List.of();

        String targetYmStr = targetYm.format(YM_FMT);
        YearMonth currentRealYm = YearMonth.from(referenceToday);
        int daysInMonth = targetYm.lengthOfMonth();
        int daysElapsed;
        int daysRemaining;
        if (targetYm.isBefore(currentRealYm)) {
            daysElapsed = daysInMonth;
            daysRemaining = 0;
        } else if (targetYm.isAfter(currentRealYm)) {
            daysElapsed = 1;
            daysRemaining = daysInMonth;
        } else {
            daysElapsed = Math.max(1, referenceToday.getDayOfMonth());
            daysRemaining = Math.max(1, daysInMonth - daysElapsed + 1);
        }
        double timeElapsedPct = (daysElapsed * 100.0) / daysInMonth;

        Set<YearMonth> prev3Months = Set.of(targetYm.minusMonths(1), targetYm.minusMonths(2), targetYm.minusMonths(3));
        Set<YearMonth> prev6Months = new HashSet<>();
        for (int i = 1; i <= 6; i++) prev6Months.add(targetYm.minusMonths(i));
        Set<YearMonth> activePrevMonths = new HashSet<>();

        double monthExpense = 0.0;
        double monthFixedExpense = 0.0;
        double monthIncome = 0.0;
        double prev3IncomeSum = 0.0;
        Map<Long, Double> monthCatIdExpense = new HashMap<>();
        Map<Long, Double> prev3CatIdExpense = new HashMap<>();
        Map<Long, Map<YearMonth, Double>> hist6CatMonthly = new HashMap<>();
        Map<String, Double> monthCatNameExpense = new HashMap<>();
        Map<LocalDate, Double> variableDailyMap = new HashMap<>();
        List<Transaction> monthVariableTxs = new ArrayList<>();

        int smallRepeatCount = 0;
        double smallRepeatTotal = 0.0;

        for (Transaction tx : allTx) {
            if (tx == null || tx.getTransactionDate() == null || tx.getAmount() == null) continue;
            YearMonth ym = YearMonth.from(tx.getTransactionDate());
            double amt = tx.getAmount();
            boolean isExp = "EXPENSE".equalsIgnoreCase(tx.getType());
            boolean isInc = "INCOME".equalsIgnoreCase(tx.getType());
            String catName = tx.getCategory() != null && tx.getCategory().getName() != null
                    ? tx.getCategory().getName()
                    : "Khác";
            Long catId = tx.getCategory() != null ? tx.getCategory().getId() : null;

            if (ym.equals(targetYm)) {
                if (isInc) monthIncome += amt;
                if (isExp) {
                    monthExpense += amt;
                    if (catId != null) monthCatIdExpense.merge(catId, amt, Double::sum);
                    monthCatNameExpense.merge(catName, amt, Double::sum);

                    if (isFixedEssentialCategory(catName)) {
                        monthFixedExpense += amt;
                    } else {
                        monthVariableTxs.add(tx);
                        LocalDate d = tx.getTransactionDate().toLocalDate();
                        variableDailyMap.merge(d, amt, Double::sum);
                        if (amt > 0 && amt <= 100_000) {
                            smallRepeatCount++;
                            smallRepeatTotal += amt;
                        }
                    }
                }
            } else {
                if (prev3Months.contains(ym)) {
                    activePrevMonths.add(ym);
                    if (isInc) prev3IncomeSum += amt;
                    if (isExp && catId != null) {
                        prev3CatIdExpense.merge(catId, amt, Double::sum);
                    }
                }
                if (prev6Months.contains(ym) && isExp && catId != null) {
                    hist6CatMonthly.computeIfAbsent(catId, k -> new HashMap<>()).merge(ym, amt, Double::sum);
                }
            }
        }

        int activeHistCount = Math.max(1, activePrevMonths.size());
        double avgMonthlyIncome = activePrevMonths.isEmpty() ? monthIncome : (prev3IncomeSum / activeHistCount);

        // Statistical Diagnostics: Weekday vs Weekend variable spend & Outliers (mean + 1.5 * std)
        LocalDate endCheckDay = targetYm.isBefore(currentRealYm)
                ? targetYm.atEndOfMonth()
                : (targetYm.equals(currentRealYm) ? referenceToday : targetYm.atDay(1));
        double weekdaySum = 0.0;
        int weekdayCnt = 0;
        double weekendSum = 0.0;
        int weekendCnt = 0;
        int remainingWeekends = 0;

        for (int d = 1; d <= daysInMonth; d++) {
            LocalDate date = targetYm.atDay(d);
            DayOfWeek dow = date.getDayOfWeek();
            boolean isWknd = (dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY);
            if (!date.isAfter(endCheckDay)) {
                double dayVal = variableDailyMap.getOrDefault(date, 0.0);
                if (isWknd) {
                    weekendSum += dayVal;
                    weekendCnt++;
                } else {
                    weekdaySum += dayVal;
                    weekdayCnt++;
                }
            } else if (isWknd) {
                remainingWeekends++;
            }
        }
        if (targetYm.equals(currentRealYm)) {
            DayOfWeek todayDow = referenceToday.getDayOfWeek();
            if (todayDow == DayOfWeek.SATURDAY || todayDow == DayOfWeek.SUNDAY) {
                remainingWeekends++;
            }
        }
        double weekdayAvg = weekdayCnt > 0 ? weekdaySum / weekdayCnt : 0.0;
        double weekendAvg = weekendCnt > 0 ? weekendSum / weekendCnt : 0.0;
        double weekendMultiplier = weekdayAvg > 0 ? Math.round((weekendAvg / weekdayAvg) * 100.0) / 100.0 : 1.0;

        int outlierCnt = 0;
        double outlierSum = 0.0;
        Transaction topOutlier = null;
        if (monthVariableTxs.size() >= 4) {
            double meanTx = monthVariableTxs.stream().mapToDouble(Transaction::getAmount).average().orElse(0.0);
            double varianceTx = monthVariableTxs.stream()
                    .mapToDouble(t -> Math.pow(t.getAmount() - meanTx, 2))
                    .average().orElse(0.0);
            double stdTx = Math.sqrt(varianceTx);
            double threshold = meanTx + 1.5 * stdTx;
            for (Transaction t : monthVariableTxs) {
                if (t.getAmount() > threshold && t.getAmount() >= 300_000) {
                    outlierCnt++;
                    outlierSum += t.getAmount();
                    if (topOutlier == null || t.getAmount() > topOutlier.getAmount()) {
                        topOutlier = t;
                    }
                }
            }
        }
        String topOutlierLabel = topOutlier != null
                ? ((topOutlier.getDescription() != null && !topOutlier.getDescription().isBlank()
                ? topOutlier.getDescription().trim()
                : (topOutlier.getCategory() != null ? topOutlier.getCategory().getName() : "Khoản chi lớn"))
                + " (" + formatVND(topOutlier.getAmount()) + ")")
                : null;

        // Per-category CV (std/mean) elasticity & P25 historical floor
        Map<Long, Double> catCvMap = new HashMap<>();
        Map<Long, Double> catP25Map = new HashMap<>();
        List<CategoryVarianceItem> varianceItems = new ArrayList<>();
        List<Category> allExpenseCategories = new ArrayList<>();

        for (Category c : categories) {
            if (c == null || !"EXPENSE".equalsIgnoreCase(c.getType())) continue;
            allExpenseCategories.add(c);
            Long cid = c.getId();
            double curSpent = cid != null ? monthCatIdExpense.getOrDefault(cid, 0.0) : 0.0;
            double avg3 = cid != null ? (prev3CatIdExpense.getOrDefault(cid, 0.0) / activeHistCount) : 0.0;
            List<Double> samples = cid != null && hist6CatMonthly.containsKey(cid)
                    ? new ArrayList<>(hist6CatMonthly.get(cid).values())
                    : new ArrayList<>();

            double cv = computeCv(samples, isFixedEssentialCategory(c.getName()), isDiscretionary(c.getName()));
            double p25 = computePercentile25(samples, avg3, curSpent);
            if (cid != null) {
                catCvMap.put(cid, cv);
                catP25Map.put(cid, p25);
            }

            if (curSpent > 0 || avg3 > 0) {
                double delta = curSpent - avg3;
                int deltaPct = avg3 > 0 ? (int) Math.round((delta / avg3) * 100.0) : (curSpent > 0 ? 100 : 0);
                int sharePct = monthExpense > 0 ? (int) Math.round((curSpent / monthExpense) * 100.0) : 0;
                boolean fixed = isFixedEssentialCategory(c.getName()) || cv < 0.18;
                varianceItems.add(CategoryVarianceItem.builder()
                        .categoryId(cid)
                        .categoryName(c.getName())
                        .icon(c.getIcon())
                        .color(c.getColor())
                        .currentSpent(Math.round(curSpent))
                        .avg3MonthSpent(Math.round(avg3))
                        .p25Floor(Math.round(p25))
                        .deltaAmount(Math.round(delta))
                        .deltaPct(deltaPct)
                        .shareOfExpensePct(sharePct)
                        .cvElasticity(Math.round(cv * 100.0) / 100.0)
                        .classification(fixed ? "FIXED" : "FLEXIBLE")
                        .build());
            }
        }
        varianceItems.sort((a, b) -> Double.compare(b.getCurrentSpent(), a.getCurrentSpent()));
        List<CategoryVarianceItem> topVariances = varianceItems.size() > 5
                ? new ArrayList<>(varianceItems.subList(0, 5))
                : varianceItems;

        double variableMonthSpent = Math.max(0.0, monthExpense - monthFixedExpense);
        double variableDailyRate = variableMonthSpent / daysElapsed;

        RootCauseDiagnostic diagnostics = RootCauseDiagnostic.builder()
                .weekdayAvgSpend(Math.round(weekdayAvg))
                .weekendAvgSpend(Math.round(weekendAvg))
                .weekendMultiplier(weekendMultiplier)
                .smallRepeatTxCount(smallRepeatCount)
                .smallRepeatTxTotal(Math.round(smallRepeatTotal))
                .outlierTxCount(outlierCnt)
                .outlierTxTotal(Math.round(outlierSum))
                .topOutlierLabel(topOutlierLabel)
                .variableDailyRate(Math.round(variableDailyRate))
                .fixedMonthSpent(Math.round(monthFixedExpense))
                .categoryVariances(topVariances)
                .build();

        double upcomingRecurringInMonth = 0.0;
        double nextMonthFixedRecurring = 0.0;
        YearMonth nextYm = targetYm.plusMonths(1);
        for (RecurringTransaction r : recurrings) {
            if (r == null || !Boolean.TRUE.equals(r.getActive())) continue;
            if (!"EXPENSE".equalsIgnoreCase(r.getType()) || r.getAmount() == null) continue;
            double amt = r.getAmount();
            LocalDate due = r.getNextDueDate();
            if (!targetYm.isBefore(currentRealYm) && due != null && YearMonth.from(due).equals(targetYm)) {
                if (!targetYm.equals(currentRealYm) || !due.isBefore(referenceToday)) {
                    upcomingRecurringInMonth += amt;
                }
            }
            String freq = r.getFrequency() != null ? r.getFrequency().trim().toUpperCase(Locale.ROOT) : "MONTHLY";
            if ("DAILY".equals(freq)) {
                nextMonthFixedRecurring += amt * nextYm.lengthOfMonth();
            } else if ("WEEKLY".equals(freq)) {
                nextMonthFixedRecurring += amt * 4.0;
            } else if ("MONTHLY".equals(freq) || (due != null && YearMonth.from(due).equals(nextYm))) {
                nextMonthFixedRecurring += amt;
            }
        }

        double sumCategoryBudgets = 0.0;
        double budgetedSpent = 0.0;
        List<Category> expenseCatsWithBudget = new ArrayList<>();
        List<Category> exceededCatObjs = new ArrayList<>();
        List<Category> atRiskCatObjs = new ArrayList<>();
        List<Category> surplusCatObjs = new ArrayList<>();
        List<String> exceededCategories = new ArrayList<>();
        List<String> atRiskCategories = new ArrayList<>();

        for (Category c : allExpenseCategories) {
            double limit = c.getBudgetLimit() != null ? c.getBudgetLimit() : 0.0;
            if (limit <= 0) continue;

            expenseCatsWithBudget.add(c);
            double spent = monthCatIdExpense.getOrDefault(c.getId(), 0.0);
            sumCategoryBudgets += limit;
            budgetedSpent += spent;

            double usedPct = (spent * 100.0) / limit;
            if (spent > limit) {
                exceededCatObjs.add(c);
                exceededCategories.add(c.getName());
            } else if (usedPct > timeElapsedPct + 15.0 || usedPct >= 85.0) {
                atRiskCatObjs.add(c);
                atRiskCategories.add(c.getName());
            } else if (usedPct < 80.0 && (limit - spent) > 0) {
                surplusCatObjs.add(c);
            }
        }

        double effectiveBudget = userMonthlyBudgetLimit > 0 ? userMonthlyBudgetLimit : sumCategoryBudgets;
        double effectiveSpent = userMonthlyBudgetLimit > 0 ? monthExpense : budgetedSpent;

        double dailyRunRate = monthExpense / daysElapsed;
        int remainingFutureDays = Math.max(0, daysInMonth - daysElapsed);
        // Separate fixed already-paid rent from remaining variable projection when fixed bills were paid upfront
        double projectedRemainingVariable = variableMonthSpent > 0 && monthFixedExpense > 0
                ? variableDailyRate * remainingFutureDays
                : dailyRunRate * remainingFutureDays;
        double projectedMonthExpense = upcomingRecurringInMonth > 0
                ? monthExpense + projectedRemainingVariable + upcomingRecurringInMonth
                : (monthFixedExpense > 0 ? monthExpense + projectedRemainingVariable : dailyRunRate * daysInMonth);

        double discretionaryRemaining = Math.max(0.0, effectiveBudget - effectiveSpent - upcomingRecurringInMonth);
        double protectedSafeDaily = daysRemaining > 0 ? Math.floor(discretionaryRemaining / daysRemaining) : 0.0;
        double overrunAmount = effectiveBudget > 0 ? Math.max(0.0, effectiveSpent - effectiveBudget) : 0.0;
        double projectedOverrun = effectiveBudget > 0 ? Math.max(0.0, projectedMonthExpense - effectiveBudget) : 0.0;
        double baselineComparisonDaily = variableMonthSpent > 0 && monthFixedExpense > 0 ? variableDailyRate : dailyRunRate;
        double dailyCutNeeded = (daysRemaining > 0 && effectiveBudget > 0)
                ? Math.max(0.0, baselineComparisonDaily - protectedSafeDaily)
                : 0.0;

        String riskLevel;
        if (effectiveBudget <= 0 && expenseCatsWithBudget.isEmpty()) {
            riskLevel = "NO_BUDGET";
        } else if (overrunAmount > 0 || !exceededCategories.isEmpty()) {
            riskLevel = "EXCEEDED";
        } else if (projectedOverrun > 0 || !atRiskCategories.isEmpty()) {
            riskLevel = "AT_RISK";
        } else {
            riskLevel = "SAFE";
        }

        Wallet bufferWallet = wallets.stream()
                .filter(w -> w != null && "ACTIVE".equalsIgnoreCase(w.getStatus()))
                .max(Comparator.comparingDouble(w -> w.getBalance() != null ? w.getBalance() : 0.0))
                .orElse(null);

        List<ProtectionAction> currentMonthActions = new ArrayList<>();
        List<ProtectionAction> futureActions = new ArrayList<>();
        List<SuggestedCategoryLimit> nextMonthSuggestedBudgets = new ArrayList<>();

        // Historical P25 daily variable floor for feasibility calculation
        double sumP25MonthlyVariable = allExpenseCategories.stream()
                .filter(c -> !isFixedEssentialCategory(c.getName()) && c.getId() != null)
                .mapToDouble(c -> catP25Map.getOrDefault(c.getId(), 0.0))
                .sum();
        double historicalDailyFloor = sumP25MonthlyVariable > 0
                ? (sumP25MonthlyVariable / daysInMonth)
                : Math.max(120_000.0, baselineComparisonDaily * 0.45);

        if ("EXCEEDED".equals(riskLevel) || "AT_RISK".equals(riskLevel)) {
            int remDaysSafe = Math.max(1, daysRemaining);
            if (overrunAmount > 0) {
                // Already over budget: calculate minimum realistic survival daily cap from P25 historical floor
                double survivalDailyCap = roundTo10k(Math.max(120_000.0, Math.min(baselineComparisonDaily * 0.55, historicalDailyFloor * 0.95)));
                double savedVsTrajectory = Math.max(0.0, roundTo10k((baselineComparisonDaily - survivalDailyCap) * remDaysSafe));
                double projAfter = Math.max(monthExpense, monthExpense + survivalDailyCap * remainingFutureDays + upcomingRecurringInMonth);
                double overrunAfter = effectiveBudget > 0 ? Math.max(0.0, projAfter - effectiveBudget) : 0.0;
                int feas = computeFeasibility(survivalDailyCap, historicalDailyFloor, baselineComparisonDaily);

                String bufferNote = bufferWallet != null
                        ? " Vùng đệm thanh khoản: " + bufferWallet.getName() + " (" + formatVND(bufferWallet.getBalance() != null ? bufferWallet.getBalance() : 0.0) + ")."
                        : "";
                currentMonthActions.add(ProtectionAction.builder()
                        .code("CAP_DAILY_SPEND")
                        .priority("URGENT")
                        .horizon("CURRENT_MONTH")
                        .title("Khóa trần chi biến đổi ≤ " + formatVND(survivalDailyCap) + "/ngày trong " + remDaysSafe + " ngày tới")
                        .detail("Tháng " + formatMonthVN(targetYmStr) + " đã vượt hạn mức " + formatVND(overrunAmount)
                                + " (nhịp chi biến đổi hiện tại " + formatVND(baselineComparisonDaily) + "/ngày). "
                                + "Đưa nhịp chi về ngưỡng sàn sinh hoạt P25 (" + formatVND(survivalDailyCap) + "/ngày) giúp hãm thêm "
                                + formatVND(savedVsTrajectory) + " thâm hụt cuối tháng." + bufferNote)
                        .formulaNote("Trần = Sàn sinh hoạt P25 lịch sử (" + formatVND(historicalDailyFloor) + "/ngày) • Cắt -"
                                + Math.round((1.0 - survivalDailyCap / Math.max(1.0, baselineComparisonDaily)) * 100) + "% nhịp chi biến đổi")
                        .feasibilityScore(feas)
                        .executable(daysRemaining > 0)
                        .suggestedDailyCap(survivalDailyCap)
                        .impactAmount(savedVsTrajectory > 0 ? savedVsTrajectory : roundTo10k(overrunAmount))
                        .projectedExpenseAfter((double) Math.round(projAfter))
                        .projectedOverrunAfter((double) Math.round(overrunAfter))
                        .build());
            } else if (projectedOverrun > 0 && daysRemaining > 0) {
                double safeCap = roundTo10k(Math.max(50_000.0, protectedSafeDaily));
                double savedVsTrajectory = roundTo10k(Math.max(projectedOverrun, (baselineComparisonDaily - safeCap) * daysRemaining));
                double projAfter = monthExpense + safeCap * remainingFutureDays + upcomingRecurringInMonth;
                int feas = computeFeasibility(safeCap, historicalDailyFloor, baselineComparisonDaily);

                currentMonthActions.add(ProtectionAction.builder()
                        .code("CAP_DAILY_SPEND")
                        .priority("HIGH")
                        .horizon("CURRENT_MONTH")
                        .title("Hạ trần chi mỗi ngày xuống " + formatVND(safeCap))
                        .detail("Với nhịp chi biến đổi " + formatVND(baselineComparisonDaily) + "/ngày, dự phóng cuối tháng sẽ vượt "
                                + formatVND(projectedOverrun) + ". Giữ trần " + formatVND(safeCap)
                                + "/ngày trong " + daysRemaining + " ngày còn lại để đưa mức vượt dự kiến về 0 ₫.")
                        .formulaNote("Trần = (Ngân sách còn lại " + formatVND(discretionaryRemaining) + ") / " + daysRemaining + " ngày")
                        .feasibilityScore(feas)
                        .executable(true)
                        .suggestedDailyCap(safeCap)
                        .impactAmount(savedVsTrajectory)
                        .projectedExpenseAfter((double) Math.round(projAfter))
                        .projectedOverrunAfter(0.0)
                        .build());
            }

            // Internal category reallocation (budget-neutral transfer from surplus to exceeded/at-risk)
            if (!surplusCatObjs.isEmpty() && (!exceededCatObjs.isEmpty() || !atRiskCatObjs.isEmpty())) {
                Category targetCat = !exceededCatObjs.isEmpty() ? exceededCatObjs.get(0) : atRiskCatObjs.get(0);
                double targetSpent = monthCatIdExpense.getOrDefault(targetCat.getId(), 0.0);
                double targetLimit = targetCat.getBudgetLimit() != null ? targetCat.getBudgetLimit() : 0.0;
                double deficit = Math.max(targetSpent - targetLimit, 0.0);
                if (deficit <= 0) {
                    deficit = Math.max(0.0, (targetSpent / Math.max(1.0, timeElapsedPct) * 100.0) - targetLimit);
                }

                Category sourceCat = pickBestReallocationSource(surplusCatObjs, monthCatIdExpense);
                if (sourceCat != null && deficit > 0) {
                    double srcLimit = sourceCat.getBudgetLimit() != null ? sourceCat.getBudgetLimit() : 0.0;
                    double srcSpent = monthCatIdExpense.getOrDefault(sourceCat.getId(), 0.0);
                    double srcSurplus = Math.max(0.0, srcLimit - srcSpent);
                    double srcCv = catCvMap.getOrDefault(sourceCat.getId(), 0.35);
                    double safeShare = Math.min(0.70, Math.max(0.40, 0.35 + srcCv * 0.5));
                    double shift = roundTo10k(Math.min(deficit, srcSurplus * safeShare));
                    if (shift >= 10_000) {
                        currentMonthActions.add(ProtectionAction.builder()
                                .code("REALLOCATE_BUDGET")
                                .priority("HIGH")
                                .horizon("CURRENT_MONTH")
                                .title("Bù trừ nội bộ " + formatVND(shift) + " từ \"" + sourceCat.getName() + "\" sang \"" + targetCat.getName() + "\"")
                                .detail("Điều chuyển " + formatVND(shift) + " từ phần hạn mức dư (" + formatVND(srcSurplus)
                                        + ") của \"" + sourceCat.getName() + "\" sang \"" + targetCat.getName()
                                        + "\" để hấp thụ khoản vượt mà vẫn giữ tổng ngân sách tháng không đổi.")
                                .formulaNote("Bù trừ = min(Thiếu hụt " + formatVND(deficit) + ", Dư khả dụng × " + Math.round(safeShare * 100) + "% theo hệ số co giãn CV=" + String.format(Locale.US, "%.2f", srcCv) + ")")
                                .feasibilityScore(92)
                                .executable(sourceCat.getId() != null && targetCat.getId() != null)
                                .targetCategoryId(targetCat.getId())
                                .sourceCategoryId(sourceCat.getId())
                                .sourceCategoryName(sourceCat.getName())
                                .reallocationAmount(shift)
                                .suggestedCategoryLimit(targetLimit + shift)
                                .impactAmount(shift)
                                .categoryName(targetCat.getName())
                                .projectedExpenseAfter((double) Math.round(projectedMonthExpense))
                                .projectedOverrunAfter((double) Math.round(Math.max(0.0, projectedOverrun - shift)))
                                .build());
                    }
                }
            }

            // Constrained Deficit Allocation on Top Flexible Category (replaces arbitrary hardcoded 20%)
            Category topFlexCat = pickTopFlexibleOverspendCategory(allExpenseCategories, monthCatIdExpense, catCvMap);
            if (topFlexCat != null && topFlexCat.getId() != null) {
                double catSpent = monthCatIdExpense.getOrDefault(topFlexCat.getId(), 0.0);
                if (catSpent > 0) {
                    double cv = catCvMap.getOrDefault(topFlexCat.getId(), 0.40);
                    double p25Cat = catP25Map.getOrDefault(topFlexCat.getId(), catSpent * 0.6);
                    double catDaily = catSpent / daysElapsed;
                    double catRemProjected = catDaily * Math.max(1, remainingFutureDays);
                    double targetDeficit = Math.max(overrunAmount, projectedOverrun);
                    // Share of deficit proportional to category's CV-weighted flexible spend
                    double totalFlexWeighted = allExpenseCategories.stream()
                            .filter(c -> !isFixedEssentialCategory(c.getName()) && c.getId() != null)
                            .mapToDouble(c -> monthCatIdExpense.getOrDefault(c.getId(), 0.0) * Math.max(0.15, catCvMap.getOrDefault(c.getId(), 0.35)))
                            .sum();
                    double weight = totalFlexWeighted > 0
                            ? (catSpent * Math.max(0.15, cv)) / totalFlexWeighted
                            : 0.50;
                    double desiredCut = targetDeficit > 0 ? targetDeficit * Math.min(0.75, Math.max(0.25, weight)) : catRemProjected * 0.30;
                    double maxFeasibleCut = Math.max(catSpent * 0.12, catRemProjected * 0.55);
                    double optimalCut = roundTo10k(Math.min(Math.max(50_000.0, desiredCut), Math.max(50_000.0, maxFeasibleCut)));
                    int cutPctOfRem = catRemProjected > 0
                            ? (int) Math.min(65, Math.max(12, Math.round((optimalCut / catRemProjected) * 100.0)))
                            : 25;
                    double newCatDailyCap = daysRemaining > 0
                            ? roundTo10k(Math.max(30_000.0, (Math.max(0.0, catRemProjected - optimalCut)) / daysRemaining))
                            : 0.0;
                    double newCatMonthCap = roundTo50k(Math.max(catSpent + newCatDailyCap * remainingFutureDays, p25Cat));
                    int feas = computeFeasibility(newCatDailyCap, (p25Cat / daysInMonth) * 0.85, catDaily);

                    currentMonthActions.add(ProtectionAction.builder()
                            .code("CATEGORY_CAP")
                            .priority("HIGH")
                            .horizon("CURRENT_MONTH")
                            .title("Khóa trần nhóm \"" + topFlexCat.getName() + "\" ≤ " + formatVND(newCatDailyCap) + "/ngày (giảm " + cutPctOfRem + "% phần còn lại)")
                            .detail("Nhóm \"" + topFlexCat.getName() + "\" đang chi " + formatVND(catSpent)
                                    + " với hệ số biến thiên cao (CV = " + String.format(Locale.US, "%.2f", cv)
                                    + ", gánh " + Math.round(weight * 100) + "% trọng số điều chỉnh linh hoạt). "
                                    + "Giới hạn tối đa " + formatVND(newCatDailyCap) + "/ngày trong phần còn lại của tháng giúp thu hồi " + formatVND(optimalCut) + ".")
                            .formulaNote("Phân bổ theo trọng số đàn hồi w=" + Math.round(weight * 100) + "% (CV=" + String.format(Locale.US, "%.2f", cv) + ") • Sàn P25=" + formatVND(p25Cat))
                            .feasibilityScore(feas)
                            .executable(daysRemaining > 0)
                            .targetCategoryId(topFlexCat.getId())
                            .suggestedDailyCap(newCatDailyCap)
                            .suggestedCategoryLimit(newCatMonthCap)
                            .impactAmount(optimalCut)
                            .categoryName(topFlexCat.getName())
                            .projectedExpenseAfter((double) Math.round(Math.max(monthExpense, projectedMonthExpense - optimalCut)))
                            .projectedOverrunAfter((double) Math.round(Math.max(0.0, projectedOverrun - optimalCut)))
                            .build());
                }
            }

            // Empirical Weekend Guard (only when user actually spends >= 1.35x more on weekends!)
            if (weekendMultiplier >= 1.35 && weekendAvg > 150_000 && remainingWeekends > 0) {
                double targetWeekendCap = roundTo10k(Math.max(100_000.0, weekdayAvg * 1.15));
                double saveWeekend = roundTo10k(Math.max(50_000.0, (weekendAvg - targetWeekendCap) * remainingWeekends));
                currentMonthActions.add(ProtectionAction.builder()
                        .code("WEEKEND_CAP")
                        .priority("MEDIUM")
                        .horizon("CURRENT_MONTH")
                        .title("Giới hạn chi cuối tuần ≤ " + formatVND(targetWeekendCap) + "/ngày (" + remainingWeekends + " ngày T7–CN còn lại)")
                        .detail("Thống kê thực tế cho thấy chi tiêu T7–CN của bạn trung bình " + formatVND(weekendAvg)
                                + "/ngày — cao gấp " + weekendMultiplier + "x ngày thường (" + formatVND(weekdayAvg)
                                + "/ngày). Đưa mức chi cuối tuần về gần nhịp ngày thường giúp giữ lại " + formatVND(saveWeekend) + ".")
                        .formulaNote("TB T7–CN (" + formatVND(weekendAvg) + ") = " + weekendMultiplier + "× ngày thường • Trần mới = 1.15 × TB ngày thường")
                        .feasibilityScore(84)
                        .executable(true)
                        .suggestedDailyCap(targetWeekendCap)
                        .impactAmount(saveWeekend)
                        .projectedExpenseAfter((double) Math.round(Math.max(monthExpense, projectedMonthExpense - saveWeekend)))
                        .projectedOverrunAfter((double) Math.round(Math.max(0.0, projectedOverrun - saveWeekend)))
                        .build());
            }

            if (upcomingRecurringInMonth > 0) {
                currentMonthActions.add(ProtectionAction.builder()
                        .code("LOCK_UPCOMING_RECURRING")
                        .priority("HIGH")
                        .horizon("CURRENT_MONTH")
                        .title("Khóa riêng " + formatVND(upcomingRecurringInMonth) + " cho khoản định kỳ sắp tới")
                        .detail("Trong phần còn lại của tháng " + formatMonthVN(targetYmStr)
                                + " vẫn còn khoản chi định kỳ đến hạn. Hệ thống đã trừ sẵn khoản này khỏi hạn mức chi hàng ngày.")
                        .formulaNote("Trừ trực tiếp khoản cố định chưa tất toán khỏi ngân sách khả dụng trong tháng")
                        .feasibilityScore(96)
                        .executable(false)
                        .impactAmount(upcomingRecurringInMonth)
                        .build());
            }
        } else if ("NO_BUDGET".equals(riskLevel)) {
            double suggestBase = avgMonthlyIncome > 0
                    ? roundTo50k(avgMonthlyIncome * 0.75)
                    : roundTo50k(Math.max(monthExpense * 0.9, 3_000_000.0));
            currentMonthActions.add(ProtectionAction.builder()
                    .code("NEXT_MONTH_BUDGET")
                    .priority("HIGH")
                    .horizon("CURRENT_MONTH")
                    .title("Thiết lập hạn mức tháng căn cứ thu nhập (" + formatVND(suggestBase) + ")")
                    .detail("Bạn chưa đặt ngân sách tổng tháng. Dựa trên thu nhập trung bình " + formatVND(avgMonthlyIncome)
                            + ", mức trần 75% giúp khóa trước tối thiểu 25% dòng tiền tích lũy.")
                    .formulaNote("Ngân sách = 75% × Thu nhập TB 3 tháng (" + formatVND(avgMonthlyIncome) + ")")
                    .feasibilityScore(90)
                    .executable(true)
                    .suggestedCategoryLimit(suggestBase)
                    .impactAmount(suggestBase)
                    .build());
        } else {
            currentMonthActions.add(ProtectionAction.builder()
                    .code("CAP_DAILY_SPEND")
                    .priority("MEDIUM")
                    .horizon("CURRENT_MONTH")
                    .title("Duy trì nhịp chi an toàn ≤ " + formatVND(protectedSafeDaily) + "/ngày")
                    .detail("Ngân sách tháng " + formatMonthVN(targetYmStr) + " đang trong vùng an toàn"
                            + (upcomingRecurringInMonth > 0
                            ? " (đã khóa trước " + formatVND(upcomingRecurringInMonth) + " định kỳ sắp đến hạn)."
                            : ". Bạn có thể bật cam kết theo dõi để giữ kỷ luật đến cuối tháng."))
                    .formulaNote("Trần duy trì = Ngân sách còn lại / " + Math.max(1, daysRemaining) + " ngày")
                    .feasibilityScore(94)
                    .executable(daysRemaining > 0 && protectedSafeDaily > 0)
                    .suggestedDailyCap(protectedSafeDaily)
                    .impactAmount(protectedSafeDaily)
                    .projectedExpenseAfter((double) Math.round(projectedMonthExpense))
                    .projectedOverrunAfter(0.0)
                    .build());
        }

        // Future / Next-month planning & quantitative budget reallocation
        double nextMonthRecommendedBudget;
        if (avgMonthlyIncome > 0) {
            double baseTarget = Math.max(effectiveBudget > 0 ? effectiveBudget : projectedMonthExpense * 0.92,
                    projectedMonthExpense > 0 ? projectedMonthExpense * 0.92 : effectiveBudget);
            if (baseTarget <= 0) {
                baseTarget = avgMonthlyIncome * 0.75;
            }
            nextMonthRecommendedBudget = roundTo100k(Math.min(baseTarget, avgMonthlyIncome * 0.80));
            if (nextMonthRecommendedBudget < nextMonthFixedRecurring && nextMonthFixedRecurring > 0) {
                nextMonthRecommendedBudget = roundTo100k(nextMonthFixedRecurring * 1.15);
            }
        } else if (effectiveBudget > 0) {
            nextMonthRecommendedBudget = roundTo100k(effectiveBudget);
        } else {
            nextMonthRecommendedBudget = roundTo100k(Math.max(monthExpense * 0.9, 3_000_000.0));
        }

        double emergencyBufferAmount = roundTo50k(nextMonthRecommendedBudget * 0.10);

        boolean anyRaised = false;
        double totalRaisedDelta = 0.0;
        Set<Long> suggestedCatIds = new HashSet<>();

        for (Category c : expenseCatsWithBudget) {
            double limit = c.getBudgetLimit() != null ? c.getBudgetLimit() : 0.0;
            double curSpent = monthCatIdExpense.getOrDefault(c.getId(), 0.0);
            double avg3 = prev3CatIdExpense.getOrDefault(c.getId(), 0.0) / activeHistCount;
            double cv = catCvMap.getOrDefault(c.getId(), 0.35);
            double p25 = catP25Map.getOrDefault(c.getId(), limit * 0.7);
            boolean isExceeded = curSpent > limit;
            boolean isAtRisk = !isExceeded && ((curSpent * 100.0 / limit) > timeElapsedPct + 15.0 || (curSpent * 100.0 / limit) >= 85.0);
            boolean isSpike = avg3 > 0 && curSpent > avg3 * 1.25;

            if (!isExceeded && !isAtRisk && !isSpike) continue;

            if (avg3 > limit * 1.10) {
                double suggested = roundTo50k(Math.max(avg3, limit) * 1.05);
                if (suggested > limit) {
                    anyRaised = true;
                    totalRaisedDelta += (suggested - limit);
                    suggestedCatIds.add(c.getId());
                    nextMonthSuggestedBudgets.add(SuggestedCategoryLimit.builder()
                            .categoryId(c.getId())
                            .categoryName(c.getName())
                            .color(c.getColor())
                            .icon(c.getIcon())
                            .currentLimit(limit)
                            .currentSpent(curSpent)
                            .avg3MonthSpent(Math.round(avg3))
                            .suggestedLimit(suggested)
                            .deltaLimit(suggested - limit)
                            .actionType("RAISE_REALISTIC")
                            .reason("TB 3 tháng (" + formatVND(avg3) + ", CV=" + String.format(Locale.US, "%.2f", cv) + ") luôn cao hơn hạn mức cũ — nâng +5% trên TB thực tế để loại bỏ cảnh báo giả.")
                            .build());
                    continue;
                }
            }

            boolean discretionary = !isFixedEssentialCategory(c.getName()) && (isDiscretionary(c.getName()) || cv >= 0.25);
            // Data-driven trim factor scaled by CV (between 8% and 18%), bounded below by P25 floor
            double trimFactor = Math.min(0.18, Math.max(0.08, cv * 0.25));
            double rawTrimmed = roundTo50k(Math.max(p25, limit * (1.0 - trimFactor)));
            double suggested = discretionary
                    ? Math.max(Math.min(limit, 50_000.0), rawTrimmed)
                    : limit;
            suggestedCatIds.add(c.getId());
            nextMonthSuggestedBudgets.add(SuggestedCategoryLimit.builder()
                    .categoryId(c.getId())
                    .categoryName(c.getName())
                    .color(c.getColor())
                    .icon(c.getIcon())
                    .currentLimit(limit)
                    .currentSpent(curSpent)
                    .avg3MonthSpent(Math.round(avg3))
                    .suggestedLimit(suggested)
                    .deltaLimit(suggested - limit)
                    .actionType("KEEP_WITH_GUARD")
                    .reason(isExceeded
                            ? "Vượt đột biến so với TB 3 tháng (" + formatVND(avg3) + ") — đưa hạn mức về sát ngưỡng kỷ luật (không thấp hơn sàn P25 " + formatVND(p25) + ")."
                            : "Nhịp chi nhanh hơn tiến độ thời gian — giữ hạn mức kiểm soát theo hệ số co giãn CV=" + String.format(Locale.US, "%.2f", cv) + ".")
                    .build());
        }

        if (anyRaised && totalRaisedDelta > 0) {
            Category offsetCat = surplusCatObjs.stream()
                    .filter(c -> !suggestedCatIds.contains(c.getId()))
                    .sorted((a, b) -> {
                        boolean da = isDiscretionary(a.getName());
                        boolean db = isDiscretionary(b.getName());
                        if (da != db) return Boolean.compare(db, da);
                        double remA = (a.getBudgetLimit() != null ? a.getBudgetLimit() : 0.0) - monthCatIdExpense.getOrDefault(a.getId(), 0.0);
                        double remB = (b.getBudgetLimit() != null ? b.getBudgetLimit() : 0.0) - monthCatIdExpense.getOrDefault(b.getId(), 0.0);
                        return Double.compare(remB, remA);
                    })
                    .findFirst()
                    .orElse(null);

            if (offsetCat != null) {
                double limit = offsetCat.getBudgetLimit() != null ? offsetCat.getBudgetLimit() : 0.0;
                double spent = monthCatIdExpense.getOrDefault(offsetCat.getId(), 0.0);
                double avg3 = prev3CatIdExpense.getOrDefault(offsetCat.getId(), 0.0) / activeHistCount;
                double floorLimit = Math.max(Math.min(limit, 50_000.0), Math.max(spent, avg3 * 1.05));
                double trim = roundTo50k(Math.min(totalRaisedDelta, Math.max(0.0, limit - floorLimit)));
                if (trim >= 50_000) {
                    double suggested = Math.max(Math.min(limit, 50_000.0), limit - trim);
                    nextMonthSuggestedBudgets.add(SuggestedCategoryLimit.builder()
                            .categoryId(offsetCat.getId())
                            .categoryName(offsetCat.getName())
                            .color(offsetCat.getColor())
                            .icon(offsetCat.getIcon())
                            .currentLimit(limit)
                            .currentSpent(spent)
                            .avg3MonthSpent(Math.round(avg3))
                            .suggestedLimit(suggested)
                            .deltaLimit(-trim)
                            .actionType("TRIM_TO_OFFSET")
                            .reason("Sử dụng thấp hơn hạn mức — giảm " + formatVND(trim) + " để bù trừ cân bằng cho danh mục vừa nâng.")
                            .build());
                }
            }
        }

        // Synthesize quantitative per-category budgets when user only set overall monthly budget (category limits = 0)
        if (nextMonthSuggestedBudgets.isEmpty() && nextMonthRecommendedBudget > 0 && !allExpenseCategories.isEmpty()) {
            double allocatablePool = Math.max(500_000.0, nextMonthRecommendedBudget - emergencyBufferAmount);
            Map<Long, Double> rawWeights = new LinkedHashMap<>();
            double weightSum = 0.0;
            for (Category c : allExpenseCategories) {
                if (c.getId() == null) continue;
                double avg3 = prev3CatIdExpense.getOrDefault(c.getId(), 0.0) / activeHistCount;
                double cur = monthCatIdExpense.getOrDefault(c.getId(), 0.0);
                double base = avg3 > 0 ? avg3 : cur;
                if (base <= 0) continue;
                double cv = catCvMap.getOrDefault(c.getId(), 0.35);
                // Fixed categories keep 100% weight; high-CV flexible categories take stronger discipline factor
                double disciplineFactor = isFixedEssentialCategory(c.getName()) ? 1.0 : Math.max(0.75, 1.0 - cv * 0.25);
                double w = base * disciplineFactor;
                rawWeights.put(c.getId(), w);
                weightSum += w;
            }
            if (weightSum > 0) {
                for (Category c : allExpenseCategories) {
                    if (c.getId() == null || !rawWeights.containsKey(c.getId())) continue;
                    double curLimit = c.getBudgetLimit() != null ? c.getBudgetLimit() : 0.0;
                    if (curLimit > 0) continue;
                    double curSpent = monthCatIdExpense.getOrDefault(c.getId(), 0.0);
                    double avg3 = prev3CatIdExpense.getOrDefault(c.getId(), 0.0) / activeHistCount;
                    double p25 = catP25Map.getOrDefault(c.getId(), 100_000.0);
                    double cv = catCvMap.getOrDefault(c.getId(), 0.35);
                    double share = rawWeights.get(c.getId()) / weightSum;
                    double allocated = roundTo50k(Math.max(50_000.0, Math.max(isFixedEssentialCategory(c.getName()) ? p25 : 50_000.0, allocatablePool * share)));
                    nextMonthSuggestedBudgets.add(SuggestedCategoryLimit.builder()
                            .categoryId(c.getId())
                            .categoryName(c.getName())
                            .color(c.getColor())
                            .icon(c.getIcon())
                            .currentLimit(curLimit)
                            .currentSpent(Math.round(curSpent))
                            .avg3MonthSpent(Math.round(avg3))
                            .suggestedLimit(allocated)
                            .deltaLimit(allocated - curLimit)
                            .actionType("INIT_SMART_LIMIT")
                            .reason(isFixedEssentialCategory(c.getName())
                                    ? "Chi phí nền cố định (CV=" + String.format(Locale.US, "%.2f", cv) + ") — cấp đủ theo thực tế TB 3 tháng (" + formatVND(avg3) + ")."
                                    : "Chi linh hoạt (CV=" + String.format(Locale.US, "%.2f", cv) + ") — phân bổ " + Math.round(share * 100) + "% quỹ chi tiêu sau khi trừ 10% quỹ đệm.")
                            .build());
                }
            }
        }

        if (nextMonthFixedRecurring > 0) {
            futureActions.add(ProtectionAction.builder()
                    .code("PRELOCK_RECURRING_NEXT_MONTH")
                    .priority("HIGH")
                    .horizon("FUTURE")
                    .title("Khóa trước " + formatVND(nextMonthFixedRecurring) + " chi phí cố định ngay khi nhận lương")
                    .detail("Tách riêng các khoản định kỳ hàng tháng (nhà trọ, hóa đơn, gói dịch vụ) trước khi chia hạn mức chi tiêu sinh hoạt cho tháng " + formatMonthVN(nextYm.format(YM_FMT)) + ".")
                    .formulaNote("Tổng các khoản định kỳ đang hoạt động trong kỳ kế tiếp")
                    .feasibilityScore(95)
                    .executable(false)
                    .impactAmount(nextMonthFixedRecurring)
                    .build());
        }

        futureActions.add(ProtectionAction.builder()
                .code("RESERVE_EMERGENCY_BUFFER")
                .priority("HIGH")
                .horizon("FUTURE")
                .title("Tạo quỹ đệm dự phòng 10% (" + formatVND(emergencyBufferAmount) + ")")
                .detail("Tách riêng 10% tổng ngân sách tháng sau làm vùng đệm hấp thụ giao dịch đột biến"
                        + (outlierCnt > 0 ? " (tháng này ghi nhận " + outlierCnt + " khoản đột biến tổng " + formatVND(outlierSum) + ")" : "")
                        + " để không làm vỡ hạn mức danh mục chính.")
                .formulaNote("Quỹ đệm = 10% × Ngân sách đề xuất tháng sau")
                .feasibilityScore(90)
                .executable(false)
                .impactAmount(emergencyBufferAmount)
                .build());

        futureActions.add(ProtectionAction.builder()
                .code("NEXT_MONTH_BUDGET")
                .priority("MEDIUM")
                .horizon("FUTURE")
                .title("Cam kết ngân sách tổng " + formatVND(nextMonthRecommendedBudget) + " cho tháng " + formatMonthVN(nextYm.format(YM_FMT)))
                .detail(avgMonthlyIncome > 0
                        ? "Giới hạn tổng chi ≤ 80% thu nhập TB 3 tháng (" + formatVND(avgMonthlyIncome) + ") để bảo vệ tối thiểu 20% tích lũy ròng."
                        : "Thiết lập mốc trần kiểm soát tháng kế tiếp dựa trên lịch sử chi tiêu thực tế.")
                .formulaNote(avgMonthlyIncome > 0
                        ? "min(Dự phóng điều chỉnh, 80% × Thu nhập TB " + formatVND(avgMonthlyIncome) + ")"
                        : "Căn cứ thực chi điều chỉnh 90%")
                .feasibilityScore(88)
                .executable(true)
                .suggestedCategoryLimit(nextMonthRecommendedBudget)
                .impactAmount(nextMonthRecommendedBudget)
                .build());

        String summary;
        if ("EXCEEDED".equals(riskLevel)) {
            summary = "Đã vượt hạn mức " + formatVND(overrunAmount > 0 ? overrunAmount : 0)
                    + (!exceededCategories.isEmpty() ? " (" + exceededCategories.size() + " danh mục chạm trần)" : "")
                    + ". Hãy bấm cam kết một phương án định lượng bên dưới để hệ thống theo dõi và đo lường hiệu quả thực tế.";
        } else if ("AT_RISK".equals(riskLevel)) {
            summary = "Dự phóng cuối tháng vượt " + formatVND(projectedOverrun)
                    + ". Cam kết hạ trần chi về ≤ " + formatVND(protectedSafeDaily) + "/ngày để đưa rủi ro về 0 ₫.";
        } else if ("NO_BUDGET".equals(riskLevel)) {
            summary = "Chưa thiết lập hạn mức tháng. Áp dụng ngân sách định lượng bên dưới để kích hoạt vòng lặp bảo vệ dòng tiền.";
        } else {
            summary = "Dòng tiền tháng " + formatMonthVN(targetYmStr) + " đang trong ngưỡng an toàn (nhịp chi biến đổi "
                    + formatVND(variableDailyRate) + "/ngày).";
        }

        return CashflowProtectionPlan.builder()
                .month(targetYmStr)
                .riskLevel(riskLevel)
                .summary(summary)
                .effectiveBudget(effectiveBudget)
                .monthSpent(monthExpense)
                .overrunAmount(overrunAmount)
                .projectedMonthExpense(Math.round(projectedMonthExpense))
                .projectedOverrun(Math.round(projectedOverrun))
                .daysElapsed(daysElapsed)
                .daysInMonth(daysInMonth)
                .daysRemaining(daysRemaining)
                .upcomingRecurringInMonth(upcomingRecurringInMonth)
                .currentDailyRunRate(Math.round(dailyRunRate))
                .protectedSafeDaily(protectedSafeDaily)
                .dailyCutNeeded(Math.round(dailyCutNeeded))
                .nextMonthFixedRecurring(nextMonthFixedRecurring)
                .nextMonthRecommendedBudget(nextMonthRecommendedBudget)
                .emergencyBufferAmount(emergencyBufferAmount)
                .avgMonthlyIncome(Math.round(avgMonthlyIncome))
                .diagnostics(diagnostics)
                .exceededCategories(exceededCategories)
                .atRiskCategories(atRiskCategories)
                .currentMonthActions(currentMonthActions)
                .futureActions(futureActions)
                .nextMonthSuggestedBudgets(nextMonthSuggestedBudgets)
                .build();
    }

    public String formatForAiPrompt(CashflowProtectionPlan plan) {
        if (plan == null) return "";
        StringBuilder sb = new StringBuilder();
        sb.append("\n9. KẾ HOẠCH BẢO VỆ DÒNG TIỀN ĐỊNH LƯỢNG (VÒNG LẶP KHÉP KÍN):\n");
        sb.append("- Mức rủi ro: ").append(plan.getRiskLevel()).append(" | Tóm tắt: ").append(plan.getSummary()).append("\n");
        sb.append(String.format("- Thực chi: %s / Hạn mức hiệu dụng: %s | Đã vượt: %s | Dự phóng cuối tháng: %s (dự phóng vượt: %s)\n",
                formatVND(plan.getMonthSpent()), formatVND(plan.getEffectiveBudget()), formatVND(plan.getOverrunAmount()),
                formatVND(plan.getProjectedMonthExpense()), formatVND(plan.getProjectedOverrun())));
        if (plan.getDiagnostics() != null) {
            RootCauseDiagnostic d = plan.getDiagnostics();
            sb.append(String.format("- Chẩn đoán thống kê: Chi biến đổi %s/ngày (cố định đầu kỳ %s) | Cuối tuần %s/ngày vs Ngày thường %s/ngày (%.2fx) | Đột biến (>mean+1.5std): %d giao dịch (%s)\n",
                    formatVND(d.getVariableDailyRate()), formatVND(d.getFixedMonthSpent()),
                    formatVND(d.getWeekendAvgSpend()), formatVND(d.getWeekdayAvgSpend()), d.getWeekendMultiplier(),
                    d.getOutlierTxCount(), formatVND(d.getOutlierTxTotal())));
        }
        sb.append(String.format("- Định kỳ sắp đến hạn: %s | Trần chi an toàn mới: %s/ngày (cần giảm %s/ngày)\n",
                formatVND(plan.getUpcomingRecurringInMonth()), formatVND(plan.getProtectedSafeDaily()), formatVND(plan.getDailyCutNeeded())));
        if (!plan.getCurrentMonthActions().isEmpty()) {
            sb.append("Đề xuất định lượng tháng này:\n");
            for (ProtectionAction a : plan.getCurrentMonthActions()) {
                sb.append("  * [").append(a.getPriority()).append(" | Khả thi ").append(a.getFeasibilityScore()).append("%] ")
                        .append(a.getTitle()).append(": ").append(a.getDetail()).append("\n");
            }
        }
        if (!plan.getNextMonthSuggestedBudgets().isEmpty()) {
            sb.append("Phân bổ hạn mức danh mục định lượng:\n");
            for (SuggestedCategoryLimit s : plan.getNextMonthSuggestedBudgets()) {
                sb.append(String.format("  * %s: %s → %s (%s)\n",
                        s.getCategoryName(), formatVND(s.getCurrentLimit()), formatVND(s.getSuggestedLimit()), s.getReason()));
            }
        }
        return sb.toString();
    }

    public String formatForLocalFallback(CashflowProtectionPlan plan) {
        if (plan == null) return "Chưa đủ dữ liệu để lập kế hoạch bảo vệ dòng tiền.";
        StringBuilder sb = new StringBuilder();
        sb.append("**Kế hoạch bảo vệ dòng tiền định lượng tháng ").append(formatMonthVN(plan.getMonth())).append("**\n");
        sb.append(plan.getSummary()).append("\n\n");

        sb.append("**1. Đề xuất định lượng trong tháng này:**\n");
        for (ProtectionAction a : plan.getCurrentMonthActions()) {
            sb.append("- **").append(a.getTitle()).append("** *(Độ khả thi ").append(a.getFeasibilityScore()).append("%)*: ")
                    .append(a.getDetail()).append("\n");
        }

        sb.append("\n**2. Phòng ngừa cho tháng sau:**\n");
        for (ProtectionAction a : plan.getFutureActions()) {
            sb.append("- **").append(a.getTitle()).append(":** ").append(a.getDetail()).append("\n");
        }

        if (!plan.getNextMonthSuggestedBudgets().isEmpty()) {
            sb.append("\n**3. Phân bổ hạn mức danh mục theo độ co giãn (CV):**\n");
            for (SuggestedCategoryLimit s : plan.getNextMonthSuggestedBudgets()) {
                sb.append("- **").append(s.getCategoryName()).append(":** ")
                        .append(formatVND(s.getCurrentLimit())).append(" → **").append(formatVND(s.getSuggestedLimit())).append("** — ")
                        .append(s.getReason()).append("\n");
            }
        }
        return sb.toString();
    }

    private double computeCv(List<Double> samples, boolean fixedHint, boolean discHint) {
        if (samples != null && samples.size() >= 2) {
            double mean = samples.stream().mapToDouble(Double::doubleValue).average().orElse(0.0);
            if (mean > 0) {
                double var = samples.stream().mapToDouble(v -> Math.pow(v - mean, 2)).average().orElse(0.0);
                double cv = Math.sqrt(var) / mean;
                return Math.min(0.95, Math.max(0.05, cv));
            }
        }
        if (fixedHint) return 0.10;
        if (discHint) return 0.45;
        return 0.30;
    }

    private double computePercentile25(List<Double> samples, double avg3, double curSpent) {
        if (samples != null && !samples.isEmpty()) {
            List<Double> sorted = samples.stream().filter(v -> v > 0).sorted().toList();
            if (!sorted.isEmpty()) {
                int idx = Math.max(0, (int) Math.floor((sorted.size() - 1) * 0.25));
                return sorted.get(idx);
            }
        }
        if (avg3 > 0) return avg3 * 0.72;
        return curSpent * 0.65;
    }

    private int computeFeasibility(double proposedCap, double floorCap, double currentRate) {
        if (currentRate <= 0) return 90;
        if (proposedCap >= currentRate) return 95;
        double cutRatio = (currentRate - proposedCap) / currentRate;
        int base = (int) Math.round(96 - cutRatio * 48);
        if (floorCap > 0 && proposedCap < floorCap) {
            double belowFloorRatio = (floorCap - proposedCap) / floorCap;
            base -= (int) Math.round(belowFloorRatio * 22);
        } else {
            base += 4;
        }
        return Math.max(42, Math.min(96, base));
    }

    private Category pickBestReallocationSource(List<Category> surplusCats, Map<Long, Double> monthCatIdExpense) {
        return surplusCats.stream()
                .sorted((a, b) -> {
                    boolean da = isDiscretionary(a.getName());
                    boolean db = isDiscretionary(b.getName());
                    if (da != db) return Boolean.compare(db, da);
                    double remA = (a.getBudgetLimit() != null ? a.getBudgetLimit() : 0.0) - monthCatIdExpense.getOrDefault(a.getId(), 0.0);
                    double remB = (b.getBudgetLimit() != null ? b.getBudgetLimit() : 0.0) - monthCatIdExpense.getOrDefault(b.getId(), 0.0);
                    return Double.compare(remB, remA);
                })
                .findFirst()
                .orElse(null);
    }

    private Category pickTopFlexibleOverspendCategory(
            List<Category> expenseCats,
            Map<Long, Double> monthCatIdExpense,
            Map<Long, Double> catCvMap
    ) {
        return expenseCats.stream()
                .filter(c -> c.getId() != null && !isFixedEssentialCategory(c.getName()) && monthCatIdExpense.getOrDefault(c.getId(), 0.0) > 0)
                .sorted((a, b) -> {
                    double scoreA = monthCatIdExpense.getOrDefault(a.getId(), 0.0) * Math.max(0.20, catCvMap.getOrDefault(a.getId(), 0.35));
                    double scoreB = monthCatIdExpense.getOrDefault(b.getId(), 0.0) * Math.max(0.20, catCvMap.getOrDefault(b.getId(), 0.35));
                    return Double.compare(scoreB, scoreA);
                })
                .findFirst()
                .orElse(null);
    }

    public String normalizeAscii(String name) {
        if (name == null) return "";
        return COMBINING_MARKS.matcher(Normalizer.normalize(name.toLowerCase(Locale.ROOT), Normalizer.Form.NFD))
                .replaceAll("").replace('đ', 'd').trim();
    }

    private boolean isDiscretionary(String name) {
        if (name == null) return false;
        String norm = normalizeAscii(name);
        for (String h : DISCRETIONARY_HINTS) {
            if (norm.contains(h)) return true;
        }
        return false;
    }

    private double roundTo10k(double amount) {
        if (amount <= 0) return 0.0;
        return Math.round(amount / 10_000.0) * 10_000.0;
    }

    private double roundTo50k(double amount) {
        if (amount <= 0) return 0.0;
        return Math.round(amount / 50_000.0) * 50_000.0;
    }

    private double roundTo100k(double amount) {
        if (amount <= 0) return 0.0;
        return Math.round(amount / 100_000.0) * 100_000.0;
    }

    private String formatMonthVN(String ym) {
        if (ym != null && ym.matches("\\d{4}-\\d{2}")) {
            return ym.substring(5, 7) + "/" + ym.substring(0, 4);
        }
        return ym != null ? ym : "";
    }

    private String formatVND(double amount) {
        NumberFormat nf = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"));
        return nf.format(Math.round(amount)) + " ₫";
    }
}
