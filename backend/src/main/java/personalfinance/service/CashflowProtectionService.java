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
        private String actionType; // RAISE_REALISTIC | TRIM_TO_OFFSET | KEEP_WITH_GUARD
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

        private List<String> exceededCategories;
        private List<String> atRiskCategories;
        private List<ProtectionAction> currentMonthActions;
        private List<ProtectionAction> futureActions;
        private List<SuggestedCategoryLimit> nextMonthSuggestedBudgets;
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
        Set<YearMonth> activePrevMonths = new HashSet<>();

        double monthExpense = 0.0;
        double monthIncome = 0.0;
        double prev3IncomeSum = 0.0;
        Map<Long, Double> monthCatIdExpense = new HashMap<>();
        Map<Long, Double> prev3CatIdExpense = new HashMap<>();
        Map<String, Double> monthCatNameExpense = new HashMap<>();

        for (Transaction tx : allTx) {
            if (tx == null || tx.getTransactionDate() == null || tx.getAmount() == null) continue;
            YearMonth ym = YearMonth.from(tx.getTransactionDate());
            double amt = tx.getAmount();
            boolean isExp = "EXPENSE".equalsIgnoreCase(tx.getType());
            boolean isInc = "INCOME".equalsIgnoreCase(tx.getType());

            if (ym.equals(targetYm)) {
                if (isInc) monthIncome += amt;
                if (isExp) {
                    monthExpense += amt;
                    if (tx.getCategory() != null) {
                        if (tx.getCategory().getId() != null) {
                            monthCatIdExpense.merge(tx.getCategory().getId(), amt, Double::sum);
                        }
                        if (tx.getCategory().getName() != null) {
                            monthCatNameExpense.merge(tx.getCategory().getName(), amt, Double::sum);
                        }
                    } else {
                        monthCatNameExpense.merge("Khác", amt, Double::sum);
                    }
                }
            } else if (prev3Months.contains(ym)) {
                activePrevMonths.add(ym);
                if (isInc) prev3IncomeSum += amt;
                if (isExp && tx.getCategory() != null && tx.getCategory().getId() != null) {
                    prev3CatIdExpense.merge(tx.getCategory().getId(), amt, Double::sum);
                }
            }
        }

        int activeHistCount = Math.max(1, activePrevMonths.size());
        double avgMonthlyIncome = activePrevMonths.isEmpty() ? monthIncome : (prev3IncomeSum / activeHistCount);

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

        for (Category c : categories) {
            if (c == null || !"EXPENSE".equalsIgnoreCase(c.getType())) continue;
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
        double projectedMonthExpense = upcomingRecurringInMonth > 0
                ? monthExpense + (dailyRunRate * remainingFutureDays) + upcomingRecurringInMonth
                : dailyRunRate * daysInMonth;

        double discretionaryRemaining = Math.max(0.0, effectiveBudget - effectiveSpent - upcomingRecurringInMonth);
        double protectedSafeDaily = daysRemaining > 0 ? Math.floor(discretionaryRemaining / daysRemaining) : 0.0;
        double overrunAmount = Math.max(0.0, effectiveSpent - effectiveBudget);
        if (effectiveBudget <= 0) {
            overrunAmount = 0.0;
        }
        double projectedOverrun = effectiveBudget > 0 ? Math.max(0.0, projectedMonthExpense - effectiveBudget) : 0.0;
        double dailyCutNeeded = (daysRemaining > 0 && effectiveBudget > 0)
                ? Math.max(0.0, dailyRunRate - protectedSafeDaily)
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

        if ("EXCEEDED".equals(riskLevel) || "AT_RISK".equals(riskLevel)) {
            if (overrunAmount > 0) {
                String bufferNote = bufferWallet != null
                        ? " Tạm thời dùng ví có số dư cao nhất (" + bufferWallet.getName() + " — " + formatVND(bufferWallet.getBalance() != null ? bufferWallet.getBalance() : 0.0) + ") làm vùng đệm và tránh quẹt thêm vào khoản chi không thiết yếu."
                        : "";
                String recNote = upcomingRecurringInMonth > 0
                        ? " Vẫn cần giữ riêng " + formatVND(upcomingRecurringInMonth) + " cho hóa đơn định kỳ sắp đến hạn."
                        : "";
                currentMonthActions.add(ProtectionAction.builder()
                        .code("FREEZE_NON_ESSENTIAL")
                        .priority("URGENT")
                        .horizon("CURRENT_MONTH")
                        .title("Đóng băng chi tiêu không thiết yếu trong " + Math.max(1, daysRemaining) + " ngày tới")
                        .detail("Tổng chi tháng " + formatMonthVN(targetYmStr) + " đã vượt hạn mức " + formatVND(overrunAmount)
                                + ". Tạm ngưng mua sắm/giải trí phát sinh cho đến hết tháng." + recNote + bufferNote)
                        .impactAmount(roundTo10k(overrunAmount))
                        .build());
            } else if (projectedOverrun > 0 && daysRemaining > 0) {
                currentMonthActions.add(ProtectionAction.builder()
                        .code("CAP_DAILY_SPEND")
                        .priority("HIGH")
                        .horizon("CURRENT_MONTH")
                        .title("Hạ trần chi mỗi ngày xuống " + formatVND(protectedSafeDaily))
                        .detail("Với nhịp chi hiện tại " + formatVND(dailyRunRate) + "/ngày, dự phóng cuối tháng sẽ vượt "
                                + formatVND(projectedOverrun) + ". Cần cắt giảm khoảng " + formatVND(dailyCutNeeded)
                                + "/ngày trong " + daysRemaining + " ngày còn lại để bảo toàn hạn mức.")
                        .impactAmount(roundTo10k(projectedOverrun))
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
                    double srcSurplus = Math.max(0.0, (sourceCat.getBudgetLimit() != null ? sourceCat.getBudgetLimit() : 0.0)
                            - monthCatIdExpense.getOrDefault(sourceCat.getId(), 0.0));
                    double shift = roundTo10k(Math.min(deficit, srcSurplus * 0.5));
                    if (shift >= 10_000) {
                        currentMonthActions.add(ProtectionAction.builder()
                                .code("REALLOCATE_BUDGET")
                                .priority("HIGH")
                                .horizon("CURRENT_MONTH")
                                .title("Bù trừ nội bộ từ \"" + sourceCat.getName() + "\" sang \"" + targetCat.getName() + "\"")
                                .detail("Điều chuyển tạm " + formatVND(shift) + " từ phần hạn mức dư (" + formatVND(srcSurplus)
                                        + ") của \"" + sourceCat.getName() + "\" sang \"" + targetCat.getName()
                                        + "\" để không làm vỡ tổng ngân sách tháng.")
                                .impactAmount(shift)
                                .categoryName(targetCat.getName())
                                .build());
                    }
                }
            }

            // Discretionary cut target (20% reduction on top variable category)
            Map.Entry<String, Double> topVarCat = pickTopVariableCategory(monthCatNameExpense);
            if (topVarCat != null && topVarCat.getValue() > 0) {
                double save20 = roundTo10k(topVarCat.getValue() * 0.20);
                currentMonthActions.add(ProtectionAction.builder()
                        .code("TRIM_VARIABLE_CATEGORY")
                        .priority("MEDIUM")
                        .horizon("CURRENT_MONTH")
                        .title("Cắt giảm 20% nhóm \"" + topVarCat.getKey() + "\"")
                        .detail("Nhóm này đang chiếm tỷ trọng biến đổi lớn nhất (" + formatVND(topVarCat.getValue())
                                + " tháng này). Giảm 20% ở phần chi còn lại sẽ bảo vệ được khoảng " + formatVND(save20) + ".")
                        .impactAmount(save20)
                        .categoryName(topVarCat.getKey())
                        .build());
            }

            if (upcomingRecurringInMonth > 0) {
                currentMonthActions.add(ProtectionAction.builder()
                        .code("LOCK_UPCOMING_RECURRING")
                        .priority("HIGH")
                        .horizon("CURRENT_MONTH")
                        .title("Khóa riêng " + formatVND(upcomingRecurringInMonth) + " cho khoản định kỳ sắp tới")
                        .detail("Trong phần còn lại của tháng " + formatMonthVN(targetYmStr)
                                + " vẫn còn khoản chi định kỳ đến hạn. Hãy tách riêng số tiền này khỏi chi tiêu hàng ngày.")
                        .impactAmount(upcomingRecurringInMonth)
                        .build());
            }
        } else if ("NO_BUDGET".equals(riskLevel)) {
            double suggestBase = avgMonthlyIncome > 0
                    ? roundTo50k(avgMonthlyIncome * 0.75)
                    : roundTo50k(Math.max(monthExpense * 0.9, 3_000_000.0));
            currentMonthActions.add(ProtectionAction.builder()
                    .code("SET_INITIAL_BUDGET")
                    .priority("HIGH")
                    .horizon("CURRENT_MONTH")
                    .title("Thiết lập hạn mức tháng đầu tiên (" + formatVND(suggestBase) + ")")
                    .detail("Bạn chưa đặt ngân sách tổng tháng nên hệ thống chưa thể khóa trần chi an toàn. Đề xuất đặt khoảng 75% thu nhập trung bình để giữ lại 25% tiết kiệm.")
                    .impactAmount(suggestBase)
                    .build());
        } else {
            currentMonthActions.add(ProtectionAction.builder()
                    .code("MAINTAIN_SAFE_PACE")
                    .priority("MEDIUM")
                    .horizon("CURRENT_MONTH")
                    .title("Duy trì nhịp chi an toàn ≤ " + formatVND(protectedSafeDaily) + "/ngày")
                    .detail("Ngân sách tháng " + formatMonthVN(targetYmStr) + " đang trong tầm kiểm soát"
                            + (upcomingRecurringInMonth > 0
                            ? " (đã tự động trừ trước " + formatVND(upcomingRecurringInMonth) + " định kỳ sắp đến hạn)."
                            : "."))
                    .impactAmount(protectedSafeDaily)
                    .build());
        }

        // Future / Next-month planning & realistic budget reallocation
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
                            .reason("TB 3 tháng (" + formatVND(avg3) + ") thường xuyên cao hơn hạn mức cũ — đề xuất nâng sát thực tế để tránh báo động giả.")
                            .build());
                    continue;
                }
            }

            boolean discretionary = isDiscretionary(c.getName());
            double suggested = discretionary
                    ? Math.max(Math.min(limit, 50_000.0), roundTo50k(limit * 0.90))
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
                            ? "Vượt mang tính đột biến trong tháng — giữ kỷ luật hạn mức và bật mốc cảnh báo sớm khi chạm 75%."
                            : "Đang chi nhanh hơn nhịp tháng — cần siết lại khi vượt 75% hạn mức.")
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
                            .reason("Đang sử dụng thấp hơn hạn mức — giảm nhẹ " + formatVND(trim) + " để bù cho nhóm vừa nâng hạn mức, giữ tổng ngân sách cân bằng.")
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
                    .impactAmount(nextMonthFixedRecurring)
                    .build());
        }

        futureActions.add(ProtectionAction.builder()
                .code("RESERVE_EMERGENCY_BUFFER")
                .priority("HIGH")
                .horizon("FUTURE")
                .title("Tạo quỹ đệm phát sinh 10% (" + formatVND(emergencyBufferAmount) + ")")
                .detail("Dành riêng 10% ngân sách tháng làm vùng đệm cho các khoản bất ngờ (sửa xe, thuốc men, đám tiệc) để không phải phá vỡ hạn mức các danh mục chính.")
                .impactAmount(emergencyBufferAmount)
                .build());

        futureActions.add(ProtectionAction.builder()
                .code("APPLY_NEXT_MONTH_CAP")
                .priority("MEDIUM")
                .horizon("FUTURE")
                .title("Áp dụng ngân sách đề xuất " + formatVND(nextMonthRecommendedBudget) + " cho tháng sau")
                .detail(avgMonthlyIncome > 0
                        ? "Giữ mức chi tối đa ~80% thu nhập trung bình (" + formatVND(avgMonthlyIncome) + ") để đảm bảo tỷ lệ tiết kiệm tối thiểu 20%."
                        : "Dựa trên dữ liệu chi tiêu thực tế để đặt mốc kiểm soát sớm ngay khi chạm 75% hạn mức.")
                .impactAmount(nextMonthRecommendedBudget)
                .build());

        String summary;
        if ("EXCEEDED".equals(riskLevel)) {
            summary = "Đã vượt hạn mức ở " + (!exceededCategories.isEmpty() ? exceededCategories.size() + " danh mục" : "tổng ngân sách tháng")
                    + ". Ưu tiên đóng băng chi không thiết yếu và tái phân bổ hạn mức để bảo vệ dòng tiền.";
        } else if ("AT_RISK".equals(riskLevel)) {
            summary = "Đang có nguy cơ vượt hạn mức trong tháng " + formatMonthVN(targetYmStr)
                    + ". Hạ nhịp chi về tối đa " + formatVND(protectedSafeDaily) + "/ngày để về đích an toàn.";
        } else if ("NO_BUDGET".equals(riskLevel)) {
            summary = "Chưa thiết lập hạn mức tháng. Đặt ngân sách gợi ý để kích hoạt hệ thống bảo vệ dòng tiền tự động.";
        } else {
            summary = "Dòng tiền tháng " + formatMonthVN(targetYmStr) + " đang an toàn. Duy trì quỹ đệm 10% và khóa trước khoản định kỳ cho tháng sau.";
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
        sb.append("\n9. KẾ HOẠCH BẢO VỆ DÒNG TIỀN (HIỆN TẠI & TƯƠNG LAI):\n");
        sb.append("- Mức rủi ro: ").append(plan.getRiskLevel()).append(" | Tóm tắt: ").append(plan.getSummary()).append("\n");
        sb.append(String.format("- Thực chi: %s / Hạn mức hiệu dụng: %s | Đã vượt: %s | Dự phóng cuối tháng: %s (dự phóng vượt: %s)\n",
                formatVND(plan.getMonthSpent()), formatVND(plan.getEffectiveBudget()), formatVND(plan.getOverrunAmount()),
                formatVND(plan.getProjectedMonthExpense()), formatVND(plan.getProjectedOverrun())));
        sb.append(String.format("- Định kỳ sắp đến hạn trong tháng: %s | Trần chi an toàn mới: %s/ngày (cần giảm %s/ngày)\n",
                formatVND(plan.getUpcomingRecurringInMonth()), formatVND(plan.getProtectedSafeDaily()), formatVND(plan.getDailyCutNeeded())));
        sb.append(String.format("- Tháng sau: Định kỳ cố định %s | Quỹ đệm dự phòng 10%%: %s | Ngân sách tổng đề xuất: %s\n",
                formatVND(plan.getNextMonthFixedRecurring()), formatVND(plan.getEmergencyBufferAmount()), formatVND(plan.getNextMonthRecommendedBudget())));
        if (!plan.getCurrentMonthActions().isEmpty()) {
            sb.append("Hành động ứng phó tháng này:\n");
            for (ProtectionAction a : plan.getCurrentMonthActions()) {
                sb.append("  * [").append(a.getPriority()).append("] ").append(a.getTitle()).append(": ").append(a.getDetail()).append("\n");
            }
        }
        if (!plan.getFutureActions().isEmpty()) {
            sb.append("Hành động phòng ngừa tháng sau:\n");
            for (ProtectionAction a : plan.getFutureActions()) {
                sb.append("  * ").append(a.getTitle()).append(": ").append(a.getDetail()).append("\n");
            }
        }
        if (!plan.getNextMonthSuggestedBudgets().isEmpty()) {
            sb.append("Đề xuất điều chỉnh hạn mức danh mục tháng sau:\n");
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
        sb.append("**Kế hoạch bảo vệ dòng tiền tháng ").append(formatMonthVN(plan.getMonth())).append("**\n");
        sb.append(plan.getSummary()).append("\n\n");

        sb.append("**1. Ứng phó trong tháng này:**\n");
        for (ProtectionAction a : plan.getCurrentMonthActions()) {
            sb.append("- **").append(a.getTitle()).append(":** ").append(a.getDetail()).append("\n");
        }

        sb.append("\n**2. Phòng ngừa cho tháng sau:**\n");
        for (ProtectionAction a : plan.getFutureActions()) {
            sb.append("- **").append(a.getTitle()).append(":** ").append(a.getDetail()).append("\n");
        }

        if (!plan.getNextMonthSuggestedBudgets().isEmpty()) {
            sb.append("\n**3. Đề xuất điều chỉnh hạn mức danh mục:**\n");
            for (SuggestedCategoryLimit s : plan.getNextMonthSuggestedBudgets()) {
                sb.append("- **").append(s.getCategoryName()).append(":** ")
                        .append(formatVND(s.getCurrentLimit())).append(" → **").append(formatVND(s.getSuggestedLimit())).append("** — ")
                        .append(s.getReason()).append("\n");
            }
        }
        return sb.toString();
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

    private Map.Entry<String, Double> pickTopVariableCategory(Map<String, Double> monthCatNameExpense) {
        return monthCatNameExpense.entrySet().stream()
                .sorted((a, b) -> {
                    boolean da = isDiscretionary(a.getKey());
                    boolean db = isDiscretionary(b.getKey());
                    if (da != db) return Boolean.compare(db, da);
                    return Double.compare(b.getValue(), a.getValue());
                })
                .findFirst()
                .orElse(null);
    }

    private boolean isDiscretionary(String name) {
        if (name == null) return false;
        String norm = COMBINING_MARKS.matcher(Normalizer.normalize(name.toLowerCase(Locale.ROOT), Normalizer.Form.NFD))
                .replaceAll("").replace('đ', 'd');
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
