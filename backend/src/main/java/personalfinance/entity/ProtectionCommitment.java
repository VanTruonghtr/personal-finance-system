package personalfinance.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "protection_commitments")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProtectionCommitment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "target_month", nullable = false, length = 10)
    private String targetMonth; // YYYY-MM

    @Column(name = "action_code", nullable = false, length = 50)
    private String actionCode; // CAP_DAILY_SPEND | CATEGORY_CAP | REALLOCATE_BUDGET | WEEKEND_CAP | NEXT_MONTH_BUDGET | APPLY_SMART_CATEGORY_BUDGETS

    @Column(nullable = false, length = 220)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String detail;

    @Column(name = "metric_formula", length = 350)
    private String metricFormula;

    @Column(name = "feasibility_score")
    private Integer feasibilityScore;

    @Column(name = "target_category_id")
    private Long targetCategoryId;

    @Column(name = "target_category_name", length = 120)
    private String targetCategoryName;

    @Column(name = "source_category_id")
    private Long sourceCategoryId;

    @Column(name = "source_category_name", length = 120)
    private String sourceCategoryName;

    @Column(name = "target_daily_cap")
    private Double targetDailyCap;

    @Column(name = "target_category_limit")
    private Double targetCategoryLimit;

    @Column(name = "reallocation_amount")
    private Double reallocationAmount;

    @Column(name = "expected_saving_amount", nullable = false)
    private Double expectedSavingAmount;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    @Column(name = "baseline_daily_rate", nullable = false)
    private Double baselineDailyRate;

    @Column(name = "baseline_month_spent", nullable = false)
    private Double baselineMonthSpent;

    @Column(name = "baseline_projected_expense", nullable = false)
    private Double baselineProjectedExpense;

    @Column(name = "baseline_overrun", nullable = false)
    private Double baselineOverrun;

    @Column(nullable = false, length = 24)
    private String status; // ACTIVE | COMPLETED | CANCELLED

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "evaluated_at")
    private LocalDateTime evaluatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    @JsonIgnore
    private User user;
}
