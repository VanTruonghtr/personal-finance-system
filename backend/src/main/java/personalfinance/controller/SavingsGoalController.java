package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.SavingsGoal;
import personalfinance.entity.Transaction;
import personalfinance.entity.User;
import personalfinance.entity.Wallet;
import personalfinance.repository.SavingsGoalRepository;
import personalfinance.repository.TransactionRepository;
import personalfinance.repository.WalletRepository;
import personalfinance.security.CurrentUserService;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/goals")
@RequiredArgsConstructor
public class SavingsGoalController {

    private final SavingsGoalRepository goalRepository;
    private final WalletRepository walletRepository;
    private final TransactionRepository transactionRepository;
    private final CurrentUserService currentUserService;

    private static double roundMoney(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    @GetMapping
    public ResponseEntity<List<SavingsGoal>> getAllGoals() {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(goalRepository.findByUserId(userId));
    }

    @Data
    public static class GoalRequest {
        private String name;
        private Double targetAmount;
        private Double currentAmount;
        private String deadline;
        private String color;
    }

    @PostMapping
    public ResponseEntity<?> createGoal(@RequestBody GoalRequest req) {
        String name = req.getName() != null ? req.getName().trim() : "";
        if (name.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên mục tiêu không được để trống"));
        }
        if (req.getTargetAmount() == null || !Double.isFinite(req.getTargetAmount()) || req.getTargetAmount() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền mục tiêu phải lớn hơn 0"));
        }
        double current = req.getCurrentAmount() != null ? req.getCurrentAmount() : 0.0;
        if (!Double.isFinite(current) || current < 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền tích lũy ban đầu không hợp lệ"));
        }

        User owner = currentUserService.getCurrentUser();
        SavingsGoal goal = SavingsGoal.builder()
                .name(name)
                .targetAmount(roundMoney(req.getTargetAmount()))
                .currentAmount(roundMoney(current))
                .deadline(req.getDeadline() != null && !req.getDeadline().isBlank() ? LocalDate.parse(req.getDeadline().trim()) : null)
                .color(req.getColor() != null && !req.getColor().isBlank() ? req.getColor().trim() : "#1F5F5B")
                .user(owner)
                .build();
        return ResponseEntity.ok(goalRepository.save(goal));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateGoal(@PathVariable Long id, @RequestBody GoalRequest req) {
        Long userId = currentUserService.getCurrentUserId();
        SavingsGoal goal = goalRepository.findById(id)
                .filter(g -> g.getUser() != null && g.getUser().getId().equals(userId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy mục tiêu"));

        if (req.getName() != null) {
            String name = req.getName().trim();
            if (name.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên mục tiêu không được để trống"));
            }
            goal.setName(name);
        }
        if (req.getTargetAmount() != null) {
            if (!Double.isFinite(req.getTargetAmount()) || req.getTargetAmount() <= 0) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số tiền mục tiêu phải lớn hơn 0"));
            }
            goal.setTargetAmount(roundMoney(req.getTargetAmount()));
        }
        if (req.getCurrentAmount() != null) {
            if (!Double.isFinite(req.getCurrentAmount()) || req.getCurrentAmount() < 0) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số tiền hiện tại không hợp lệ"));
            }
            goal.setCurrentAmount(roundMoney(req.getCurrentAmount()));
        }
        if (req.getDeadline() != null) {
            goal.setDeadline(req.getDeadline().isBlank() ? null : LocalDate.parse(req.getDeadline().trim()));
        }
        if (req.getColor() != null && !req.getColor().isBlank()) {
            goal.setColor(req.getColor().trim());
        }
        return ResponseEntity.ok(goalRepository.save(goal));
    }

    @Data
    public static class DepositRequest {
        private Long walletId;
        private Double amount;
        private String action; // DEPOSIT hoặc WITHDRAW
    }

    @PostMapping("/{id}/contribute")
    @Transactional
    public ResponseEntity<?> contributeGoal(@PathVariable Long id, @RequestBody DepositRequest req) {
        if (req.getWalletId() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Vui lòng chọn ví thực hiện"));
        }
        if (req.getAmount() == null || !Double.isFinite(req.getAmount()) || req.getAmount() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Số tiền phải lớn hơn 0"));
        }
        String rawAction = req.getAction() != null ? req.getAction().trim().toUpperCase(Locale.ROOT) : "DEPOSIT";
        if (!"DEPOSIT".equals(rawAction) && !"WITHDRAW".equals(rawAction)) {
            return ResponseEntity.badRequest().body(Map.of("message", "Thao tác phải là DEPOSIT hoặc WITHDRAW"));
        }

        User owner = currentUserService.getCurrentUser();
        SavingsGoal goal = goalRepository.findById(id)
                .filter(g -> g.getUser() != null && g.getUser().getId().equals(owner.getId()))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy mục tiêu"));
        Wallet wallet = walletRepository.findByIdAndUserId(req.getWalletId(), owner.getId())
                .orElseThrow(() -> new RuntimeException("Không tìm thấy ví"));

        if (wallet.getStatus() != null && !"ACTIVE".equalsIgnoreCase(wallet.getStatus())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Ví \"" + wallet.getName() + "\" đang ngừng sử dụng"));
        }

        double val = roundMoney(req.getAmount());
        double walletBal = wallet.getBalance() != null ? wallet.getBalance() : 0.0;
        double goalCur = goal.getCurrentAmount() != null ? goal.getCurrentAmount() : 0.0;
        boolean isWithdraw = "WITHDRAW".equals(rawAction);

        if (isWithdraw) {
            if (goalCur < val) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số dư trong mục tiêu không đủ để rút"));
            }
            goal.setCurrentAmount(roundMoney(goalCur - val));
            wallet.setBalance(roundMoney(walletBal + val));
        } else {
            if (walletBal < val) {
                return ResponseEntity.badRequest().body(Map.of("message", "Số dư ví \"" + wallet.getName() + "\" không đủ để trích nạp vào mục tiêu"));
            }
            goal.setCurrentAmount(roundMoney(goalCur + val));
            wallet.setBalance(roundMoney(walletBal - val));
        }

        walletRepository.save(wallet);
        goalRepository.save(goal);

        Transaction tx = Transaction.builder()
                .type(isWithdraw ? "INCOME" : "EXPENSE")
                .amount(val)
                .description((isWithdraw ? "Rút từ mục tiêu: " : "Nạp vào mục tiêu: ") + goal.getName())
                .transactionDate(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                .wallet(wallet)
                .user(owner)
                .build();
        transactionRepository.save(tx);

        return ResponseEntity.ok(goal);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteGoal(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        SavingsGoal goal = goalRepository.findById(id)
                .filter(g -> g.getUser() != null && g.getUser().getId().equals(userId))
                .orElseThrow(() -> new RuntimeException("Không tìm thấy mục tiêu"));
        goalRepository.delete(goal);
        return ResponseEntity.ok().build();
    }
}
