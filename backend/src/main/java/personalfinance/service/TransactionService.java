package personalfinance.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import personalfinance.PersonalFinanceBackendApplication;
import personalfinance.entity.Category;
import personalfinance.entity.Transaction;
import personalfinance.entity.User;
import personalfinance.entity.Wallet;
import personalfinance.repository.CategoryRepository;
import personalfinance.repository.TransactionRepository;
import personalfinance.repository.UserRepository;
import personalfinance.repository.WalletRepository;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class TransactionService {
    private static final Set<String> VALID_TYPES = Set.of("INCOME", "EXPENSE", "TRANSFER");

    private final TransactionRepository transactionRepository;
    private final WalletRepository walletRepository;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;

    public List<Transaction> getTransactionsByUser(Long userId) {
        return transactionRepository.findByUserIdOrderByTransactionDateDescIdDesc(userId);
    }

    private static double roundMoney(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private static double requirePositiveAmount(Double amount) {
        if (amount == null || !Double.isFinite(amount) || amount <= 0) {
            throw new IllegalArgumentException("Số tiền giao dịch phải lớn hơn 0");
        }
        return roundMoney(amount);
    }

    private static String normalizeAndValidateType(String rawType) {
        if (rawType == null || rawType.isBlank()) {
            throw new IllegalArgumentException("Loại giao dịch không hợp lệ");
        }
        String norm = rawType.trim().toUpperCase(Locale.ROOT);
        if (!VALID_TYPES.contains(norm)) {
            throw new IllegalArgumentException("Loại giao dịch phải là INCOME, EXPENSE hoặc TRANSFER");
        }
        return norm;
    }

    private static void requireActiveWallet(Wallet wallet, String label) {
        if (wallet == null) {
            throw new IllegalArgumentException("Không tìm thấy " + label);
        }
        if (wallet.getStatus() != null && !"ACTIVE".equalsIgnoreCase(wallet.getStatus())) {
            throw new IllegalArgumentException(label + " \"" + wallet.getName() + "\" đang ngừng sử dụng, không thể ghi giao dịch");
        }
    }

    private Category resolveValidCategory(Long categoryId, String normalizedType, Long userId) {
        if ("TRANSFER".equals(normalizedType) || categoryId == null || categoryId <= 0) {
            return null;
        }
        Category cat = categoryRepository.findById(categoryId)
                .filter(c -> c.getUser() == null || c.getUser().getId().equals(userId))
                .orElse(null);
        if (cat != null && cat.getType() != null && !cat.getType().equalsIgnoreCase(normalizedType)) {
            throw new IllegalArgumentException("Danh mục \"" + cat.getName() + "\" không khớp với loại giao dịch");
        }
        return cat;
    }

    @Transactional
    public Transaction createTransaction(Long walletId, Long targetWalletId, Long categoryId, String type, Double amount, String description, Long userId) {
        return createTransaction(walletId, targetWalletId, categoryId, type, amount, description, LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE), userId);
    }

    @Transactional
    public Transaction createTransaction(Long walletId, Long targetWalletId, Long categoryId, String type, Double amount, String description, LocalDateTime transactionDate, Long userId) {
        if (walletId == null) {
            throw new IllegalArgumentException("Vui lòng chọn ví nguồn");
        }
        String normType = normalizeAndValidateType(type);
        double val = requirePositiveAmount(amount);

        Wallet wallet = walletRepository.findByIdAndUserId(walletId, userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy ví nguồn"));
        requireActiveWallet(wallet, "Ví nguồn");

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy người dùng"));
        Category category = resolveValidCategory(categoryId, normType, userId);
        Wallet targetWallet = null;

        double currentBal = wallet.getBalance() != null ? wallet.getBalance() : 0.0;

        if ("INCOME".equals(normType)) {
            wallet.setBalance(roundMoney(currentBal + val));
        } else if ("EXPENSE".equals(normType)) {
            wallet.setBalance(roundMoney(currentBal - val));
        } else if ("TRANSFER".equals(normType)) {
            if (targetWalletId == null || targetWalletId.equals(walletId)) {
                throw new IllegalArgumentException("Ví nhận phải khác ví nguồn");
            }
            targetWallet = walletRepository.findByIdAndUserId(targetWalletId, userId)
                    .orElseThrow(() -> new RuntimeException("Không tìm thấy ví nhận"));
            requireActiveWallet(targetWallet, "Ví nhận");
            wallet.setBalance(roundMoney(currentBal - val));
            double targetBal = targetWallet.getBalance() != null ? targetWallet.getBalance() : 0.0;
            targetWallet.setBalance(roundMoney(targetBal + val));
            walletRepository.save(targetWallet);
        }
        walletRepository.save(wallet);

        Transaction tx = Transaction.builder()
                .type(normType)
                .amount(val)
                .description(description != null ? description.trim() : "")
                .transactionDate(transactionDate != null ? transactionDate : LocalDateTime.now(PersonalFinanceBackendApplication.VN_ZONE))
                .wallet(wallet)
                .targetWallet(targetWallet)
                .category(category)
                .user(user)
                .build();

        return transactionRepository.save(tx);
    }

    @Transactional
    public Transaction updateTransaction(Long txId, Long newWalletId, Long newTargetWalletId, Long newCategoryId, String newType, Double newAmount, String newDescription, Long userId) {
        return updateTransaction(txId, newWalletId, newTargetWalletId, newCategoryId, newType, newAmount, newDescription, null, userId);
    }

    @Transactional
    public Transaction updateTransaction(Long txId, Long newWalletId, Long newTargetWalletId, Long newCategoryId, String newType, Double newAmount, String newDescription, LocalDateTime newTransactionDate, Long userId) {
        Transaction tx = transactionRepository.findByIdAndUserId(txId, userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy giao dịch"));

        String resolvedType = (newType != null && !newType.isBlank())
                ? normalizeAndValidateType(newType)
                : normalizeAndValidateType(tx.getType());
        double val = (newAmount != null)
                ? requirePositiveAmount(newAmount)
                : requirePositiveAmount(tx.getAmount());

        Map<Long, Wallet> touchedWallets = new LinkedHashMap<>();
        Wallet oldWallet = tx.getWallet();
        if (oldWallet != null && oldWallet.getId() != null) {
            touchedWallets.put(oldWallet.getId(), oldWallet);
        }
        Wallet oldTarget = tx.getTargetWallet();
        if (oldTarget != null && oldTarget.getId() != null) {
            touchedWallets.putIfAbsent(oldTarget.getId(), oldTarget);
        }

        // 1. Hoàn tác số dư cũ
        double oldVal = tx.getAmount() != null ? tx.getAmount() : 0.0;
        if (oldWallet != null) {
            double oldBal = oldWallet.getBalance() != null ? oldWallet.getBalance() : 0.0;
            if ("INCOME".equalsIgnoreCase(tx.getType())) {
                oldWallet.setBalance(roundMoney(oldBal - oldVal));
            } else if ("EXPENSE".equalsIgnoreCase(tx.getType())) {
                oldWallet.setBalance(roundMoney(oldBal + oldVal));
            } else if ("TRANSFER".equalsIgnoreCase(tx.getType())) {
                oldWallet.setBalance(roundMoney(oldBal + oldVal));
                if (oldTarget != null) {
                    double oldTargetBal = oldTarget.getBalance() != null ? oldTarget.getBalance() : 0.0;
                    oldTarget.setBalance(roundMoney(oldTargetBal - oldVal));
                }
            }
        }

        // 2. Áp dụng giao dịch mới (tái sử dụng cùng tham chiếu ví trong touchedWallets để tránh ghi đè lệch số dư)
        Wallet sourceWallet;
        if (newWalletId != null) {
            sourceWallet = touchedWallets.get(newWalletId);
            if (sourceWallet == null) {
                sourceWallet = walletRepository.findByIdAndUserId(newWalletId, userId)
                        .orElseThrow(() -> new RuntimeException("Không tìm thấy ví nguồn"));
                touchedWallets.put(sourceWallet.getId(), sourceWallet);
            }
            if (oldWallet == null || !newWalletId.equals(oldWallet.getId())) {
                requireActiveWallet(sourceWallet, "Ví nguồn");
            }
        } else {
            sourceWallet = oldWallet;
        }
        if (sourceWallet == null) {
            throw new IllegalArgumentException("Không tìm thấy ví nguồn");
        }

        Wallet destWallet = null;
        double curBal = sourceWallet.getBalance() != null ? sourceWallet.getBalance() : 0.0;
        if ("INCOME".equals(resolvedType)) {
            sourceWallet.setBalance(roundMoney(curBal + val));
        } else if ("EXPENSE".equals(resolvedType)) {
            sourceWallet.setBalance(roundMoney(curBal - val));
        } else if ("TRANSFER".equals(resolvedType)) {
            Long effectiveTargetId = newTargetWalletId != null
                    ? newTargetWalletId
                    : (oldTarget != null ? oldTarget.getId() : null);
            if (effectiveTargetId == null || effectiveTargetId.equals(sourceWallet.getId())) {
                throw new IllegalArgumentException("Ví nhận phải khác ví nguồn");
            }
            destWallet = touchedWallets.get(effectiveTargetId);
            if (destWallet == null) {
                destWallet = walletRepository.findByIdAndUserId(effectiveTargetId, userId)
                        .orElseThrow(() -> new RuntimeException("Không tìm thấy ví nhận"));
                touchedWallets.put(destWallet.getId(), destWallet);
            }
            if (oldTarget == null || !effectiveTargetId.equals(oldTarget.getId())) {
                requireActiveWallet(destWallet, "Ví nhận");
            }
            sourceWallet.setBalance(roundMoney(curBal - val));
            double destBal = destWallet.getBalance() != null ? destWallet.getBalance() : 0.0;
            destWallet.setBalance(roundMoney(destBal + val));
        }

        for (Wallet w : touchedWallets.values()) {
            walletRepository.save(w);
        }

        Category category;
        if ("TRANSFER".equals(resolvedType)) {
            category = null;
        } else if (newCategoryId != null) {
            category = resolveValidCategory(newCategoryId, resolvedType, userId);
        } else if (tx.getCategory() != null && tx.getCategory().getType() != null
                && tx.getCategory().getType().equalsIgnoreCase(resolvedType)) {
            category = tx.getCategory();
        } else {
            category = null;
        }

        tx.setWallet(sourceWallet);
        tx.setTargetWallet(destWallet);
        tx.setCategory(category);
        tx.setType(resolvedType);
        tx.setAmount(val);
        if (newDescription != null) {
            tx.setDescription(newDescription.trim());
        }
        if (newTransactionDate != null) {
            tx.setTransactionDate(newTransactionDate);
        }

        return transactionRepository.save(tx);
    }

    @Transactional
    public void deleteTransaction(Long txId, Long userId) {
        Transaction tx = transactionRepository.findByIdAndUserId(txId, userId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy giao dịch"));

        Wallet wallet = tx.getWallet();
        double val = tx.getAmount() != null ? tx.getAmount() : 0.0;
        if (wallet != null) {
            double curBal = wallet.getBalance() != null ? wallet.getBalance() : 0.0;
            if ("INCOME".equalsIgnoreCase(tx.getType())) {
                wallet.setBalance(roundMoney(curBal - val));
            } else if ("EXPENSE".equalsIgnoreCase(tx.getType())) {
                wallet.setBalance(roundMoney(curBal + val));
            } else if ("TRANSFER".equalsIgnoreCase(tx.getType())) {
                wallet.setBalance(roundMoney(curBal + val));
                Wallet target = tx.getTargetWallet();
                if (target != null) {
                    double targetBal = target.getBalance() != null ? target.getBalance() : 0.0;
                    target.setBalance(roundMoney(targetBal - val));
                    walletRepository.save(target);
                }
            }
            walletRepository.save(wallet);
        }

        transactionRepository.delete(tx);
    }
}
