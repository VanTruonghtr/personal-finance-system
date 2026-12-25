package personalfinance.service;

import org.junit.jupiter.api.Test;
import personalfinance.entity.Category;
import personalfinance.entity.RecurringTransaction;
import personalfinance.entity.Transaction;
import personalfinance.entity.Wallet;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class CashflowProtectionServiceTest {

    private final CashflowProtectionService service = new CashflowProtectionService();

    @Test
    void exceededBudgetGeneratesCurrentMitigationAndNextMonthSuggestions() {
        YearMonth ym = YearMonth.of(2026, 12);
        LocalDate today = LocalDate.of(2026, 12, 20);

        Wallet vcb = Wallet.builder().id(1L).name("Vietcombank").balance(8_000_000.0).status("ACTIVE").build();
        Category food = Category.builder().id(1L).name("Ăn uống").type("EXPENSE").budgetLimit(2_000_000.0).color("#D97742").build();
        Category fun = Category.builder().id(2L).name("Giải trí").type("EXPENSE").budgetLimit(1_500_000.0).color("#2B4C7E").build();

        List<Transaction> txs = List.of(
                // Current month: food exceeded (2.6M / 2M), fun surplus (200k / 1.5M)
                Transaction.builder().id(1L).type("EXPENSE").amount(2_600_000.0).category(food).wallet(vcb).transactionDate(LocalDateTime.of(2026, 12, 10, 12, 0)).build(),
                Transaction.builder().id(2L).type("EXPENSE").amount(200_000.0).category(fun).wallet(vcb).transactionDate(LocalDateTime.of(2026, 12, 12, 20, 0)).build(),
                // Previous 3 months showing chronic under-budgeting for food (~2.5M/month)
                Transaction.builder().id(3L).type("EXPENSE").amount(2_500_000.0).category(food).wallet(vcb).transactionDate(LocalDateTime.of(2026, 11, 15, 12, 0)).build(),
                Transaction.builder().id(4L).type("INCOME").amount(10_000_000.0).wallet(vcb).transactionDate(LocalDateTime.of(2026, 11, 5, 9, 0)).build()
        );

        CashflowProtectionService.CashflowProtectionPlan plan = service.buildProtectionPlan(
                ym, today, List.of(vcb), txs, List.of(food, fun), List.of(), 0.0
        );

        assertEquals("EXCEEDED", plan.getRiskLevel());
        assertTrue(plan.getExceededCategories().contains("Ăn uống"));
        assertTrue(plan.getCurrentMonthActions().stream().anyMatch(a -> "REALLOCATE_BUDGET".equals(a.getCode())));
        assertFalse(plan.getNextMonthSuggestedBudgets().isEmpty());
        assertTrue(plan.getNextMonthSuggestedBudgets().stream()
                .anyMatch(s -> "Ăn uống".equals(s.getCategoryName()) && "RAISE_REALISTIC".equals(s.getActionType())));
    }

    @Test
    void atRiskWithUpcomingRecurringReservesFixedBillInSafeDaily() {
        YearMonth ym = YearMonth.of(2026, 12);
        LocalDate today = LocalDate.of(2026, 12, 15);

        Wallet vcb = Wallet.builder().id(1L).name("Vietcombank").balance(12_000_000.0).status("ACTIVE").build();
        Category bills = Category.builder().id(1L).name("Nhà ở & Hóa đơn").type("EXPENSE").budgetLimit(3_000_000.0).build();
        Category food = Category.builder().id(2L).name("Ăn uống").type("EXPENSE").budgetLimit(3_000_000.0).build();

        List<Transaction> txs = List.of(
                Transaction.builder().id(1L).type("EXPENSE").amount(2_700_000.0).category(food).wallet(vcb).transactionDate(LocalDateTime.of(2026, 12, 10, 12, 0)).build(),
                Transaction.builder().id(2L).type("INCOME").amount(10_000_000.0).wallet(vcb).transactionDate(LocalDateTime.of(2026, 12, 1, 9, 0)).build()
        );
        RecurringTransaction rent = RecurringTransaction.builder()
                .id(1L)
                .title("Tiền trọ")
                .type("EXPENSE")
                .amount(2_000_000.0)
                .frequency("MONTHLY")
                .nextDueDate(LocalDate.of(2026, 12, 25))
                .active(true)
                .wallet(vcb)
                .category(bills)
                .build();

        CashflowProtectionService.CashflowProtectionPlan plan = service.buildProtectionPlan(
                ym, today, List.of(vcb), txs, List.of(bills, food), List.of(rent), 6_000_000.0
        );

        assertEquals("AT_RISK", plan.getRiskLevel());
        assertEquals(2_000_000.0, plan.getUpcomingRecurringInMonth());
        // Remaining discretionary = 6M - 2.7M - 2M = 1.3M over 17 days (inclusive of today 15..31) = 76,470/day
        assertEquals(76_470.0, plan.getProtectedSafeDaily());
        assertTrue(plan.getDailyCutNeeded() > 0);
        assertTrue(plan.getCurrentMonthActions().stream().anyMatch(a -> "LOCK_UPCOMING_RECURRING".equals(a.getCode())));
    }

    @Test
    void safeBudgetReportsSafeWithoutFalseOverrun() {
        YearMonth ym = YearMonth.of(2026, 12);
        LocalDate today = LocalDate.of(2026, 12, 20);

        Wallet cash = Wallet.builder().id(1L).name("Tiền mặt").balance(5_000_000.0).status("ACTIVE").build();
        Category food = Category.builder().id(1L).name("Ăn uống").type("EXPENSE").budgetLimit(4_000_000.0).build();

        List<Transaction> txs = List.of(
                Transaction.builder().id(1L).type("EXPENSE").amount(1_000_000.0).category(food).wallet(cash).transactionDate(LocalDateTime.of(2026, 12, 10, 12, 0)).build(),
                Transaction.builder().id(2L).type("INCOME").amount(8_000_000.0).wallet(cash).transactionDate(LocalDateTime.of(2026, 12, 2, 9, 0)).build()
        );

        CashflowProtectionService.CashflowProtectionPlan plan = service.buildProtectionPlan(
                ym, today, List.of(cash), txs, List.of(food), List.of(), 6_000_000.0
        );

        assertEquals("SAFE", plan.getRiskLevel());
        assertEquals(0.0, plan.getOverrunAmount());
        assertEquals(0.0, plan.getProjectedOverrun());
        assertTrue(plan.getProtectedSafeDaily() > 0);
    }
}
