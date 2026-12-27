package personalfinance.service;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import personalfinance.entity.Category;
import personalfinance.entity.ProtectionCommitment;
import personalfinance.entity.Transaction;
import personalfinance.entity.Wallet;
import personalfinance.repository.ProtectionCommitmentRepository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ProtectionEffectivenessServiceTest {

    private final CashflowProtectionService cashflowService = new CashflowProtectionService();
    private final ProtectionCommitmentRepository mockRepo = Mockito.mock(ProtectionCommitmentRepository.class);
    private final ProtectionEffectivenessService effectivenessService =
            new ProtectionEffectivenessService(mockRepo, cashflowService);

    @Test
    void quantitativeProtectionSynthesizesSmartCategoryBudgetsWhenLimitsAreZero() {
        YearMonth ym = YearMonth.of(2026, 12);
        LocalDate today = LocalDate.of(2026, 12, 18); // Friday

        Wallet vcb = Wallet.builder().id(1L).name("Vietcombank").balance(25_000_000.0).status("ACTIVE").build();
        Category housing = Category.builder().id(10L).name("Nhà ở & Hóa đơn").type("EXPENSE").budgetLimit(0.0).build();
        Category food = Category.builder().id(11L).name("Ăn uống").type("EXPENSE").budgetLimit(0.0).build();
        Category shopping = Category.builder().id(12L).name("Mua sắm").type("EXPENSE").budgetLimit(0.0).build();

        List<Transaction> txs = List.of(
                // Fixed rent upfront on Dec 2
                Transaction.builder().id(1L).type("EXPENSE").amount(4_500_000.0).category(housing).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 12, 2, 9, 0)).build(),
                // Weekday variable spends
                Transaction.builder().id(2L).type("EXPENSE").amount(250_000.0).category(food).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 12, 3, 12, 0)).build(),
                Transaction.builder().id(3L).type("EXPENSE").amount(220_000.0).category(food).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 12, 8, 12, 0)).build(),
                Transaction.builder().id(4L).type("EXPENSE").amount(240_000.0).category(food).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 12, 10, 12, 0)).build(),
                // Weekend spikes (Dec 5 Sat, Dec 6 Sun, Dec 12 Sat, Dec 13 Sun) + Outlier shopping
                Transaction.builder().id(5L).type("EXPENSE").amount(1_800_000.0).category(food).wallet(vcb)
                        .description("Tiệc nướng cuối tuần").transactionDate(LocalDateTime.of(2026, 12, 6, 19, 0)).build(),
                Transaction.builder().id(6L).type("EXPENSE").amount(9_500_000.0).category(shopping).wallet(vcb)
                        .description("Mua màn hình rời").transactionDate(LocalDateTime.of(2026, 12, 13, 15, 0)).build(),
                // Historical months (Oct & Nov)
                Transaction.builder().id(7L).type("EXPENSE").amount(4_500_000.0).category(housing).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 11, 2, 9, 0)).build(),
                Transaction.builder().id(8L).type("EXPENSE").amount(5_200_000.0).category(food).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 11, 14, 12, 0)).build(),
                Transaction.builder().id(9L).type("EXPENSE").amount(2_400_000.0).category(shopping).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 11, 20, 16, 0)).build(),
                Transaction.builder().id(10L).type("EXPENSE").amount(4_500_000.0).category(housing).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 10, 2, 9, 0)).build(),
                Transaction.builder().id(11L).type("EXPENSE").amount(4_600_000.0).category(food).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 10, 14, 12, 0)).build(),
                Transaction.builder().id(12L).type("EXPENSE").amount(4_800_000.0).category(shopping).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 10, 20, 16, 0)).build(),
                Transaction.builder().id(13L).type("INCOME").amount(25_000_000.0).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 11, 5, 9, 0)).build(),
                Transaction.builder().id(14L).type("INCOME").amount(25_000_000.0).wallet(vcb)
                        .transactionDate(LocalDateTime.of(2026, 10, 5, 9, 0)).build()
        );

        CashflowProtectionService.CashflowProtectionPlan plan = cashflowService.buildProtectionPlan(
                ym, today, List.of(vcb), txs, List.of(housing, food, shopping), List.of(), 15_000_000.0
        );

        assertEquals("EXCEEDED", plan.getRiskLevel());
        assertNotNull(plan.getDiagnostics());
        assertEquals(4_500_000.0, plan.getDiagnostics().getFixedMonthSpent());
        assertTrue(plan.getDiagnostics().getWeekendMultiplier() >= 1.35);
        assertTrue(plan.getDiagnostics().getOutlierTxCount() >= 1);

        assertTrue(plan.getCurrentMonthActions().stream().anyMatch(a -> "CAP_DAILY_SPEND".equals(a.getCode()) && a.getFormulaNote() != null));
        assertTrue(plan.getCurrentMonthActions().stream().anyMatch(a -> "CATEGORY_CAP".equals(a.getCode()) && a.getFeasibilityScore() >= 42));
        assertTrue(plan.getCurrentMonthActions().stream().anyMatch(a -> "WEEKEND_CAP".equals(a.getCode())));

        // Even though category budgetLimit == 0, smart quantitative budgets are synthesized
        assertFalse(plan.getNextMonthSuggestedBudgets().isEmpty());
        assertTrue(plan.getNextMonthSuggestedBudgets().stream().allMatch(s -> "INIT_SMART_LIMIT".equals(s.getActionType()) && s.getSuggestedLimit() > 0));
    }

    @Test
    void effectivenessEvaluationMeasuresPreVsPostBurnRateComplianceAndTrajectory() {
        Category housing = Category.builder().id(10L).name("Nhà ở & Hóa đơn").type("EXPENSE").build();
        Category food = Category.builder().id(11L).name("Ăn uống").type("EXPENSE").build();

        ProtectionCommitment commitment = ProtectionCommitment.builder()
                .id(101L)
                .targetMonth("2026-10")
                .actionCode("CAP_DAILY_SPEND")
                .title("Khóa trần chi biến đổi ≤ 300.000 ₫/ngày")
                .feasibilityScore(85)
                .targetDailyCap(300_000.0)
                .expectedSavingAmount(1_000_000.0)
                .startDate(LocalDate.of(2026, 10, 16))
                .endDate(LocalDate.of(2026, 10, 20))
                .baselineDailyRate(500_000.0)
                .baselineMonthSpent(9_000_000.0)
                .baselineProjectedExpense(17_000_000.0)
                .baselineOverrun(2_000_000.0)
                .status("COMPLETED")
                .build();

        List<Transaction> txs = List.of(
                // Fixed bill inside window must be excluded from variable CAP_DAILY_SPEND evaluation
                Transaction.builder().id(1L).type("EXPENSE").amount(1_500_000.0).category(housing)
                        .transactionDate(LocalDateTime.of(2026, 10, 17, 9, 0)).build(),
                // 5 tracked variable days averaging 240,000/day (all <= 300,000 cap)
                Transaction.builder().id(2L).type("EXPENSE").amount(250_000.0).category(food)
                        .transactionDate(LocalDateTime.of(2026, 10, 16, 12, 0)).build(),
                Transaction.builder().id(3L).type("EXPENSE").amount(200_000.0).category(food)
                        .transactionDate(LocalDateTime.of(2026, 10, 17, 12, 0)).build(),
                Transaction.builder().id(4L).type("EXPENSE").amount(280_000.0).category(food)
                        .transactionDate(LocalDateTime.of(2026, 10, 18, 12, 0)).build(),
                Transaction.builder().id(5L).type("EXPENSE").amount(220_000.0).category(food)
                        .transactionDate(LocalDateTime.of(2026, 10, 19, 12, 0)).build(),
                Transaction.builder().id(6L).type("EXPENSE").amount(250_000.0).category(food)
                        .transactionDate(LocalDateTime.of(2026, 10, 20, 12, 0)).build()
        );

        ProtectionEffectivenessService.CommitmentEvaluationDto dto =
                effectivenessService.evaluateSingle(commitment, txs, LocalDate.of(2026, 10, 25));

        assertEquals(5, dto.getDaysTracked());
        assertEquals(5, dto.getCompliantDays());
        assertEquals(100.0, dto.getComplianceRatePct());
        assertEquals(240_000.0, dto.getActualPostDailyRate());
        assertEquals(-52.0, dto.getBurnRateDeltaPct());
        assertEquals(1_300_000.0, dto.getActualSavedAmount());
        assertEquals("HIGHLY_EFFECTIVE", dto.getVerdictCode());
        assertTrue(dto.getEffectivenessScore() >= 90);
        assertEquals(5, dto.getTrajectory().size());
        assertNull(dto.getAdaptiveNextDailyCap());
    }

    @Test
    void underperformingCommitmentTriggersAdaptiveRecalibration() {
        Category shopping = Category.builder().id(12L).name("Mua sắm").type("EXPENSE").build();

        ProtectionCommitment commitment = ProtectionCommitment.builder()
                .id(102L)
                .targetMonth("2026-11")
                .actionCode("CAP_DAILY_SPEND")
                .title("Hạ trần chi xuống 200.000 ₫/ngày")
                .targetDailyCap(200_000.0)
                .expectedSavingAmount(1_000_000.0)
                .startDate(LocalDate.of(2026, 11, 16))
                .endDate(LocalDate.of(2026, 11, 20))
                .baselineDailyRate(400_000.0)
                .baselineMonthSpent(8_000_000.0)
                .baselineProjectedExpense(16_000_000.0)
                .baselineOverrun(1_000_000.0)
                .status("COMPLETED")
                .build();

        List<Transaction> txs = List.of(
                Transaction.builder().id(1L).type("EXPENSE").amount(450_000.0).category(shopping)
                        .transactionDate(LocalDateTime.of(2026, 11, 16, 18, 0)).build(),
                Transaction.builder().id(2L).type("EXPENSE").amount(380_000.0).category(shopping)
                        .transactionDate(LocalDateTime.of(2026, 11, 17, 18, 0)).build(),
                Transaction.builder().id(3L).type("EXPENSE").amount(420_000.0).category(shopping)
                        .transactionDate(LocalDateTime.of(2026, 11, 18, 18, 0)).build(),
                Transaction.builder().id(4L).type("EXPENSE").amount(150_000.0).category(shopping)
                        .transactionDate(LocalDateTime.of(2026, 11, 19, 18, 0)).build(),
                Transaction.builder().id(5L).type("EXPENSE").amount(500_000.0).category(shopping)
                        .transactionDate(LocalDateTime.of(2026, 11, 20, 18, 0)).build()
        );

        ProtectionEffectivenessService.CommitmentEvaluationDto dto =
                effectivenessService.evaluateSingle(commitment, txs, LocalDate.of(2026, 11, 25));

        assertEquals("NEEDS_ADJUSTMENT", dto.getVerdictCode());
        assertEquals(1, dto.getCompliantDays());
        assertNotNull(dto.getAdaptiveNextDailyCap());
        assertTrue(dto.getAdaptiveNextDailyCap() > 200_000.0);
        assertTrue(dto.getPostMortemSummary().contains("20/11"));
    }
}
