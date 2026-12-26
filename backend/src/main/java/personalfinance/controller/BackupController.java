package personalfinance.controller;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.*;
import personalfinance.repository.*;
import personalfinance.security.CurrentUserService;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/backup")
@RequiredArgsConstructor
public class BackupController {

    private final CurrentUserService currentUserService;
    private final UserRepository userRepository;
    private final WalletRepository walletRepository;
    private final CategoryRepository categoryRepository;
    private final CategoryRuleRepository categoryRuleRepository;
    private final TransactionRepository transactionRepository;
    private final SavingsGoalRepository savingsGoalRepository;
    private final RecurringTransactionRepository recurringTransactionRepository;
    private final DebtRecordRepository debtRecordRepository;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class WalletDto {
        private Long id;
        private String name;
        private String type;
        private Double balance;
        private String status;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CategoryDto {
        private Long id;
        private String name;
        private String type;
        private String icon;
        private String color;
        private Double budgetLimit;
        private Long overriddenDefaultId;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RuleDto {
        private String keyword;
        private Integer priority;
        private String categoryName;
        private String categoryType;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TransactionDto {
        private Double amount;
        private String type;
        private String description;
        private String transactionDate;
        private String walletName;
        private String targetWalletName;
        private String categoryName;
        private String categoryType;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GoalDto {
        private String name;
        private Double targetAmount;
        private Double currentAmount;
        private String deadline;
        private String color;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RecurringDto {
        private String title;
        private Double amount;
        private String type;
        private String frequency;
        private String nextDueDate;
        private Boolean active;
        private String walletName;
        private String categoryName;
        private String categoryType;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DebtDto {
        private String type;
        private String counterparty;
        private String title;
        private Double totalAmount;
        private Double paidAmount;
        private String dueDate;
        private String status;
        private String note;
        private String createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class BackupPayload {
        private Integer schemaVersion;
        private String app;
        private String exportedAt;
        private String userEmail;
        private String fullName;
        private Double monthlyBudgetLimit;
        private List<WalletDto> wallets;
        private List<CategoryDto> personalCategories;
        private List<RuleDto> categoryRules;
        private List<TransactionDto> transactions;
        private List<GoalDto> savingsGoals;
        private List<RecurringDto> recurringTransactions;
        private List<DebtDto> debtRecords;
    }

    @Data
    public static class RestoreRequest {
        private String mode; // MERGE | REPLACE
        private BackupPayload backup;
    }

    @GetMapping("/export")
    public ResponseEntity<BackupPayload> exportBackup() {
        User user = currentUserService.getCurrentUser();
        Long userId = user.getId();

        List<WalletDto> wallets = walletRepository.findByUserId(userId).stream()
                .map(w -> WalletDto.builder()
                        .id(w.getId())
                        .name(w.getName())
                        .type(w.getType())
                        .balance(w.getBalance())
                        .status(w.getStatus())
                        .build())
                .toList();

        List<CategoryDto> personalCats = categoryRepository.findByUserIsNullOrUserId(userId).stream()
                .filter(c -> c.getUser() != null && c.getUser().getId().equals(userId))
                .map(c -> CategoryDto.builder()
                        .id(c.getId())
                        .name(c.getName())
                        .type(c.getType())
                        .icon(c.getIcon())
                        .color(c.getColor())
                        .budgetLimit(c.getBudgetLimit())
                        .overriddenDefaultId(c.getOverriddenDefaultId())
                        .build())
                .toList();

        List<RuleDto> rules = categoryRuleRepository.findByUserIdOrderByPriorityDescIdDesc(userId).stream()
                .map(r -> RuleDto.builder()
                        .keyword(r.getKeyword())
                        .priority(r.getPriority())
                        .categoryName(r.getCategory() != null ? r.getCategory().getName() : null)
                        .categoryType(r.getCategory() != null ? r.getCategory().getType() : null)
                        .build())
                .toList();

        List<TransactionDto> txs = transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId).stream()
                .map(t -> TransactionDto.builder()
                        .amount(t.getAmount())
                        .type(t.getType())
                        .description(t.getDescription())
                        .transactionDate(t.getTransactionDate() != null ? t.getTransactionDate().toString() : null)
                        .walletName(t.getWallet() != null ? t.getWallet().getName() : null)
                        .targetWalletName(t.getTargetWallet() != null ? t.getTargetWallet().getName() : null)
                        .categoryName(t.getCategory() != null ? t.getCategory().getName() : null)
                        .categoryType(t.getCategory() != null ? t.getCategory().getType() : null)
                        .build())
                .toList();

        List<GoalDto> goals = savingsGoalRepository.findByUserId(userId).stream()
                .map(g -> GoalDto.builder()
                        .name(g.getName())
                        .targetAmount(g.getTargetAmount())
                        .currentAmount(g.getCurrentAmount())
                        .deadline(g.getDeadline() != null ? g.getDeadline().toString() : null)
                        .color(g.getColor())
                        .build())
                .toList();

        List<RecurringDto> recurrings = recurringTransactionRepository.findByUserId(userId).stream()
                .map(r -> RecurringDto.builder()
                        .title(r.getTitle())
                        .amount(r.getAmount())
                        .type(r.getType())
                        .frequency(r.getFrequency())
                        .nextDueDate(r.getNextDueDate() != null ? r.getNextDueDate().toString() : null)
                        .active(r.getActive())
                        .walletName(r.getWallet() != null ? r.getWallet().getName() : null)
                        .categoryName(r.getCategory() != null ? r.getCategory().getName() : null)
                        .categoryType(r.getCategory() != null ? r.getCategory().getType() : null)
                        .build())
                .toList();

        List<DebtDto> debts = debtRecordRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId).stream()
                .map(d -> DebtDto.builder()
                        .type(d.getType())
                        .counterparty(d.getCounterparty())
                        .title(d.getTitle())
                        .totalAmount(d.getTotalAmount())
                        .paidAmount(d.getPaidAmount())
                        .dueDate(d.getDueDate() != null ? d.getDueDate().toString() : null)
                        .status(d.getStatus())
                        .note(d.getNote())
                        .createdAt(d.getCreatedAt() != null ? d.getCreatedAt().toString() : null)
                        .build())
                .toList();

        BackupPayload payload = BackupPayload.builder()
                .schemaVersion(1)
                .app("HTR FinMind")
                .exportedAt(LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE).toString())
                .userEmail(user.getEmail())
                .fullName(user.getFullName())
                .monthlyBudgetLimit(user.getMonthlyBudgetLimit())
                .wallets(wallets)
                .personalCategories(personalCats)
                .categoryRules(rules)
                .transactions(txs)
                .savingsGoals(goals)
                .recurringTransactions(recurrings)
                .debtRecords(debts)
                .build();

        return ResponseEntity.ok(payload);
    }

    @PostMapping("/restore")
    @Transactional
    public ResponseEntity<?> restoreBackup(@RequestBody RestoreRequest req) {
        if (req == null || req.getBackup() == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "Dữ liệu tệp sao lưu không hợp lệ"));
        }
        BackupPayload b = req.getBackup();
        if (b.getSchemaVersion() == null || b.getSchemaVersion() < 1) {
            return ResponseEntity.badRequest().body(Map.of("message", "Phiên bản tệp sao lưu không được hỗ trợ"));
        }

        User user = currentUserService.getCurrentUser();
        Long userId = user.getId();
        boolean replaceMode = "REPLACE".equalsIgnoreCase(req.getMode());

        if (replaceMode) {
            transactionRepository.deleteAll(transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId));
            transactionRepository.flush();
            recurringTransactionRepository.deleteAll(recurringTransactionRepository.findByUserId(userId));
            recurringTransactionRepository.flush();
            categoryRuleRepository.deleteAll(categoryRuleRepository.findByUserIdOrderByPriorityDescIdDesc(userId));
            categoryRuleRepository.flush();
            debtRecordRepository.deleteByUserId(userId);
            debtRecordRepository.flush();
            savingsGoalRepository.deleteAll(savingsGoalRepository.findByUserId(userId));
            savingsGoalRepository.flush();

            List<Category> userCats = categoryRepository.findByUserIsNullOrUserId(userId).stream()
                    .filter(c -> c.getUser() != null && c.getUser().getId().equals(userId))
                    .toList();
            categoryRepository.deleteAll(userCats);
            categoryRepository.flush();

            walletRepository.deleteAll(walletRepository.findByUserId(userId));
            walletRepository.flush();
        }

        if (b.getMonthlyBudgetLimit() != null && Double.isFinite(b.getMonthlyBudgetLimit()) && b.getMonthlyBudgetLimit() >= 0) {
            double curBudget = user.getMonthlyBudgetLimit() != null ? user.getMonthlyBudgetLimit() : 0.0;
            if (replaceMode || (curBudget <= 0 && b.getMonthlyBudgetLimit() > 0)) {
                user.setMonthlyBudgetLimit(b.getMonthlyBudgetLimit());
                userRepository.save(user);
            }
        }

        // 1. Restore Wallets
        Map<String, Wallet> walletByKey = new HashMap<>();
        for (Wallet existing : walletRepository.findByUserId(userId)) {
            walletByKey.put(normKey(existing.getName()), existing);
        }
        Set<String> preExistingWalletKeys = new HashSet<>(walletByKey.keySet());
        int addedWallets = 0;
        if (b.getWallets() != null) {
            for (WalletDto wd : b.getWallets()) {
                if (wd == null || wd.getName() == null || wd.getName().isBlank()) continue;
                String key = normKey(wd.getName());
                if (!walletByKey.containsKey(key)) {
                    Wallet created = walletRepository.save(Wallet.builder()
                            .name(wd.getName().trim())
                            .type(wd.getType() != null ? wd.getType() : "CASH")
                            .balance(wd.getBalance() != null && Double.isFinite(wd.getBalance()) ? wd.getBalance() : 0.0)
                            .status("INACTIVE".equalsIgnoreCase(wd.getStatus()) ? "INACTIVE" : "ACTIVE")
                            .user(user)
                            .build());
                    walletByKey.put(key, created);
                    addedWallets++;
                }
            }
        }
        if (walletByKey.isEmpty()) {
            Wallet defWallet = walletRepository.save(Wallet.builder()
                    .name("Ví mặc định")
                    .type("CASH")
                    .balance(0.0)
                    .status("ACTIVE")
                    .user(user)
                    .build());
            walletByKey.put(normKey(defWallet.getName()), defWallet);
            addedWallets++;
        }
        Wallet fallbackWallet = walletByKey.values().iterator().next();

        // 2. Restore Personal Categories
        Map<String, Category> catByTypeAndName = new HashMap<>();
        for (Category c : categoryRepository.findByUserIsNullOrUserId(userId)) {
            String key = normKey(c.getType()) + "|" + normKey(c.getName());
            if (c.getUser() != null || !catByTypeAndName.containsKey(key)) {
                catByTypeAndName.put(key, c);
            }
        }
        int addedCats = 0;
        if (b.getPersonalCategories() != null) {
            for (CategoryDto cd : b.getPersonalCategories()) {
                if (cd == null || cd.getName() == null || cd.getName().isBlank()) continue;
                String normType = "INCOME".equalsIgnoreCase(cd.getType()) ? "INCOME" : "EXPENSE";
                String key = normKey(normType) + "|" + normKey(cd.getName());
                Category existing = catByTypeAndName.get(key);
                if (existing == null || existing.getUser() == null) {
                    Category created = categoryRepository.save(Category.builder()
                            .name(cd.getName().trim())
                            .type(normType)
                            .icon(cd.getIcon() != null ? cd.getIcon() : "tag")
                            .color(cd.getColor() != null ? cd.getColor() : "#1F5F5B")
                            .budgetLimit(cd.getBudgetLimit() != null && cd.getBudgetLimit() >= 0 ? cd.getBudgetLimit() : 0.0)
                            .overriddenDefaultId(existing != null && existing.getUser() == null ? existing.getId() : cd.getOverriddenDefaultId())
                            .user(user)
                            .build());
                    catByTypeAndName.put(key, created);
                    addedCats++;
                }
            }
        }

        // 3. Restore Rules
        Set<String> existingRules = new HashSet<>();
        for (CategoryRule r : categoryRuleRepository.findByUserIdOrderByPriorityDescIdDesc(userId)) {
            existingRules.add(normKey(r.getKeyword()));
        }
        int addedRules = 0;
        if (b.getCategoryRules() != null) {
            for (RuleDto rd : b.getCategoryRules()) {
                if (rd == null || rd.getKeyword() == null || rd.getKeyword().isBlank()) continue;
                String kwKey = normKey(rd.getKeyword());
                if (existingRules.contains(kwKey)) continue;
                Category matchedCat = resolveCat(catByTypeAndName, rd.getCategoryType(), rd.getCategoryName());
                if (matchedCat != null) {
                    categoryRuleRepository.save(CategoryRule.builder()
                            .keyword(rd.getKeyword().trim())
                            .priority(rd.getPriority() != null ? rd.getPriority() : 10)
                            .category(matchedCat)
                            .user(user)
                            .build());
                    existingRules.add(kwKey);
                    addedRules++;
                }
            }
        }

        // 4. Restore Transactions
        Set<String> existingTxFingerprints = new HashSet<>();
        for (Transaction t : transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId)) {
            String srcName = t.getWallet() != null ? t.getWallet().getName() : "";
            String dstName = "TRANSFER".equalsIgnoreCase(t.getType()) && t.getTargetWallet() != null ? t.getTargetWallet().getName() : "";
            existingTxFingerprints.add(txFingerprint(
                    t.getTransactionDate() != null ? t.getTransactionDate().toString() : "",
                    t.getType(),
                    t.getAmount(),
                    t.getDescription(),
                    srcName,
                    dstName
            ));
        }
        int addedTxs = 0;
        if (b.getTransactions() != null) {
            for (TransactionDto td : b.getTransactions()) {
                if (td == null || td.getAmount() == null || !Double.isFinite(td.getAmount()) || td.getAmount() <= 0) continue;
                String normType = td.getType() != null ? td.getType().trim().toUpperCase(Locale.ROOT) : "EXPENSE";
                if (!Set.of("EXPENSE", "INCOME", "TRANSFER").contains(normType)) normType = "EXPENSE";
                LocalDateTime dt = parseDateTimeSafe(td.getTransactionDate());

                Wallet srcWallet = walletByKey.getOrDefault(normKey(td.getWalletName()), fallbackWallet);
                Wallet dstWallet = "TRANSFER".equals(normType) && td.getTargetWalletName() != null
                        ? walletByKey.get(normKey(td.getTargetWalletName()))
                        : null;
                if ("TRANSFER".equals(normType) && (dstWallet == null || dstWallet.getId().equals(srcWallet.getId()))) {
                    continue;
                }

                double roundedAmt = Math.round(td.getAmount() * 100.0) / 100.0;
                String dstName = "TRANSFER".equals(normType) && dstWallet != null ? dstWallet.getName() : "";
                String fp = txFingerprint(dt.toString(), normType, roundedAmt, td.getDescription(), srcWallet.getName(), dstName);
                if (!replaceMode && existingTxFingerprints.contains(fp)) continue;

                Category cat = "TRANSFER".equals(normType)
                        ? null
                        : resolveCat(catByTypeAndName, td.getCategoryType() != null ? td.getCategoryType() : normType, td.getCategoryName());

                transactionRepository.save(Transaction.builder()
                        .amount(roundedAmt)
                        .type(normType)
                        .description(td.getDescription())
                        .transactionDate(dt)
                        .wallet(srcWallet)
                        .targetWallet(dstWallet)
                        .category(cat)
                        .user(user)
                        .build());
                existingTxFingerprints.add(fp);
                addedTxs++;

                // In MERGE mode, adjust pre-existing wallet balance(s) for newly imported transactions
                if (!replaceMode) {
                    if ("TRANSFER".equals(normType)) {
                        if (preExistingWalletKeys.contains(normKey(srcWallet.getName()))) {
                            double srcBal = srcWallet.getBalance() != null ? srcWallet.getBalance() : 0.0;
                            srcWallet.setBalance(Math.round((srcBal - roundedAmt) * 100.0) / 100.0);
                            walletRepository.save(srcWallet);
                        }
                        if (dstWallet != null && preExistingWalletKeys.contains(normKey(dstWallet.getName()))) {
                            double dstBal = dstWallet.getBalance() != null ? dstWallet.getBalance() : 0.0;
                            dstWallet.setBalance(Math.round((dstBal + roundedAmt) * 100.0) / 100.0);
                            walletRepository.save(dstWallet);
                        }
                    } else if (preExistingWalletKeys.contains(normKey(srcWallet.getName()))) {
                        double srcBal = srcWallet.getBalance() != null ? srcWallet.getBalance() : 0.0;
                        if ("INCOME".equals(normType)) srcWallet.setBalance(Math.round((srcBal + roundedAmt) * 100.0) / 100.0);
                        else if ("EXPENSE".equals(normType)) srcWallet.setBalance(Math.round((srcBal - roundedAmt) * 100.0) / 100.0);
                        walletRepository.save(srcWallet);
                    }
                }
            }
        }

        // 5. Restore Savings Goals
        Set<String> existingGoals = new HashSet<>();
        for (SavingsGoal g : savingsGoalRepository.findByUserId(userId)) {
            existingGoals.add(normKey(g.getName()));
        }
        int addedGoals = 0;
        if (b.getSavingsGoals() != null) {
            for (GoalDto gd : b.getSavingsGoals()) {
                if (gd == null || gd.getName() == null || gd.getName().isBlank()) continue;
                String gk = normKey(gd.getName());
                if (existingGoals.contains(gk)) continue;
                savingsGoalRepository.save(SavingsGoal.builder()
                        .name(gd.getName().trim())
                        .targetAmount(gd.getTargetAmount() != null && gd.getTargetAmount() > 0 ? gd.getTargetAmount() : 1_000_000.0)
                        .currentAmount(gd.getCurrentAmount() != null && gd.getCurrentAmount() >= 0 ? gd.getCurrentAmount() : 0.0)
                        .deadline(parseDateSafe(gd.getDeadline()))
                        .color(gd.getColor() != null ? gd.getColor() : "#1F5F5B")
                        .user(user)
                        .build());
                existingGoals.add(gk);
                addedGoals++;
            }
        }

        // 6. Restore Recurring Transactions
        Set<String> existingRecs = new HashSet<>();
        for (RecurringTransaction r : recurringTransactionRepository.findByUserId(userId)) {
            existingRecs.add(normKey(r.getTitle()) + "|" + Math.round(r.getAmount()));
        }
        int addedRecs = 0;
        if (b.getRecurringTransactions() != null) {
            for (RecurringDto rd : b.getRecurringTransactions()) {
                if (rd == null || rd.getTitle() == null || rd.getTitle().isBlank() || rd.getAmount() == null || rd.getAmount() <= 0) continue;
                String rk = normKey(rd.getTitle()) + "|" + Math.round(rd.getAmount());
                if (existingRecs.contains(rk)) continue;
                String normType = "INCOME".equalsIgnoreCase(rd.getType()) ? "INCOME" : "EXPENSE";
                Wallet w = walletByKey.getOrDefault(normKey(rd.getWalletName()), fallbackWallet);
                Category cat = resolveCat(catByTypeAndName, rd.getCategoryType() != null ? rd.getCategoryType() : normType, rd.getCategoryName());
                LocalDate due = parseDateSafe(rd.getNextDueDate());
                recurringTransactionRepository.save(RecurringTransaction.builder()
                        .title(rd.getTitle().trim())
                        .amount(rd.getAmount())
                        .type(normType)
                        .frequency(rd.getFrequency() != null ? rd.getFrequency() : "MONTHLY")
                        .nextDueDate(due != null ? due : LocalDate.now(PersonalFinanceBackendApplication.VN_ZONE))
                        .active(rd.getActive() == null || rd.getActive())
                        .wallet(w)
                        .category(cat)
                        .user(user)
                        .build());
                existingRecs.add(rk);
                addedRecs++;
            }
        }

        // 7. Restore Debt Records
        Set<String> existingDebts = new HashSet<>();
        for (DebtRecord d : debtRecordRepository.findByUserIdOrderByCreatedAtDescIdDesc(userId)) {
            existingDebts.add(normKey(d.getType()) + "|" + normKey(d.getCounterparty()) + "|" + normKey(d.getTitle()) + "|" + Math.round(d.getTotalAmount()));
        }
        int addedDebts = 0;
        if (b.getDebtRecords() != null) {
            for (DebtDto dd : b.getDebtRecords()) {
                if (dd == null || dd.getCounterparty() == null || dd.getCounterparty().isBlank()
                        || dd.getTotalAmount() == null || !Double.isFinite(dd.getTotalAmount()) || dd.getTotalAmount() <= 0) continue;
                String normDebtType = "BORROW".equalsIgnoreCase(dd.getType()) ? "BORROW" : "LEND";
                String normTitle = dd.getTitle() != null && !dd.getTitle().isBlank() ? dd.getTitle().trim() : "Khoản ghi nợ";
                double total = Math.round(dd.getTotalAmount() * 100.0) / 100.0;
                String dk = normKey(normDebtType) + "|" + normKey(dd.getCounterparty()) + "|" + normKey(normTitle) + "|" + Math.round(total);
                if (existingDebts.contains(dk)) continue;
                double paid = dd.getPaidAmount() != null && Double.isFinite(dd.getPaidAmount()) && dd.getPaidAmount() >= 0
                        ? Math.min(total, Math.round(dd.getPaidAmount() * 100.0) / 100.0)
                        : 0.0;
                if ("SETTLED".equalsIgnoreCase(dd.getStatus()) && paid < total - 0.01) {
                    paid = total;
                }
                debtRecordRepository.save(DebtRecord.builder()
                        .type(normDebtType)
                        .counterparty(dd.getCounterparty().trim())
                        .title(normTitle)
                        .totalAmount(total)
                        .paidAmount(paid)
                        .dueDate(parseDateSafe(dd.getDueDate()))
                        .status(paid >= total - 0.01 ? "SETTLED" : "OPEN")
                        .note(dd.getNote())
                        .createdAt(parseDateTimeSafe(dd.getCreatedAt()))
                        .user(user)
                        .build());
                existingDebts.add(dk);
                addedDebts++;
            }
        }

        return ResponseEntity.ok(Map.of(
                "mode", replaceMode ? "REPLACE" : "MERGE",
                "addedWallets", addedWallets,
                "addedCategories", addedCats,
                "addedRules", addedRules,
                "addedTransactions", addedTxs,
                "addedGoals", addedGoals,
                "addedRecurrings", addedRecs,
                "addedDebts", addedDebts
        ));
    }

    private static String normKey(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }

    private static Category resolveCat(Map<String, Category> map, String type, String name) {
        if (name == null || name.isBlank()) return null;
        if (type != null && !type.isBlank()) {
            Category exact = map.get(normKey(type) + "|" + normKey(name));
            if (exact != null) return exact;
        }
        Category exp = map.get("expense|" + normKey(name));
        if (exp != null) return exp;
        return map.get("income|" + normKey(name));
    }

    private static String txFingerprint(String date, String type, Double amt, String desc, String wallet, String targetWallet) {
        String dPrefix = date != null && date.length() >= 16 ? date.substring(0, 16) : (date != null ? date : "");
        return dPrefix + "|" + normKey(type) + "|" + Math.round(amt != null ? amt : 0) + "|" + normKey(desc) + "|" + normKey(wallet) + "|" + normKey(targetWallet);
    }

    private static LocalDate parseDateSafe(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return LocalDate.parse(raw.trim().substring(0, Math.min(10, raw.trim().length())));
        } catch (Exception e) {
            return null;
        }
    }

    private static LocalDateTime parseDateTimeSafe(String raw) {
        if (raw == null || raw.isBlank()) {
            return LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE);
        }
        String t = raw.trim();
        try {
            if (t.length() == 10) return LocalDate.parse(t).atTime(12, 0);
            return LocalDateTime.parse(t.length() > 19 && t.contains(".") ? t.substring(0, t.indexOf('.')) : t);
        } catch (Exception e) {
            LocalDate d = parseDateSafe(t);
            return d != null ? d.atTime(12, 0) : LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE);
        }
    }
}
