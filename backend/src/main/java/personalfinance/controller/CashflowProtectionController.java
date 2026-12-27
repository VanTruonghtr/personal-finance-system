package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.*;
import personalfinance.repository.*;
import personalfinance.security.CurrentUserService;
import personalfinance.service.CashflowProtectionService;
import personalfinance.service.ProtectionEffectivenessService;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

@RestController
@RequestMapping("/api/protection")
@RequiredArgsConstructor
public class CashflowProtectionController {

    private static final DateTimeFormatter YM_FMT = DateTimeFormatter.ofPattern("yyyy-MM");

    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final WalletRepository walletRepository;
    private final TransactionRepository transactionRepository;
    private final CategoryRepository categoryRepository;
    private final CategoryRuleRepository categoryRuleRepository;
    private final RecurringTransactionRepository recurringTransactionRepository;
    private final ProtectionCommitmentRepository commitmentRepository;
    private final CashflowProtectionService cashflowProtectionService;
    private final ProtectionEffectivenessService effectivenessService;

    @Data
    public static class CommitActionRequest {
        private String targetMonth;
        private String horizon; // CURRENT_MONTH | FUTURE
        private String actionCode;
        private String title;
        private String detail;
        private String metricFormula;
        private Integer feasibilityScore;
        private Long targetCategoryId;
        private String categoryName;
        private Long sourceCategoryId;
        private String sourceCategoryName;
        private Double suggestedDailyCap;
        private Double suggestedCategoryLimit;
        private Double reallocationAmount;
        private Double expectedSavingAmount;
    }

    @Data
    public static class SmartBudgetItem {
        private Long categoryId;
        private Double suggestedLimit;
    }

    @Data
    public static class ApplySmartBudgetsRequest {
        private String targetMonth;
        private Boolean forNextMonth;
        private Double monthlyBudgetLimit;
        private List<SmartBudgetItem> items;
    }

    @GetMapping("/report")
    public ResponseEntity<ProtectionEffectivenessService.EffectivenessReportResponse> getEffectivenessReport() {
        Long userId = currentUserService.getCurrentUserId();
        List<Transaction> allTx = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        return ResponseEntity.ok(effectivenessService.buildUserReport(userId, allTx, today));
    }

    @PostMapping("/commit")
    @Transactional
    public ResponseEntity<?> commitAction(@RequestBody CommitActionRequest req) {
        if (req.getActionCode() == null || req.getActionCode().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mã hành động cam kết không hợp lệ"));
        }

        User owner = currentUserService.getCurrentUser();
        Long userId = owner.getId();
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        YearMonth currentYm = YearMonth.from(today);

        YearMonth baseYm = parseYearMonthOrCurrent(req.getTargetMonth(), currentYm);
        YearMonth effectiveYm = "FUTURE".equalsIgnoreCase(req.getHorizon()) ? baseYm.plusMonths(1) : baseYm;
        if (effectiveYm.isBefore(currentYm)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể tạo cam kết mới cho kỳ đã kết thúc"));
        }
        String effectiveYmStr = effectiveYm.format(YM_FMT);

        String code = req.getActionCode().trim().toUpperCase(Locale.ROOT);
        Long resolvedTargetCatId = req.getTargetCategoryId();
        String resolvedTargetCatName = req.getCategoryName();
        Long resolvedSourceCatId = req.getSourceCategoryId();
        String resolvedSourceCatName = req.getSourceCategoryName();

        // Execute real database budget mutations with Copy-on-Write isolation
        if ("REALLOCATE_BUDGET".equals(code)) {
            double shift = req.getReallocationAmount() != null ? req.getReallocationAmount() : 0.0;
            if (req.getSourceCategoryId() == null || req.getTargetCategoryId() == null || shift <= 0) {
                return ResponseEntity.badRequest().body(Map.of("message", "Thiếu thông tin danh mục nguồn/đích hoặc số tiền bù trừ"));
            }
            Category updatedSource = applyPersonalCategoryLimit(owner, req.getSourceCategoryId(), null, -shift);
            Category updatedTarget = applyPersonalCategoryLimit(owner, req.getTargetCategoryId(), null, +shift);
            if (updatedSource == null || updatedTarget == null) {
                return ResponseEntity.status(403).body(Map.of("message", "Không thể cập nhật hạn mức danh mục bù trừ"));
            }
            resolvedSourceCatId = updatedSource.getId();
            resolvedSourceCatName = updatedSource.getName();
            resolvedTargetCatId = updatedTarget.getId();
            resolvedTargetCatName = updatedTarget.getName();
        } else if ("CATEGORY_CAP".equals(code)) {
            if (req.getTargetCategoryId() != null && req.getSuggestedCategoryLimit() != null && req.getSuggestedCategoryLimit() > 0) {
                Category updatedTarget = applyPersonalCategoryLimit(owner, req.getTargetCategoryId(), req.getSuggestedCategoryLimit(), null);
                if (updatedTarget == null) {
                    return ResponseEntity.status(403).body(Map.of("message", "Không thể cập nhật hạn mức danh mục"));
                }
                resolvedTargetCatId = updatedTarget.getId();
                resolvedTargetCatName = updatedTarget.getName();
            }
        } else if ("NEXT_MONTH_BUDGET".equals(code)) {
            if (req.getSuggestedCategoryLimit() != null && req.getSuggestedCategoryLimit() > 0) {
                owner.setMonthlyBudgetLimit(Math.round(req.getSuggestedCategoryLimit() * 100.0) / 100.0);
                userRepository.save(owner);
            }
        }

        List<Wallet> wallets = walletRepository.findByUserId(userId);
        List<Transaction> allTx = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
        List<Category> categories = Category.resolveEffectiveForUser(categoryRepository.findByUserIsNullOrUserId(userId));
        List<RecurringTransaction> recurrings = recurringTransactionRepository.findByUserId(userId);

        CashflowProtectionService.CashflowProtectionPlan plan = cashflowProtectionService.buildProtectionPlan(
                baseYm,
                today,
                wallets,
                allTx,
                categories,
                recurrings,
                owner.getMonthlyBudgetLimit() != null ? owner.getMonthlyBudgetLimit() : 0.0
        );

        LocalDate startDate = effectiveYm.isAfter(currentYm) ? effectiveYm.atDay(1) : today;
        LocalDate endDate = effectiveYm.atEndOfMonth();

        ProtectionCommitment probe = ProtectionCommitment.builder()
                .actionCode(code)
                .targetCategoryId(resolvedTargetCatId)
                .targetCategoryName(resolvedTargetCatName)
                .build();

        double baselineDailyRate = computeFairBaselineDailyRate(allTx, probe, effectiveYm, currentYm, today);
        int windowDays = countApplicableWindowDays(startDate, endDate, "WEEKEND_CAP".equals(code));

        double targetDailyCap;
        if (req.getSuggestedDailyCap() != null && req.getSuggestedDailyCap() > 0) {
            targetDailyCap = Math.round(req.getSuggestedDailyCap());
        } else if (req.getSuggestedCategoryLimit() != null && req.getSuggestedCategoryLimit() > 0) {
            if ("CATEGORY_CAP".equals(code) || "REALLOCATE_BUDGET".equals(code)) {
                double spentInScopeThisMonth = sumTrackedInMonthUpTo(allTx, probe, effectiveYm, today);
                double remAllowance = Math.max(0.0, req.getSuggestedCategoryLimit() - spentInScopeThisMonth);
                targetDailyCap = remAllowance > 0
                        ? Math.round(Math.max(30_000.0, remAllowance / Math.max(1, windowDays)))
                        : Math.round(Math.max(30_000.0, baselineDailyRate * 0.75));
            } else {
                double fixedPart = plan.getDiagnostics() != null ? plan.getDiagnostics().getFixedMonthSpent() : 0.0;
                double varPool = Math.max(req.getSuggestedCategoryLimit() * 0.65, req.getSuggestedCategoryLimit() - fixedPart);
                targetDailyCap = Math.round(Math.max(80_000.0, varPool / effectiveYm.lengthOfMonth()));
            }
        } else {
            targetDailyCap = Math.round(Math.max(50_000.0, baselineDailyRate * 0.80));
        }

        double expectedSaving = (req.getExpectedSavingAmount() != null && req.getExpectedSavingAmount() > 0)
                ? Math.round(req.getExpectedSavingAmount())
                : Math.round(Math.max(50_000.0, (baselineDailyRate - targetDailyCap) * Math.max(1, windowDays)));

        final Long matchCatId = resolvedTargetCatId;
        ProtectionCommitment entity = commitmentRepository
                .findByUserIdAndTargetMonthOrderByCreatedAtDescIdDesc(userId, effectiveYmStr)
                .stream()
                .filter(c -> "ACTIVE".equalsIgnoreCase(c.getStatus())
                        && code.equalsIgnoreCase(c.getActionCode())
                        && Objects.equals(c.getTargetCategoryId(), matchCatId))
                .findFirst()
                .orElseGet(() -> ProtectionCommitment.builder()
                        .user(owner)
                        .createdAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                        .build());

        entity.setTargetMonth(effectiveYmStr);
        entity.setActionCode(code);
        entity.setTitle(req.getTitle() != null && !req.getTitle().isBlank() ? req.getTitle().trim() : "Cam kết bảo vệ dòng tiền");
        entity.setDetail(req.getDetail());
        entity.setMetricFormula(req.getMetricFormula());
        entity.setFeasibilityScore(req.getFeasibilityScore() != null ? req.getFeasibilityScore() : 85);
        entity.setTargetCategoryId(resolvedTargetCatId);
        entity.setTargetCategoryName(resolvedTargetCatName);
        entity.setSourceCategoryId(resolvedSourceCatId);
        entity.setSourceCategoryName(resolvedSourceCatName);
        entity.setTargetDailyCap(targetDailyCap);
        entity.setTargetCategoryLimit(req.getSuggestedCategoryLimit());
        entity.setReallocationAmount(req.getReallocationAmount());
        entity.setExpectedSavingAmount(expectedSaving);
        entity.setStartDate(startDate);
        entity.setEndDate(endDate);
        entity.setBaselineDailyRate(baselineDailyRate);
        entity.setBaselineMonthSpent((double) Math.round(plan.getMonthSpent()));
        entity.setBaselineProjectedExpense((double) Math.round(plan.getProjectedMonthExpense()));
        entity.setBaselineOverrun((double) Math.round(Math.max(plan.getOverrunAmount(), plan.getProjectedOverrun())));
        entity.setStatus("ACTIVE");

        ProtectionCommitment saved = commitmentRepository.save(entity);
        var report = effectivenessService.buildUserReport(userId, allTx, today);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("commitmentId", saved.getId());
        out.put("effectivenessReport", report);
        return ResponseEntity.ok(out);
    }

    @PostMapping("/apply-smart-budgets")
    @Transactional
    public ResponseEntity<?> applySmartBudgets(@RequestBody ApplySmartBudgetsRequest req) {
        if (req.getItems() == null || req.getItems().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Danh sách hạn mức gợi ý đang trống"));
        }

        User owner = currentUserService.getCurrentUser();
        Long userId = owner.getId();
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        YearMonth currentYm = YearMonth.from(today);
        YearMonth baseYm = parseYearMonthOrCurrent(req.getTargetMonth(), currentYm);
        boolean nextMonth = req.getForNextMonth() == null || Boolean.TRUE.equals(req.getForNextMonth());
        YearMonth effectiveYm = nextMonth ? baseYm.plusMonths(1) : baseYm;
        if (effectiveYm.isBefore(currentYm)) {
            effectiveYm = currentYm;
        }
        String effectiveYmStr = effectiveYm.format(YM_FMT);

        int updatedCount = 0;
        double sumVariableLimits = 0.0;
        for (SmartBudgetItem item : req.getItems()) {
            if (item == null || item.getCategoryId() == null || item.getSuggestedLimit() == null || item.getSuggestedLimit() < 0) {
                continue;
            }
            Category updated = applyPersonalCategoryLimit(owner, item.getCategoryId(), item.getSuggestedLimit(), null);
            if (updated != null) {
                updatedCount++;
                if (!cashflowProtectionService.isFixedEssentialCategory(updated.getName())) {
                    sumVariableLimits += updated.getBudgetLimit() != null ? updated.getBudgetLimit() : 0.0;
                }
            }
        }

        if (req.getMonthlyBudgetLimit() != null && req.getMonthlyBudgetLimit() > 0) {
            owner.setMonthlyBudgetLimit(Math.round(req.getMonthlyBudgetLimit() * 100.0) / 100.0);
            userRepository.save(owner);
        }

        List<Transaction> allTx = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
        ProtectionCommitment probe = ProtectionCommitment.builder()
                .actionCode("APPLY_SMART_CATEGORY_BUDGETS")
                .build();
        double baselineDaily = computeFairBaselineDailyRate(allTx, probe, effectiveYm, currentYm, today);
        double targetDailyCap = sumVariableLimits > 0
                ? Math.round(Math.max(80_000.0, sumVariableLimits / effectiveYm.lengthOfMonth()))
                : Math.round(baselineDaily * 0.85);
        LocalDate startDate = effectiveYm.isAfter(currentYm) ? effectiveYm.atDay(1) : today;
        LocalDate endDate = effectiveYm.atEndOfMonth();
        int windowDays = Math.max(1, (int) ChronoUnit.DAYS.between(startDate, endDate) + 1);
        double expectedSave = Math.round(Math.max(100_000.0, (baselineDaily - targetDailyCap) * windowDays));

        ProtectionCommitment entity = commitmentRepository
                .findByUserIdAndTargetMonthOrderByCreatedAtDescIdDesc(userId, effectiveYmStr)
                .stream()
                .filter(c -> "ACTIVE".equalsIgnoreCase(c.getStatus())
                        && "APPLY_SMART_CATEGORY_BUDGETS".equalsIgnoreCase(c.getActionCode()))
                .findFirst()
                .orElseGet(() -> ProtectionCommitment.builder()
                        .user(owner)
                        .createdAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                        .build());

        entity.setTargetMonth(effectiveYmStr);
        entity.setActionCode("APPLY_SMART_CATEGORY_BUDGETS");
        entity.setTitle("Áp dụng bộ hạn mức định lượng cho " + updatedCount + " danh mục");
        entity.setDetail("Phân bổ hạn mức chi tiêu theo hệ số biến thiên (CV) và sàn sinh hoạt P25 lịch sử cho kỳ " + effectiveYmStr + ".");
        entity.setMetricFormula("Phân bổ trọng số w_i theo CV lịch sử & trừ 10% quỹ đệm dự phòng");
        entity.setFeasibilityScore(89);
        entity.setTargetDailyCap(targetDailyCap);
        entity.setTargetCategoryLimit(sumVariableLimits);
        entity.setExpectedSavingAmount(expectedSave);
        entity.setStartDate(startDate);
        entity.setEndDate(endDate);
        entity.setBaselineDailyRate(baselineDaily);
        entity.setBaselineMonthSpent(0.0);
        entity.setBaselineProjectedExpense((double) Math.round(baselineDaily * effectiveYm.lengthOfMonth()));
        entity.setBaselineOverrun(expectedSave);
        entity.setStatus("ACTIVE");

        commitmentRepository.save(entity);
        var report = effectivenessService.buildUserReport(userId, allTx, today);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("updatedCount", updatedCount);
        out.put("effectivenessReport", report);
        return ResponseEntity.ok(out);
    }

    @PostMapping("/commitments/{id}/complete")
    @Transactional
    public ResponseEntity<?> completeCommitment(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        ProtectionCommitment entity = commitmentRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entity == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy cam kết bảo vệ dòng tiền"));
        }
        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        if (entity.getEndDate() != null && today.isBefore(entity.getEndDate()) && !today.isBefore(entity.getStartDate())) {
            entity.setEndDate(today);
        }
        entity.setStatus("COMPLETED");
        entity.setEvaluatedAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE));
        commitmentRepository.save(entity);

        List<Transaction> allTx = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
        return ResponseEntity.ok(effectivenessService.buildUserReport(userId, allTx, today));
    }

    @DeleteMapping("/commitments/{id}")
    @Transactional
    public ResponseEntity<?> deleteCommitment(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        ProtectionCommitment entity = commitmentRepository.findByIdAndUserId(id, userId).orElse(null);
        if (entity == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy cam kết bảo vệ dòng tiền"));
        }
        commitmentRepository.delete(entity);
        commitmentRepository.flush();

        LocalDate today = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        List<Transaction> allTx = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
        return ResponseEntity.ok(effectivenessService.buildUserReport(userId, allTx, today));
    }

    private Category applyPersonalCategoryLimit(User owner, Long catId, Double absoluteLimit, Double deltaLimit) {
        Category cat = categoryRepository.findById(catId).orElse(null);
        if (cat == null) return null;
        Long userId = owner.getId();
        if (cat.getUser() != null && !cat.getUser().getId().equals(userId)) {
            return null;
        }
        if ("INCOME".equalsIgnoreCase(cat.getType())) {
            return cat;
        }

        if (cat.getUser() == null) {
            String targetKey = Category.effectiveKey(cat);
            Category personalCopy = categoryRepository.findByUserIsNullOrUserId(userId).stream()
                    .filter(c -> c.getUser() != null && (
                            (c.getOverriddenDefaultId() != null && c.getOverriddenDefaultId().equals(cat.getId()))
                                    || Category.effectiveKey(c).equals(targetKey)
                    ))
                    .findFirst()
                    .orElseGet(() -> Category.builder()
                            .name(cat.getName())
                            .type(cat.getType())
                            .icon(cat.getIcon() != null ? cat.getIcon() : "tag")
                            .color(cat.getColor() != null ? cat.getColor() : "#1F5F5B")
                            .budgetLimit(cat.getBudgetLimit() != null ? cat.getBudgetLimit() : 0.0)
                            .overriddenDefaultId(cat.getId())
                            .user(owner)
                            .build());

            double base = personalCopy.getBudgetLimit() != null ? personalCopy.getBudgetLimit() : 0.0;
            double next = absoluteLimit != null
                    ? Math.max(0.0, absoluteLimit)
                    : Math.max(0.0, base + (deltaLimit != null ? deltaLimit : 0.0));
            personalCopy.setOverriddenDefaultId(cat.getId());
            personalCopy.setBudgetLimit(Math.round(next * 100.0) / 100.0);

            Category saved = categoryRepository.save(personalCopy);
            transactionRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            categoryRuleRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            recurringTransactionRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            return saved;
        }

        double base = cat.getBudgetLimit() != null ? cat.getBudgetLimit() : 0.0;
        double next = absoluteLimit != null
                ? Math.max(0.0, absoluteLimit)
                : Math.max(0.0, base + (deltaLimit != null ? deltaLimit : 0.0));
        cat.setBudgetLimit(Math.round(next * 100.0) / 100.0);
        return categoryRepository.save(cat);
    }

    private double computeFairBaselineDailyRate(
            List<Transaction> allTx,
            ProtectionCommitment probe,
            YearMonth effectiveYm,
            YearMonth currentYm,
            LocalDate today
    ) {
        boolean weekendOnly = "WEEKEND_CAP".equalsIgnoreCase(probe.getActionCode());
        if (effectiveYm.equals(currentYm)) {
            int applicableElapsed = countApplicableWindowDays(currentYm.atDay(1), today, weekendOnly);
            double curSum = sumTrackedInMonthUpTo(allTx, probe, currentYm, today);
            if (applicableElapsed >= 2 && curSum > 0) {
                return Math.round(curSum / applicableElapsed);
            }
        }

        // Fall back to historical 3-month rate in the exact same tracked scope
        List<YearMonth> lookbackMonths = effectiveYm.isAfter(currentYm)
                ? List.of(currentYm, currentYm.minusMonths(1), currentYm.minusMonths(2))
                : List.of(currentYm.minusMonths(1), currentYm.minusMonths(2), currentYm.minusMonths(3));
        Set<YearMonth> activeSet = new HashSet<>();
        double sumHist = 0.0;
        for (Transaction tx : allTx) {
            if (!effectivenessService.isTrackedExpense(tx, probe)) continue;
            LocalDate d = tx.getTransactionDate().toLocalDate();
            YearMonth ym = YearMonth.from(d);
            if (!lookbackMonths.contains(ym)) continue;
            if (ym.equals(currentYm) && d.isAfter(today)) continue;
            activeSet.add(ym);
            sumHist += tx.getAmount();
        }
        int totalUnits = 0;
        for (YearMonth ym : activeSet) {
            LocalDate endD = ym.equals(currentYm) ? today : ym.atEndOfMonth();
            totalUnits += countApplicableWindowDays(ym.atDay(1), endD, weekendOnly);
        }
        if (totalUnits > 0 && sumHist > 0) {
            return Math.round(sumHist / totalUnits);
        }
        return 300_000.0;
    }

    private double sumTrackedInMonthUpTo(
            List<Transaction> allTx,
            ProtectionCommitment probe,
            YearMonth ym,
            LocalDate maxDate
    ) {
        double sum = 0.0;
        for (Transaction tx : allTx) {
            if (!effectivenessService.isTrackedExpense(tx, probe)) continue;
            LocalDate d = tx.getTransactionDate().toLocalDate();
            if (YearMonth.from(d).equals(ym) && !d.isAfter(maxDate)) {
                sum += tx.getAmount();
            }
        }
        return sum;
    }

    private int countApplicableWindowDays(LocalDate start, LocalDate end, boolean weekendOnly) {
        if (end.isBefore(start)) return 1;
        long span = ChronoUnit.DAYS.between(start, end);
        int cnt = 0;
        for (long i = 0; i <= span; i++) {
            DayOfWeek dow = start.plusDays(i).getDayOfWeek();
            if (!weekendOnly || dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY) {
                cnt++;
            }
        }
        return Math.max(1, cnt);
    }

    private YearMonth parseYearMonthOrCurrent(String raw, YearMonth fallback) {
        if (raw != null && raw.matches("\\d{4}-\\d{2}")) {
            try {
                return YearMonth.parse(raw);
            } catch (Exception ignored) {
            }
        }
        return fallback;
    }
}
