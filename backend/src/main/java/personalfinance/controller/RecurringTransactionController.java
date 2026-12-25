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
import personalfinance.service.TransactionService;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/recurring")
@RequiredArgsConstructor
public class RecurringTransactionController {

    private static final Set<String> VALID_FREQUENCIES = Set.of("DAILY", "WEEKLY", "MONTHLY", "YEARLY");

    private final RecurringTransactionRepository recurringRepository;
    private final WalletRepository walletRepository;
    private final CategoryRepository categoryRepository;
    private final TransactionService transactionService;
    private final CurrentUserService currentUserService;

    @GetMapping
    public ResponseEntity<List<RecurringTransaction>> getAll() {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(recurringRepository.findByUserId(userId));
    }

    @Data
    public static class RecurringRequest {
        private String title;
        private Double amount;
        private String type;
        private String frequency;
        private String nextDueDate;
        private Long walletId;
        private Long categoryId;
        private Boolean active;
    }

    private static String normalizeFrequency(String raw) {
        if (raw == null || raw.isBlank()) return "MONTHLY";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!VALID_FREQUENCIES.contains(upper)) {
            throw new IllegalArgumentException("Chu kỳ lặp lại không hợp lệ");
        }
        return upper;
    }

    private static String normalizeType(String raw) {
        if (raw == null || raw.isBlank()) return "EXPENSE";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!"INCOME".equals(upper) && !"EXPENSE".equals(upper)) {
            throw new IllegalArgumentException("Khoản định kỳ chỉ hỗ trợ INCOME hoặc EXPENSE");
        }
        return upper;
    }

    @PostMapping
    public ResponseEntity<?> create(@RequestBody RecurringRequest req) {
        String title = req.getTitle() != null ? req.getTitle().trim() : "";
        if (title.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên khoản định kỳ không được để trống"));
        }
        if (req.getAmount() == null || !Double.isFinite(req.getAmount()) || req.getAmount() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền định kỳ phải lớn hơn 0"));
        }
        if (req.getWalletId() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn ví thanh toán cho khoản định kỳ"));
        }

        User owner = currentUserService.getCurrentUser();
        Wallet wallet = walletRepository.findByIdAndUserId(req.getWalletId(), owner.getId())
                .orElseThrow(() -> new IllegalArgumentException("Không tìm thấy ví thanh toán"));
        if (wallet.getStatus() != null && !"ACTIVE".equalsIgnoreCase(wallet.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Ví \"" + wallet.getName() + "\" đang ngừng sử dụng"));
        }

        String normType = normalizeType(req.getType());
        String normFreq = normalizeFrequency(req.getFrequency());

        Category cat = (req.getCategoryId() != null && req.getCategoryId() > 0)
                ? categoryRepository.findById(req.getCategoryId())
                    .filter(c -> (c.getUser() == null || c.getUser().getId().equals(owner.getId()))
                            && (c.getType() == null || c.getType().equalsIgnoreCase(normType)))
                    .orElse(null)
                : null;

        LocalDate due = (req.getNextDueDate() != null && !req.getNextDueDate().isBlank())
                ? LocalDate.parse(req.getNextDueDate().trim())
                : LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);

        RecurringTransaction item = RecurringTransaction.builder()
                .title(title)
                .amount(Math.round(req.getAmount() * 100.0) / 100.0)
                .type(normType)
                .frequency(normFreq)
                .nextDueDate(due)
                .active(req.getActive() == null || req.getActive())
                .wallet(wallet)
                .category(cat)
                .user(owner)
                .build();
        return ResponseEntity.ok(recurringRepository.save(item));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Long id, @RequestBody RecurringRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        RecurringTransaction item = recurringRepository.findById(id)
                .filter(r -> r.getUser() != null && r.getUser().getId().equals(userId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy khoản định kỳ"));

        if (req.getTitle() != null) {
            String title = req.getTitle().trim();
            if (title.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên khoản định kỳ không được để trống"));
            }
            item.setTitle(title);
        }
        if (req.getAmount() != null) {
            if (!Double.isFinite(req.getAmount()) || req.getAmount() <= 0) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số tiền định kỳ phải lớn hơn 0"));
            }
            item.setAmount(Math.round(req.getAmount() * 100.0) / 100.0);
        }
        if (req.getType() != null && !req.getType().isBlank()) {
            item.setType(normalizeType(req.getType()));
        }
        if (req.getFrequency() != null && !req.getFrequency().isBlank()) {
            item.setFrequency(normalizeFrequency(req.getFrequency()));
        }
        if (req.getNextDueDate() != null && !req.getNextDueDate().isBlank()) {
            item.setNextDueDate(LocalDate.parse(req.getNextDueDate().trim()));
        }
        if (req.getActive() != null) {
            item.setActive(req.getActive());
        }
        if (req.getWalletId() != null) {
            Wallet wallet = walletRepository.findByIdAndUserId(req.getWalletId(), userId)
                    .orElseThrow(() -> new IllegalArgumentException("Không tìm thấy ví thanh toán"));
            item.setWallet(wallet);
        }
        if (req.getCategoryId() != null) {
            String targetType = item.getType();
            item.setCategory(req.getCategoryId() > 0
                    ? categoryRepository.findById(req.getCategoryId())
                        .filter(c -> (c.getUser() == null || c.getUser().getId().equals(userId))
                                && (c.getType() == null || c.getType().equalsIgnoreCase(targetType)))
                        .orElse(null)
                    : null);
        }
        return ResponseEntity.ok(recurringRepository.save(item));
    }

    @PostMapping("/{id}/execute")
    @Transactional
    public ResponseEntity<?> executeNow(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        RecurringTransaction item = recurringRepository.findById(id)
                .filter(r -> r.getUser() != null && r.getUser().getId().equals(userId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy khoản định kỳ"));
        if (!Boolean.TRUE.equals(item.getActive())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Khoản định kỳ này đang tạm dừng"));
        }
        if (item.getWallet() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Khoản định kỳ này chưa chọn ví thanh toán"));
        }

        Long catId = item.getCategory() != null ? item.getCategory().getId() : null;
        transactionService.createTransaction(
                item.getWallet().getId(),
                null,
                catId,
                item.getType(),
                item.getAmount(),
                "[Định kỳ] " + item.getTitle(),
                userId
        );

        LocalDate current = item.getNextDueDate() != null
                ? item.getNextDueDate()
                : LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE);
        String freq = item.getFrequency() != null ? item.getFrequency().trim().toUpperCase(Locale.ROOT) : "MONTHLY";
        LocalDate next = switch (freq) {
            case "DAILY" -> current.plusDays(1);
            case "WEEKLY" -> current.plusWeeks(1);
            case "YEARLY" -> current.plusYears(1);
            default -> current.plusMonths(1);
        };
        item.setNextDueDate(next);
        return ResponseEntity.ok(recurringRepository.save(item));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        RecurringTransaction item = recurringRepository.findById(id)
                .filter(r -> r.getUser() != null && r.getUser().getId().equals(userId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy khoản định kỳ"));
        recurringRepository.delete(item);
        return ResponseEntity.ok().build();
    }
}
