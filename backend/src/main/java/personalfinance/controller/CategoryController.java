package personalfinance.controller;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import personalfinance.entity.Category;
import personalfinance.entity.User;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.CategoryRuleRepository;
import personalfinance.repository.RecurringTransactionRepository;
import personalfinance.repository.TransactionRepository;
import personalfinance.security.CurrentUserService;

import java.util.List;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/categories")
@RequiredArgsConstructor
public class CategoryController {

    private final CategoryRepository categoryRepository;
    private final TransactionRepository transactionRepository;
    private final CategoryRuleRepository categoryRuleRepository;
    private final RecurringTransactionRepository recurringTransactionRepository;
    private final CurrentUserService currentUserService;

    @GetMapping
    public ResponseEntity<List<Category>> getAllCategories() {
        Long userId = currentUserService.getCurrentUserId();
        return ResponseEntity.ok(Category.resolveEffectiveForUser(categoryRepository.findByUserIsNullOrUserId(userId)));
    }

    @Data
    public static class CategoryRequest {
        private String name;
        private String type;
        private String icon;
        private String color;
        private Double budgetLimit;
    }

    private static String sanitizeIcon(String rawIcon) {
        if (rawIcon == null) return null;
        String trimmed = rawIcon.trim().toLowerCase(Locale.ROOT);
        if (trimmed.isEmpty() || trimmed.length() > 50) return null;
        return trimmed.matches("^[a-z0-9-]+$") ? trimmed : null;
    }

    private static double normalizeBudgetLimit(Double rawLimit, String normType) {
        if ("INCOME".equals(normType) || rawLimit == null) return 0.0;
        if (!Double.isFinite(rawLimit) || rawLimit < 0) {
            throw new IllegalArgumentException("Hạn mức ngân sách không hợp lệ");
        }
        return Math.round(rawLimit * 100.0) / 100.0;
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> createCategory(@RequestBody CategoryRequest req) {
        String trimmedName = req.getName() != null ? req.getName().trim() : "";
        if (trimmedName.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên danh mục không được để trống"));
        }
        String normType = (req.getType() != null && "INCOME".equalsIgnoreCase(req.getType().trim())) ? "INCOME" : "EXPENSE";
        double limit = normalizeBudgetLimit(req.getBudgetLimit(), normType);

        User owner = currentUserService.getCurrentUser();
        Long userId = owner.getId();
        List<Category> existing = categoryRepository.findByUserIsNullOrUserId(userId);
        String candidateKey = normType + "|" + trimmedName.toLowerCase(Locale.ROOT);

        Category existingPersonal = existing.stream()
                .filter(c -> c.getUser() != null && Category.effectiveKey(c).equals(candidateKey))
                .findFirst()
                .orElse(null);
        if (existingPersonal != null) {
            return ResponseEntity.status(409).body(Map.of("message", "Danh mục \"" + trimmedName + "\" đã tồn tại"));
        }

        Category matchingDefault = existing.stream()
                .filter(c -> c.getUser() == null && Category.effectiveKey(c).equals(candidateKey))
                .findFirst()
                .orElse(null);

        String resolvedIcon = sanitizeIcon(req.getIcon());
        Category cat = Category.builder()
                .name(trimmedName)
                .type(normType)
                .icon(resolvedIcon != null
                        ? resolvedIcon
                        : (matchingDefault != null && matchingDefault.getIcon() != null ? matchingDefault.getIcon() : "tag"))
                .color(req.getColor() != null && !req.getColor().isBlank()
                        ? req.getColor().trim()
                        : (matchingDefault != null && matchingDefault.getColor() != null ? matchingDefault.getColor() : "#1F5F5B"))
                .budgetLimit(limit)
                .overriddenDefaultId(matchingDefault != null ? matchingDefault.getId() : null)
                .user(owner)
                .build();

        Category saved = categoryRepository.save(cat);
        if (matchingDefault != null && matchingDefault.getId() != null) {
            transactionRepository.reassignCategoryForUser(userId, matchingDefault.getId(), saved);
            categoryRuleRepository.reassignCategoryForUser(userId, matchingDefault.getId(), saved);
            recurringTransactionRepository.reassignCategoryForUser(userId, matchingDefault.getId(), saved);
        }
        return ResponseEntity.ok(saved);
    }

    @PutMapping("/{id}")
    @Transactional
    public ResponseEntity<?> updateCategory(@PathVariable Long id, @RequestBody CategoryRequest req) {
        User owner = currentUserService.getCurrentUser();
        Long userId = owner.getId();
        Category cat = categoryRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy danh mục"));
        if (cat.getUser() != null && !cat.getUser().getId().equals(userId)) {
            return ResponseEntity.status(403).body(Map.of("message", "Không có quyền sửa danh mục này"));
        }

        if (req.getName() != null && req.getName().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Tên danh mục không được để trống"));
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

            personalCopy.setOverriddenDefaultId(cat.getId());
            if (req.getName() != null) personalCopy.setName(req.getName().trim());
            if (req.getType() != null && !req.getType().isBlank()) {
                personalCopy.setType("INCOME".equalsIgnoreCase(req.getType().trim()) ? "INCOME" : "EXPENSE");
            }
            String reqIcon = sanitizeIcon(req.getIcon());
            if (reqIcon != null) personalCopy.setIcon(reqIcon);
            if (req.getColor() != null && !req.getColor().isBlank()) personalCopy.setColor(req.getColor().trim());
            if (req.getBudgetLimit() != null) {
                personalCopy.setBudgetLimit(normalizeBudgetLimit(req.getBudgetLimit(), personalCopy.getType()));
            } else if ("INCOME".equalsIgnoreCase(personalCopy.getType())) {
                personalCopy.setBudgetLimit(0.0);
            }

            Category saved = categoryRepository.save(personalCopy);
            transactionRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            categoryRuleRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            recurringTransactionRepository.reassignCategoryForUser(userId, cat.getId(), saved);
            return ResponseEntity.ok(saved);
        }

        if (req.getName() != null) cat.setName(req.getName().trim());
        if (req.getType() != null && !req.getType().isBlank()) {
            cat.setType("INCOME".equalsIgnoreCase(req.getType().trim()) ? "INCOME" : "EXPENSE");
        }
        String reqIcon = sanitizeIcon(req.getIcon());
        if (reqIcon != null) cat.setIcon(reqIcon);
        if (req.getColor() != null && !req.getColor().isBlank()) cat.setColor(req.getColor().trim());
        if (req.getBudgetLimit() != null) {
            cat.setBudgetLimit(normalizeBudgetLimit(req.getBudgetLimit(), cat.getType()));
        } else if ("INCOME".equalsIgnoreCase(cat.getType())) {
            cat.setBudgetLimit(0.0);
        }
        return ResponseEntity.ok(categoryRepository.save(cat));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteCategory(@PathVariable Long id) {
        Long userId = currentUserService.getCurrentUserId();
        Category cat = categoryRepository.findById(id).orElse(null);
        if (cat == null || (cat.getUser() != null && !cat.getUser().getId().equals(userId))) {
            return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy danh mục"));
        }
        if (cat.getUser() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Không thể xóa danh mục mặc định hệ thống"));
        }
        try {
            categoryRepository.delete(cat);
            categoryRepository.flush();
            return ResponseEntity.ok().build();
        } catch (DataIntegrityViolationException e) {
            return ResponseEntity.status(409).body(Map.of("message", "Không thể xóa danh mục đang có giao dịch, quy tắc hoặc khoản định kỳ liên kết"));
        }
    }
}
