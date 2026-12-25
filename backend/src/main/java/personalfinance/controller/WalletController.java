package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.User;
import personalfinance.entity.Wallet;
import personalfinance.repository.WalletRepository;
import personalfinance.security.CurrentUserService;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/wallets")
@RequiredArgsConstructor
public class WalletController {

    private final WalletRepository walletRepository;
    private final CurrentUserService currentUserService;

    @GetMapping
    public ResponseEntity<List<Wallet>> getAllWallets() {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(walletRepository.findByUserId(userId));
    }

    @Data
    public static class WalletRequest {
        private String name;
        private Double balance;
        private String type;
        private String status;
    }

    private static double validateFiniteBalance(Double balance) {
        if (balance == null) return 0.0;
        if (!Double.isFinite(balance)) {
            throw new IllegalArgumentException("Số dư ví không hợp lệ");
        }
        return Math.round(balance * 100.0) / 100.0;
    }

    @PostMapping
    public ResponseEntity<?> createWallet(@RequestBody WalletRequest request) {
        String name = request.getName() != null ? request.getName().trim() : "";
        if (name.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên ví không được để trống"));
        }
        double bal = validateFiniteBalance(request.getBalance());
        String type = request.getType() != null && !request.getType().isBlank()
                ? request.getType().trim().toUpperCase(Locale.ROOT)
                : "BANK";
        String status = request.getStatus() != null && "INACTIVE".equalsIgnoreCase(request.getStatus().trim())
                ? "INACTIVE"
                : "ACTIVE";

        User owner = currentUserService.getCurrentUser();
        Wallet wallet = Wallet.builder()
                .name(name)
                .balance(bal)
                .type(type)
                .status(status)
                .createdAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                .user(owner)
                .build();

        return ResponseEntity.ok(walletRepository.save(wallet));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateWallet(@PathVariable Long id, @RequestBody WalletRequest request) {
        Long userId = currentUserService.getCurrentUserId();
        Wallet wallet = walletRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy ví"));

        if (request.getName() != null) {
            String trimmed = request.getName().trim();
            if (trimmed.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Tên ví không được để trống"));
            }
            wallet.setName(trimmed);
        }
        if (request.getType() != null && !request.getType().isBlank()) {
            wallet.setType(request.getType().trim().toUpperCase(Locale.ROOT));
        }
        if (request.getBalance() != null) {
            wallet.setBalance(validateFiniteBalance(request.getBalance()));
        }
        if (request.getStatus() != null && !request.getStatus().isBlank()) {
            wallet.setStatus("INACTIVE".equalsIgnoreCase(request.getStatus().trim()) ? "INACTIVE" : "ACTIVE");
        }

        return ResponseEntity.ok(walletRepository.save(wallet));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteWallet(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        Wallet wallet = walletRepository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy ví"));
        try {
            walletRepository.delete(wallet);
            walletRepository.flush();
            return ResponseEntity.ok().build();
        } catch (DataIntegrityViolationException e) {
            return ResponseEntity.status(409).body(Map.of("message", "Không thể xóa ví đang có giao dịch hoặc khoản định kỳ liên kết"));
        }
    }
}
