package personalfinance.service;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.ProtectionCommitment;
import personalfinance.entity.Transaction;
import personalfinance.repository.ProtectionCommitmentRepository;

import java.text.NumberFormat;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ProtectionEffectivenessService {

    private static final DateTimeFormatter DM_FMT = DateTimeFormatter.ofPattern("dd/MM");

    private final ProtectionCommitmentRepository commitmentRepository;
    private final CashflowProtectionService cashflowProtectionService;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DailyCheckPoint {
        private String date;     // YYYY-MM-DD
        private String label;    // dd/MM
        private double spent;
        private double cap;
        private boolean compliant;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TrajectoryPoint {
        private String date;
        private String label;              // dd/MM
        private double baselineCumulative; // Quỹ đạo cũ nếu không áp dụng
        private double actualCumulative;   // Chi tiêu thực tế sau áp dụng
        private double targetCapCumulative;// Trần cam kết mục tiêu
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CommitmentEvaluationDto {
        private Long id;
        private String targetMonth;
        private String actionCode;
        private String title;
        private String detail;
        private String metricFormula;
        private int feasibilityScore;
        private String status; // ACTIVE | COMPLETED | CANCELLED

        private Long targetCategoryId;
        private String targetCategoryName;
        private String sourceCategoryName;

        private String startDate;
        private String endDate;
        private int daysTracked;
        private int totalWindowDays;

        private double baselineDailyRate;
        private double actualPostDailyRate;
        private double burnRateDeltaPct; // negative = improved (reduced daily spend)

        private double targetDailyCap;
        private double counterfactualSpend;
        private double actualPostSpent;
        private double actualSavedAmount; // positive = protected cashflow vs baseline trajectory
        private double expectedSavingAmount;
        private double goalAttainmentPct;

        private int compliantDays;
        private double complianceRatePct;

        private int effectivenessScore; // 0..100
        private String verdictCode;     // HIGHLY_EFFECTIVE | PARTIALLY_EFFECTIVE | NEEDS_ADJUSTMENT | EARLY_TRACKING
        private String verdictLabel;
        private String postMortemSummary;
        private Double adaptiveNextDailyCap;

        private List<DailyCheckPoint> dailyStrip;
        private List<TrajectoryPoint> trajectory;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EffectivenessReportResponse {
        private int totalCommitments;
        private int activeCount;
        private int completedCount;
        private int effectiveCount;

        private double totalActualSaved;
        private double avgComplianceRatePct;
        private double avgBurnReductionPct;
        private int avgEffectivenessScore;

        private String adaptiveConclusion;
        private Long featuredCommitmentId;
        private String featuredTitle;
        private List<TrajectoryPoint> featuredTrajectory;

        private List<CommitmentEvaluationDto> activeCommitments;
        private List<CommitmentEvaluationDto> historyCommitments;
        private List<CommitmentEvaluationDto> allEvaluations;
    }

    /**
     * Checks whether an EXPENSE transaction belongs to the measurement scope of a commitment.
     * Pre-intervention baseline and post-intervention tracking ALWAYS share this exact filter
     * so comparisons are strictly apples-to-apples (e.g., variable spend vs variable spend,
     * category spend vs category spend, weekend spend vs weekend spend).
     */
    public boolean isTrackedExpense(Transaction tx, ProtectionCommitment c) {
        if (tx == null || tx.getTransactionDate() == null || tx.getAmount() == null) return false;
        if (!"EXPENSE".equalsIgnoreCase(tx.getType())) return false;

        String code = c.getActionCode() != null ? c.getActionCode() : "";
        String catName = tx.getCategory() != null ? tx.getCategory().getName() : null;
        Long catId = tx.getCategory() != null ? tx.getCategory().getId() : null;

        if ("CATEGORY_CAP".equalsIgnoreCase(code) || "REALLOCATE_BUDGET".equalsIgnoreCase(code)) {
            if (c.getTargetCategoryId() != null && c.getTargetCategoryId().equals(catId)) {
                return true;
            }
            if (c.getTargetCategoryName() != null && catName != null) {
                return cashflowProtectionService.normalizeAscii(c.getTargetCategoryName())
                        .equals(cashflowProtectionService.normalizeAscii(catName));
            }
            return false;
        }

        if ("WEEKEND_CAP".equalsIgnoreCase(code)) {
            if (cashflowProtectionService.isFixedEssentialCategory(catName)) return false;
            DayOfWeek dow = tx.getTransactionDate().getDayOfWeek();
            return dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY;
        }

        // Default controllable daily/monthly tracking excludes upfront fixed housing/utility bills
        return !cashflowProtectionService.isFixedEssentialCategory(catName);
    }

    public EffectivenessReportResponse buildUserReport(Long userId, List<Transaction> allTx, LocalDate referenceToday) {
        if (referenceToday == null) {
            referenceToday = LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        }
        List<ProtectionCommitment> records = commitmentRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId);
        List<CommitmentEvaluationDto> activeList = new ArrayList<>();
        List<CommitmentEvaluationDto> historyList = new ArrayList<>();
        List<CommitmentEvaluationDto> allEvaluated = new ArrayList<>();

        for (ProtectionCommitment rec : records) {
            if ("CANCELLED".equalsIgnoreCase(rec.getStatus())) continue;
            // Auto-complete expired commitments when their window has ended
            if ("ACTIVE".equalsIgnoreCase(rec.getStatus()) && rec.getEndDate() != null && referenceToday.isAfter(rec.getEndDate())) {
                rec.setStatus("COMPLETED");
                rec.setEvaluatedAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE));
                commitmentRepository.save(rec);
            }
            CommitmentEvaluationDto dto = evaluateSingle(rec, allTx, referenceToday);
            allEvaluated.add(dto);
            if ("ACTIVE".equalsIgnoreCase(dto.getStatus())) {
                activeList.add(dto);
            } else {
                historyList.add(dto);
            }
        }

        int total = allEvaluated.size();
        int effectiveCnt = 0;
        double totalSaved = 0.0;
        double sumCompliance = 0.0;
        double sumBurnReduction = 0.0;
        int sumScore = 0;
        int scoredCount = 0;

        for (CommitmentEvaluationDto e : allEvaluated) {
            if (e.getActualSavedAmount() > 0) {
                totalSaved += e.getActualSavedAmount();
            }
            if (!"EARLY_TRACKING".equals(e.getVerdictCode())) {
                scoredCount++;
                sumCompliance += e.getComplianceRatePct();
                sumBurnReduction += (-e.getBurnRateDeltaPct()); // positive = % reduction
                sumScore += e.getEffectivenessScore();
                if (e.getEffectivenessScore() >= 65) {
                    effectiveCnt++;
                }
            }
        }

        double avgCompliance = scoredCount > 0 ? Math.round((sumCompliance / scoredCount) * 10.0) / 10.0 : 0.0;
        double avgBurnReduction = scoredCount > 0 ? Math.round((sumBurnReduction / scoredCount) * 10.0) / 10.0 : 0.0;
        int avgScore = scoredCount > 0 ? (int) Math.round((double) sumScore / scoredCount) : 0;

        // Pick featured commitment for main Before/After chart (prefer active with >= 3 days tracked, else latest completed)
        CommitmentEvaluationDto featured = activeList.stream()
                .filter(e -> e.getDaysTracked() >= 3)
                .findFirst()
                .orElse(historyList.isEmpty() ? (activeList.isEmpty() ? null : activeList.get(0)) : historyList.get(0));

        String adaptiveConclusion = buildOverallConclusion(total, activeList.size(), effectiveCnt, scoredCount, totalSaved, avgCompliance, avgBurnReduction, avgScore);

        return EffectivenessReportResponse.builder()
                .totalCommitments(total)
                .activeCount(activeList.size())
                .completedCount(historyList.size())
                .effectiveCount(effectiveCnt)
                .totalActualSaved(Math.round(totalSaved))
                .avgComplianceRatePct(avgCompliance)
                .avgBurnReductionPct(avgBurnReduction)
                .avgEffectivenessScore(avgScore)
                .adaptiveConclusion(adaptiveConclusion)
                .featuredCommitmentId(featured != null ? featured.getId() : null)
                .featuredTitle(featured != null ? featured.getTitle() + " (Kỳ " + formatMonthVN(featured.getTargetMonth()) + ")" : null)
                .featuredTrajectory(featured != null ? featured.getTrajectory() : List.of())
                .activeCommitments(activeList)
                .historyCommitments(historyList)
                .allEvaluations(allEvaluated)
                .build();
    }

    public CommitmentEvaluationDto evaluateSingle(ProtectionCommitment c, List<Transaction> allTx, LocalDate referenceToday) {
        LocalDate start = c.getStartDate() != null ? c.getStartDate() : referenceToday;
        LocalDate end = c.getEndDate() != null ? c.getEndDate() : start.plusDays(14);
        if (end.isBefore(start)) end = start;

        boolean isWeekendMode = "WEEKEND_CAP".equalsIgnoreCase(c.getActionCode());
        LocalDate evalEnd = referenceToday.isBefore(end) ? referenceToday : end;
        boolean notStartedYet = evalEnd.isBefore(start);

        Map<LocalDate, Double> dailySpendMap = new HashMap<>();
        if (allTx != null && !notStartedYet) {
            for (Transaction tx : allTx) {
                if (!isTrackedExpense(tx, c)) continue;
                LocalDate d = tx.getTransactionDate().toLocalDate();
                if (!d.isBefore(start) && !d.isAfter(evalEnd)) {
                    dailySpendMap.merge(d, tx.getAmount(), Double::sum);
                }
            }
        }

        double baselineDaily = c.getBaselineDailyRate() != null && c.getBaselineDailyRate() > 0
                ? c.getBaselineDailyRate()
                : 350_000.0;
        double dailyCap = c.getTargetDailyCap() != null && c.getTargetDailyCap() > 0
                ? c.getTargetDailyCap()
                : Math.round(baselineDaily * 0.78);

        int totalWindowUnits = countApplicableDays(start, end, isWeekendMode);
        int trackedUnits = notStartedYet ? 0 : countApplicableDays(start, evalEnd, isWeekendMode);

        List<DailyCheckPoint> allCheckPoints = new ArrayList<>();
        List<TrajectoryPoint> trajectory = new ArrayList<>();
        double cumBaseline = 0.0;
        double cumActual = 0.0;
        double cumCap = 0.0;
        int compliantCnt = 0;

        if (!notStartedYet) {
            long spanDays = ChronoUnit.DAYS.between(start, evalEnd);
            for (long i = 0; i <= spanDays; i++) {
                LocalDate cur = start.plusDays(i);
                DayOfWeek dow = cur.getDayOfWeek();
                boolean applicable = !isWeekendMode || dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY;
                if (!applicable) continue;

                double daySpent = dailySpendMap.getOrDefault(cur, 0.0);
                boolean ok = daySpent <= dailyCap + 1_000.0; // 1k rounding tolerance
                if (ok) compliantCnt++;

                cumBaseline += baselineDaily;
                cumActual += daySpent;
                cumCap += dailyCap;

                String label = cur.format(DM_FMT);
                allCheckPoints.add(DailyCheckPoint.builder()
                        .date(cur.toString())
                        .label(label)
                        .spent(Math.round(daySpent))
                        .cap(Math.round(dailyCap))
                        .compliant(ok)
                        .build());

                trajectory.add(TrajectoryPoint.builder()
                        .date(cur.toString())
                        .label(label)
                        .baselineCumulative(Math.round(cumBaseline))
                        .actualCumulative(Math.round(cumActual))
                        .targetCapCumulative(Math.round(cumCap))
                        .build());
            }
        }

        List<DailyCheckPoint> recentStrip = allCheckPoints.size() > 14
                ? new ArrayList<>(allCheckPoints.subList(allCheckPoints.size() - 14, allCheckPoints.size()))
                : allCheckPoints;

        double actualPostDaily = trackedUnits > 0 ? cumActual / trackedUnits : 0.0;
        double burnDeltaPct = baselineDaily > 0 && trackedUnits > 0
                ? Math.round(((actualPostDaily - baselineDaily) / baselineDaily) * 1000.0) / 10.0
                : 0.0;
        double actualSaved = cumBaseline - cumActual;

        double expectedTotal = c.getExpectedSavingAmount() != null && c.getExpectedSavingAmount() > 0
                ? c.getExpectedSavingAmount()
                : Math.max(50_000.0, (baselineDaily - dailyCap) * Math.max(1, totalWindowUnits));
        double proratedExpected = totalWindowUnits > 0
                ? expectedTotal * ((double) Math.max(1, trackedUnits) / totalWindowUnits)
                : expectedTotal;

        double goalAttainmentPct = proratedExpected > 0 && trackedUnits > 0
                ? Math.max(0.0, Math.min(150.0, Math.round((actualSaved / proratedExpected) * 1000.0) / 10.0))
                : 0.0;
        double compliancePct = trackedUnits > 0
                ? Math.round((compliantCnt * 1000.0) / trackedUnits) / 10.0
                : 0.0;

        // Burn-rate reduction score: full 100 if post daily <= dailyCap
        double requiredReduction = Math.max(1.0, baselineDaily - dailyCap);
        double achievedReduction = Math.max(0.0, baselineDaily - actualPostDaily);
        double burnReductionScore = Math.min(100.0, (achievedReduction / requiredReduction) * 100.0);

        int effectivenessScore = trackedUnits == 0
                ? 0
                : (int) Math.round(
                0.50 * Math.min(100.0, goalAttainmentPct)
                        + 0.30 * compliancePct
                        + 0.20 * burnReductionScore
        );

        String verdictCode;
        String verdictLabel;
        if (trackedUnits < 2 && "ACTIVE".equalsIgnoreCase(c.getStatus())) {
            verdictCode = "EARLY_TRACKING";
            verdictLabel = "Đang thu thập dữ liệu";
        } else if (effectivenessScore >= 80) {
            verdictCode = "HIGHLY_EFFECTIVE";
            verdictLabel = "Rất hiệu quả";
        } else if (effectivenessScore >= 55) {
            verdictCode = "PARTIALLY_EFFECTIVE";
            verdictLabel = "Hiệu quả một phần";
        } else {
            verdictCode = "NEEDS_ADJUSTMENT";
            verdictLabel = "Chưa đạt — Cần tinh chỉnh";
        }

        Double adaptiveNextCap = null;
        if ("NEEDS_ADJUSTMENT".equals(verdictCode) || "PARTIALLY_EFFECTIVE".equals(verdictCode)) {
            // Closed-loop adaptive re-calibration: halfway between actual post spend and strict cap
            adaptiveNextCap = Math.round(((dailyCap + Math.min(baselineDaily * 0.92, actualPostDaily)) / 2.0) / 10_000.0) * 10_000.0;
        }

        String postMortem = buildPostMortem(
                verdictCode, trackedUnits, baselineDaily, actualPostDaily, burnDeltaPct,
                actualSaved, compliantCnt, compliancePct, dailyCap, adaptiveNextCap, allCheckPoints
        );

        return CommitmentEvaluationDto.builder()
                .id(c.getId())
                .targetMonth(c.getTargetMonth())
                .actionCode(c.getActionCode())
                .title(c.getTitle())
                .detail(c.getDetail())
                .metricFormula(c.getMetricFormula())
                .feasibilityScore(c.getFeasibilityScore() != null ? c.getFeasibilityScore() : 82)
                .status(c.getStatus())
                .targetCategoryId(c.getTargetCategoryId())
                .targetCategoryName(c.getTargetCategoryName())
                .sourceCategoryName(c.getSourceCategoryName())
                .startDate(start.toString())
                .endDate(end.toString())
                .daysTracked(trackedUnits)
                .totalWindowDays(totalWindowUnits)
                .baselineDailyRate(Math.round(baselineDaily))
                .actualPostDailyRate(Math.round(actualPostDaily))
                .burnRateDeltaPct(burnDeltaPct)
                .targetDailyCap(Math.round(dailyCap))
                .counterfactualSpend(Math.round(cumBaseline))
                .actualPostSpent(Math.round(cumActual))
                .actualSavedAmount(Math.round(actualSaved))
                .expectedSavingAmount(Math.round(expectedTotal))
                .goalAttainmentPct(goalAttainmentPct)
                .compliantDays(compliantCnt)
                .complianceRatePct(compliancePct)
                .effectivenessScore(effectivenessScore)
                .verdictCode(verdictCode)
                .verdictLabel(verdictLabel)
                .postMortemSummary(postMortem)
                .adaptiveNextDailyCap(adaptiveNextCap)
                .dailyStrip(recentStrip)
                .trajectory(trajectory)
                .build();
    }

    public String formatEffectivenessForAiPrompt(EffectivenessReportResponse rep) {
        if (rep == null || rep.getTotalCommitments() == 0) return "";
        StringBuilder sb = new StringBuilder();
        sb.append("\n10. BÁO CÁO HIỆU QUẢ THỰC TẾ SAU KHI NGƯỜI DÙNG ÁP DỤNG ĐỀ XUẤT AI:\n");
        sb.append(String.format("- Tổng cam kết: %d (Đang chạy: %d, Đã hoàn tất: %d, Đạt hiệu quả: %d)\n",
                rep.getTotalCommitments(), rep.getActiveCount(), rep.getCompletedCount(), rep.getEffectiveCount()));
        sb.append(String.format("- Tổng tiền thực tế đã bảo vệ được (so với quỹ đạo cũ): %s | Tỷ lệ ngày tuân thủ TB: %.1f%% | Mức giảm nhịp chi/ngày TB: %.1f%% | Điểm hiệu quả TB: %d/100\n",
                formatVND(rep.getTotalActualSaved()), rep.getAvgComplianceRatePct(), rep.getAvgBurnReductionPct(), rep.getAvgEffectivenessScore()));
        for (CommitmentEvaluationDto e : rep.getAllEvaluations()) {
            sb.append(String.format("  * [%s | %s | Điểm %d/100 - %s] %s: Trước %s/ngày → Sau %s/ngày (%.1f%%), Bảo vệ thực tế %s, Tuân thủ %d/%d ngày. Nhận xét: %s\n",
                    e.getTargetMonth(), e.getStatus(), e.getEffectivenessScore(), e.getVerdictLabel(),
                    e.getTitle(), formatVND(e.getBaselineDailyRate()), formatVND(e.getActualPostDailyRate()),
                    e.getBurnRateDeltaPct(), formatVND(e.getActualSavedAmount()),
                    e.getCompliantDays(), e.getDaysTracked(), e.getPostMortemSummary()));
        }
        return sb.toString();
    }

    private int countApplicableDays(LocalDate start, LocalDate end, boolean weekendOnly) {
        if (end.isBefore(start)) return 0;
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

    private String buildPostMortem(
            String verdictCode,
            int trackedUnits,
            double baselineDaily,
            double actualPostDaily,
            double burnDeltaPct,
            double actualSaved,
            int compliantDays,
            double compliancePct,
            double dailyCap,
            Double adaptiveNextCap,
            List<DailyCheckPoint> points
    ) {
        if ("EARLY_TRACKING".equals(verdictCode)) {
            return "Cam kết vừa được kích hoạt. Hệ thống sẽ đối chiếu tự động từng giao dịch phát sinh mỗi ngày so với trần "
                    + formatVND(dailyCap) + "/ngày.";
        }
        DailyCheckPoint worstBreak = points.stream()
                .filter(p -> !p.isCompliant())
                .max(Comparator.comparingDouble(DailyCheckPoint::getSpent))
                .orElse(null);

        if ("HIGHLY_EFFECTIVE".equals(verdictCode)) {
            return String.format(
                    "Thực thi rất kỷ luật (%d/%d ngày giữ dưới trần, đạt %.0f%%). Nhịp chi giảm từ %s xuống %s/ngày (%.1f%%), giúp giữ lại thực tế +%s so với quỹ đạo trước khi áp dụng.",
                    compliantDays, trackedUnits, compliancePct,
                    formatVND(baselineDaily), formatVND(actualPostDaily), burnDeltaPct, formatVND(Math.max(0, actualSaved))
            );
        }
        if ("PARTIALLY_EFFECTIVE".equals(verdictCode)) {
            String breakInfo = worstBreak != null
                    ? " Ngày vượt mạnh nhất là " + worstBreak.getLabel() + " (" + formatVND(worstBreak.getSpent()) + ")."
                    : "";
            String tuneInfo = adaptiveNextCap != null
                    ? " Đề xuất vòng kế tiếp điều chỉnh trần sát thực tế hơn ở mức " + formatVND(adaptiveNextCap) + "/ngày để tăng tỷ lệ tuân thủ bền vững."
                    : "";
            return String.format(
                    "Đã hãm được nhịp chi %.1f%% (%s → %s/ngày) và giữ lại %s, tuy nhiên có %d/%d ngày vượt trần cam kết.%s%s",
                    Math.abs(burnDeltaPct), formatVND(baselineDaily), formatVND(actualPostDaily),
                    formatVND(Math.max(0, actualSaved)), trackedUnits - compliantDays, trackedUnits, breakInfo, tuneInfo
            );
        }
        String breakInfo = worstBreak != null
                ? " Điểm vỡ chính rơi vào ngày " + worstBreak.getLabel() + " (" + formatVND(worstBreak.getSpent()) + ")."
                : "";
        return String.format(
                "Nhịp chi sau áp dụng (%s/ngày) chưa giảm đạt kỳ vọng so với mốc cũ (%s/ngày).%s AI tự động hiệu chỉnh lại trần khả thi kỳ tới về %s/ngày kết hợp tách riêng giao dịch đột biến.",
                formatVND(actualPostDaily), formatVND(baselineDaily), breakInfo,
                formatVND(adaptiveNextCap != null ? adaptiveNextCap : dailyCap * 1.15)
        );
    }

    private String buildOverallConclusion(
            int total,
            int activeCnt,
            int effectiveCnt,
            int scoredCnt,
            double totalSaved,
            double avgCompliance,
            double avgBurnReduction,
            int avgScore
    ) {
        if (total == 0) {
            return "Chưa có đề xuất nào được cam kết thực hiện. Hãy bấm \"Cam kết & Áp dụng\" ở tab Đề xuất định lượng để hệ thống bắt đầu đo lường hiệu quả trước – sau trực tiếp trên dữ liệu giao dịch.";
        }
        if (scoredCnt == 0) {
            return "Đang theo dõi " + activeCnt + " cam kết mới kích hoạt. Báo cáo điểm hiệu quả và biểu đồ quỹ đạo sẽ tự động cập nhật theo từng ngày phát sinh giao dịch.";
        }
        return String.format(
                "Qua %d kế hoạch đã đo lường (%d/%d đạt hiệu quả tốt, điểm TB %d/100), việc áp dụng đề xuất AI giúp giảm trung bình %.1f%% nhịp chi biến đổi/ngày, duy trì %.1f%% số ngày tuân thủ trần và bảo vệ thực tế +%s so với quỹ đạo chi tiêu trước can thiệp.",
                scoredCnt, effectiveCnt, scoredCnt, avgScore, Math.max(0.0, avgBurnReduction), avgCompliance, formatVND(totalSaved)
        );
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
