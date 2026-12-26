package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Category;
import personalfinance.entity.DebtRecord;
import personalfinance.entity.User;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.DebtRecordRepository;
import personalfinance.security.CurrentUserService;
import personalfinance.service.TransactionService;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/debts")
@RequiredArgsConstructor
public class DebtController {

    private final DebtRecordRepository debtRecordRepository;
    private final CategoryRepository categoryRepository;
    private final TransactionService transactionService;
    private final CurrentUserService currentUserService;

    @Data
    public static class DebtRequest {
        private String type; // LEND | BORROW
        private String counterparty;
        private String title;
        private Double totalAmount;
        private Double paidAmount;
        private String dueDate;
        private String note;
        private Long syncWalletId; // optional: record initial cash movement on wallet
    }

    @Data
    public static class SplitBillRequest {
        private String title;
        private Double totalBillAmount;
        private List<String> participants;
        private Boolean includeSelf;
        private String dueDate;
        private String note;
        private Long payFromWalletId; // optional: deduct full bill from payer's wallet
        private Long categoryId;
    }

    @Data
    public static class SettleDebtRequest {
        private Double amount; // null or >= remaining -> full settlement
        private Long walletId; // optional: record repayment transaction on wallet
    }

    private static double roundMoney(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static LocalDate parseOptionalDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDate.parse(raw.trim().substring(0, Math.min(10, raw.trim().length())));
        } catch (Exception e) {
            throw new IllegalArgumentException("Định dạng hạn thanh toán không hợp lệ (cần yyyy-MM-dd)");
        }
    }

    private Long resolveFallbackCategoryId(Long userId, String txType) {
        List<Category> cats = Category.resolveEffectiveForUser(categoryRepository.findByUserIsNullOrUserId(userId));
        return cats.stream()
                .filter(c -> txType.equalsIgnoreCase(c.getType()))
                .sorted((a, b) -> {
                    boolean aOther = a.getName() != null && a.getName().toLowerCase(Locale.ROOT).contains("khác");
                    boolean bOther = b.getName() != null && b.getName().toLowerCase(Locale.ROOT).contains("khác");
                    return Boolean.compare(bOther, aOther);
                })
                .map(Category::getId)
                .findFirst()
                .orElse(null);
    }

    @GetMapping
    public ResponseEntity<List<DebtRecord>> getMyDebts() {
        Long userId = currentUserService.getCurrentUserId();
        List<DebtRecord> list = new ArrayList<>(debtRecordRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId));
        list.sort(Comparator
                .comparing((DebtRecord d) -> "SETTLED".equalsIgnoreCase(d.getStatus()) ? 1 : 0)
                .thenComparing(d -> d.getDueDate() != null ? d.getDueDate() : LocalDate.of(9999, 12, 31))
                .thenComparing(DebtRecord::getId, Comparator.reverseOrder()));
        return ResponseEntity.ok(list);
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> createDebt(@RequestBody DebtRequest req) {
        User owner = currentUserService.getCurrentUser();
        String counterparty = req.getCounterparty() != null ? req.getCounterparty().trim() : "";
        String title = req.getTitle() != null ? req.getTitle().trim() : "";
        if (counterparty.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập tên người vay / chủ nợ"));
        }
        if (title.isEmpty()) {
            title = ("BORROW".equalsIgnoreCase(req.getType()) ? "Khoản vay từ " : "Cho vay ") + counterparty;
        }
        if (req.getTotalAmount() == null || !Double.isFinite(req.getTotalAmount()) || req.getTotalAmount() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền phải lớn hơn 0"));
        }
        String normType = (req.getType() != null && "BORROW".equalsIgnoreCase(req.getType().trim())) ? "BORROW" : "LEND";
        double total = roundMoney(req.getTotalAmount());
        double paid = 0.0;
        if (req.getPaidAmount() != null) {
            if (!Double.isFinite(req.getPaidAmount()) || req.getPaidAmount() < 0 || req.getPaidAmount() > total) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số tiền đã trả không hợp lệ"));
            }
            paid = roundMoney(req.getPaidAmount());
        }

        DebtRecord record = DebtRecord.builder()
                .type(normType)
                .counterparty(counterparty)
                .title(title)
                .totalAmount(total)
                .paidAmount(paid)
                .dueDate(parseOptionalDate(req.getDueDate()))
                .status(paid >= total - 0.01 ? "SETTLED" : "OPEN")
                .note(req.getNote() != null ? req.getNote().trim() : null)
                .createdAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                .user(owner)
                .build();
        DebtRecord saved = debtRecordRepository.save(record);

        if (req.getSyncWalletId() != null && req.getSyncWalletId() > 0) {
            double netInitial = roundMoney(total - paid);
            if (netInitial > 0) {
                String txType = "LEND".equals(normType) ? "EXPENSE" : "INCOME";
                String prefix = "LEND".equals(normType) ? "[Cho vay] " : "[Đi vay] ";
                Long catId = resolveFallbackCategoryId(owner.getId(), txType);
                transactionService.createTransaction(
                        req.getSyncWalletId(),
                        null,
                        catId,
                        txType,
                        netInitial,
                        prefix + counterparty + " - " + title,
                        LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE),
                        owner.getId()
                );
            }
        }
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/split")
    @Transactional
    public ResponseEntity<?> createSplitBill(@RequestBody SplitBillRequest req) {
        User owner = currentUserService.getCurrentUser();
        String title = req.getTitle() != null ? req.getTitle().trim() : "";
        if (title.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập nội dung hóa đơn cần chia"));
        }
        if (req.getTotalBillAmount() == null || !Double.isFinite(req.getTotalBillAmount()) || req.getTotalBillAmount() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tổng hóa đơn phải lớn hơn 0"));
        }
        List<String> validPeople = new ArrayList<>();
        if (req.getParticipants() != null) {
            for (String p : req.getParticipants()) {
                if (p != null && !p.trim().isEmpty()) {
                    validPeople.add(p.trim());
                }
            }
        }
        if (validPeople.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng nhập ít nhất 1 người cùng chia hóa đơn"));
        }

        boolean includeSelf = req.getIncludeSelf() == null || req.getIncludeSelf();
        int divisor = validPeople.size() + (includeSelf ? 1 : 0);
        double totalBill = roundMoney(req.getTotalBillAmount());
        double sharePerPerson = Math.round(totalBill / divisor);
        if (sharePerPerson <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền chia mỗi người quá nhỏ"));
        }

        LocalDate due = parseOptionalDate(req.getDueDate());
        LocalDateTime now = LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE);

        if (req.getPayFromWalletId() != null && req.getPayFromWalletId() > 0) {
            Long catId = req.getCategoryId() != null && req.getCategoryId() > 0
                    ? req.getCategoryId()
                    : resolveFallbackCategoryId(owner.getId(), "EXPENSE");
            transactionService.createTransaction(
                    req.getPayFromWalletId(),
                    null,
                    catId,
                    "EXPENSE",
                    totalBill,
                    "[Trả bill nhóm] " + title + " (" + divisor + " người)",
                    now,
                    owner.getId()
            );
        }

        List<DebtRecord> created = new ArrayList<>();
        for (String person : validPeople) {
            DebtRecord record = DebtRecord.builder()
                    .type("LEND")
                    .counterparty(person)
                    .title("[Chia tiền] " + title)
                    .totalAmount(sharePerPerson)
                    .paidAmount(0.0)
                    .dueDate(due)
                    .status("OPEN")
                    .note(req.getNote() != null && !req.getNote().isBlank()
                            ? req.getNote().trim()
                            : String.format("Tổng bill %,.0f ₫ chia %d người", totalBill, divisor))
                    .createdAt(now)
                    .user(owner)
                    .build();
            created.add(debtRecordRepository.save(record));
        }

        return ResponseEntity.ok(Map.of(
                "createdCount", created.size(),
                "sharePerPerson", sharePerPerson,
                "divisor", divisor,
                "records", created
        ));
    }

    @PostMapping("/{id}/settle")
    @Transactional
    public ResponseEntity<?> settleDebt(@PathVariable Long id, @RequestBody(required = false) SettleDebtRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        DebtRecord record = debtRecordRepository.findByIdAndUserId(id, userId).orElse(null);
        if (record == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy khoản nợ này"));
        }
        double remaining = roundMoney(record.getTotalAmount() - record.getPaidAmount());
        if (remaining <= 0.009 || "SETTLED".equalsIgnoreCase(record.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Khoản này đã được tất toán trước đó"));
        }

        double payAmt = (req != null && req.getAmount() != null) ? req.getAmount() : remaining;
        if (!Double.isFinite(payAmt) || payAmt <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền thanh toán phải lớn hơn 0"));
        }
        if (payAmt > remaining + 0.01) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền thanh toán vượt quá số còn lại"));
        }
        payAmt = Math.min(remaining, roundMoney(payAmt));

        record.setPaidAmount(roundMoney(record.getPaidAmount() + payAmt));
        if (record.getPaidAmount() >= record.getTotalAmount() - 0.01) {
            record.setPaidAmount(record.getTotalAmount());
            record.setStatus("SETTLED");
        }
        DebtRecord saved = debtRecordRepository.save(record);

        if (req != null && req.getWalletId() != null && req.getWalletId() > 0) {
            boolean isLend = "LEND".equalsIgnoreCase(record.getType());
            String txType = isLend ? "INCOME" : "EXPENSE";
            String prefix = isLend ? "[Thu nợ] " : "[Trả nợ] ";
            Long catId = resolveFallbackCategoryId(userId, txType);
            transactionService.createTransaction(
                    req.getWalletId(),
                    null,
                    catId,
                    txType,
                    payAmt,
                    prefix + record.getCounterparty() + " - " + record.getTitle(),
                    LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE),
                    userId
            );
        }
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    @Transactional
    public ResponseEntity<?> updateDebt(@PathVariable Long id, @RequestBody DebtRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        DebtRecord record = debtRecordRepository.findByIdAndUserId(id, userId).orElse(null);
        if (record == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy khoản nợ này"));
        }
        if (req.getCounterparty() != null) {
            if (req.getCounterparty().trim().isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên người liên quan không được để trống"));
            }
            record.setCounterparty(req.getCounterparty().trim());
        }
        if (req.getTitle() != null && !req.getTitle().trim().isEmpty()) {
            record.setTitle(req.getTitle().trim());
        }
        if (req.getType() != null && !req.getType().isBlank()) {
            record.setType("BORROW".equalsIgnoreCase(req.getType().trim()) ? "BORROW" : "LEND");
        }
        if (req.getTotalAmount() != null) {
            if (!Double.isFinite(req.getTotalAmount()) || req.getTotalAmount() <= 0) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tổng số tiền phải lớn hơn 0"));
            }
            record.setTotalAmount(roundMoney(req.getTotalAmount()));
        }
        if (req.getPaidAmount() != null) {
            if (!Double.isFinite(req.getPaidAmount()) || req.getPaidAmount() < 0 || req.getPaidAmount() > record.getTotalAmount()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số tiền đã trả không hợp lệ"));
            }
            record.setPaidAmount(roundMoney(req.getPaidAmount()));
        } else if (record.getPaidAmount() > record.getTotalAmount()) {
            record.setPaidAmount(record.getTotalAmount());
        }
        if (req.getDueDate() != null) {
            record.setDueDate(req.getDueDate().isBlank() ? null : parseOptionalDate(req.getDueDate()));
        }
        if (req.getNote() != null) {
            record.setNote(req.getNote().trim());
        }
        record.setStatus(record.getPaidAmount() >= record.getTotalAmount() - 0.01 ? "SETTLED" : "OPEN");
        return ResponseEntity.ok(debtRecordRepository.save(record));
    }

    @DeleteMapping("/{id}")
    @Transactional
    public ResponseEntity<?> deleteDebt(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        DebtRecord record = debtRecordRepository.findByIdAndUserId(id, userId).orElse(null);
        if (record == null) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy khoản nợ này"));
        }
        debtRecordRepository.delete(record);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khoản ghi nợ"));
    }
}
